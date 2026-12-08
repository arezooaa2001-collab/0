package com.yadnegar.notes.ar

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.graphics.Bitmap
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.widget.PopupMenu
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.core.view.updateLayoutParams
import androidx.lifecycle.lifecycleScope
import com.google.android.material.button.MaterialButton
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.google.android.material.snackbar.Snackbar
import com.google.ar.core.ArCoreApk
import com.google.ar.core.CameraConfig
import com.google.ar.core.CameraConfigFilter
import com.google.ar.core.Config
import com.google.ar.core.Session
import com.yadnegar.notes.R
import com.yadnegar.notes.data.NoteRepository
import com.yadnegar.notes.databinding.ActivityArBinding
import com.yadnegar.notes.ui.NoteEditorActivity
import com.yadnegar.notes.util.BaseActivity
import com.yadnegar.notes.util.ColorDots
import com.yadnegar.notes.util.Share
import com.yadnegar.notes.util.onBars
import com.yadnegar.notes.util.padWith
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.util.EnumSet
import kotlin.math.roundToInt

/**
 * AR Doodle: draw with your finger in the real world seen through the camera.
 * Needs the camera permission. Uses Google ARCore when the phone supports it
 * (lines are pinned in space), otherwise a simpler rotation-sensor mode.
 */
class ArActivity : BaseActivity() {

    private lateinit var b: ActivityArBinding
    private lateinit var repo: NoteRepository
    private var engine: DoodleEngine? = null

    /** The running drawing engine (for tests). */
    internal val engineForTest: DoodleEngine? get() = engine
    private var installRequested = false
    private var resumed = false
    private var askedPermission = false
    private var availabilityChecks = 0
    private val handler = Handler(Looper.getMainLooper())
    private var hintRes = 0
    private var showingTip = false

    private var color = ColorDots.AR_COLORS[0]
    private var style = DoodleStyle.NEON
    private var size = 0.35f

    /** Note that receives the photos: the one we came from, or one created on the first photo. */
    private var targetNoteId: String? = null
    private var fromEditor = false
    private var lastPhoto: File? = null

    private val permissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            if (granted) {
                if (resumed) startEngine()
            } else if (!shouldShowRequestPermissionRationale(Manifest.permission.CAMERA)) {
                showSettingsDialog()
            } else {
                toast(R.string.ar_permission_denied)
                finish()
            }
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        b = ActivityArBinding.inflate(layoutInflater)
        setContentView(b.root)
        repo = NoteRepository.get(this)
        targetNoteId = intent.getStringExtra(EXTRA_NOTE_ID)
        fromEditor = targetNoteId != null

        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        WindowCompat.getInsetsController(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
        b.root.onBars { bars ->
            b.topBar.padWith(left = bars.left, top = bars.top, right = bars.right)
            b.bottomPanel.padWith(left = bars.left, right = bars.right, bottom = bars.bottom)
            b.sideTools.updateLayoutParams<ViewGroup.MarginLayoutParams> {
                marginEnd = (12 * resources.displayMetrics.density).roundToInt() + maxOf(bars.left, bars.right)
            }
        }

        setupControls()

        if (!hasCamera()) showPermissionDialog()
    }

    override fun onResume() {
        super.onResume()
        resumed = true
        if (hasCamera()) startEngine()
    }

    override fun onPause() {
        super.onPause()
        resumed = false
        handler.removeCallbacksAndMessages(null)
        if (showingTip) {
            showingTip = false
            if (hintRes != 0) b.hint.setText(hintRes)
        }
        engine?.pause()
    }

    override fun onDestroy() {
        super.onDestroy()
        engine?.destroy()
        engine = null
    }

    private fun hasCamera() =
        ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED

    // ---------------- permission ----------------

    /** The explanation shown before the system camera prompt (kept for tests). */
    internal var permissionDialog: androidx.appcompat.app.AlertDialog? = null

    private fun showPermissionDialog() {
        if (askedPermission) return
        askedPermission = true
        permissionDialog = MaterialAlertDialogBuilder(this)
            .setIcon(R.drawable.ic_ar)
            .setTitle(R.string.ar_permission_title)
            .setMessage(R.string.ar_permission_msg)
            .setCancelable(false)
            .setNegativeButton(R.string.cancel) { _, _ ->
                toast(R.string.ar_permission_denied)
                finish()
            }
            .setPositiveButton(R.string.ar_permission_allow) { _, _ ->
                permissionLauncher.launch(Manifest.permission.CAMERA)
            }
            .show()
    }

    private fun showSettingsDialog() {
        MaterialAlertDialogBuilder(this)
            .setTitle(R.string.ar_permission_title)
            .setMessage(R.string.ar_permission_settings_msg)
            .setCancelable(false)
            .setNegativeButton(R.string.cancel) { _, _ -> finish() }
            .setPositiveButton(R.string.open_settings) { _, _ ->
                startActivity(
                    Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
                        .setData(Uri.fromParts("package", packageName, null)),
                )
                finish()
            }
            .show()
    }

    // ---------------- engine selection ----------------

    private fun startEngine() {
        if (!resumed) return
        val current = engine
        if (current != null) {
            resumeEngine(current)
            return
        }
        when (arCoreState()) {
            ArState.CHECKING -> handler.postDelayed({ startEngine() }, 250)
            // the check normally takes a moment; give up after ~5 s and use the simple mode
            ArState.INSTALLING -> b.hint.setText(R.string.ar_installing) // we come back in onResume
            ArState.READY -> {
                val session = createSession()
                if (session != null) attach(ArCoreEngine(this, session), full = true)
                else attach(SensorEngine(this), full = false)
            }
            ArState.UNAVAILABLE -> attach(SensorEngine(this), full = false)
        }
    }

    private enum class ArState { CHECKING, INSTALLING, READY, UNAVAILABLE }

    private fun arCoreState(): ArState {
        return try {
            val availability = ArCoreApk.getInstance().checkAvailability(this)
            when {
                availability.isTransient && ++availabilityChecks > 20 -> ArState.UNAVAILABLE
                availability.isTransient -> ArState.CHECKING
                availability == ArCoreApk.Availability.SUPPORTED_INSTALLED -> ArState.READY
                availability == ArCoreApk.Availability.SUPPORTED_APK_TOO_OLD ||
                    availability == ArCoreApk.Availability.SUPPORTED_NOT_INSTALLED -> {
                    // asks Google Play to install / update "Google Play Services for AR"
                    when (ArCoreApk.getInstance().requestInstall(this, !installRequested)) {
                        ArCoreApk.InstallStatus.INSTALL_REQUESTED -> {
                            installRequested = true
                            ArState.INSTALLING
                        }
                        else -> ArState.READY
                    }
                }
                else -> ArState.UNAVAILABLE
            }
        } catch (_: Exception) {
            ArState.UNAVAILABLE
        }
    }

    private fun createSession(): Session? = try {
        val session = Session(this)
        // best looking camera picture the phone offers for AR
        val filter = CameraConfigFilter(session)
            .setFacingDirection(CameraConfig.FacingDirection.BACK)
            .setTargetFps(EnumSet.of(CameraConfig.TargetFps.TARGET_FPS_30))
        val best = session.getSupportedCameraConfigs(filter)
            .maxByOrNull { it.textureSize.width * it.textureSize.height }
        if (best != null) session.cameraConfig = best
        // surfaces (planes + depth) let lines start on real things; the light estimate
        // turns the highlights towards the room's real light
        val rich = Config(session).apply {
            focusMode = Config.FocusMode.AUTO
            updateMode = Config.UpdateMode.LATEST_CAMERA_IMAGE
            planeFindingMode = Config.PlaneFindingMode.HORIZONTAL_AND_VERTICAL
            lightEstimationMode = Config.LightEstimationMode.ENVIRONMENTAL_HDR
            depthMode = if (session.isDepthModeSupported(Config.DepthMode.AUTOMATIC)) {
                Config.DepthMode.AUTOMATIC
            } else {
                Config.DepthMode.DISABLED
            }
        }
        val basic = Config(session).apply {
            focusMode = Config.FocusMode.AUTO
            updateMode = Config.UpdateMode.LATEST_CAMERA_IMAGE
            planeFindingMode = Config.PlaneFindingMode.HORIZONTAL_AND_VERTICAL
            lightEstimationMode = Config.LightEstimationMode.DISABLED
        }
        try {
            session.configure(rich)
        } catch (_: Exception) {
            session.configure(basic)
        }
        session
    } catch (_: Exception) {
        null
    }

    private fun attach(e: DoodleEngine, full: Boolean) {
        engine = e
        b.engineContainer.removeAllViews()
        b.engineContainer.addView(e.view, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        e.color = color
        e.style = style
        e.size = size
        e.onHint = { res ->
            hintRes = res
            if (!showingTip) b.hint.setText(res)
        }
        e.onFirstStroke = { showTip(if (full) R.string.ar_tip_full else R.string.ar_tip_simple) }
        b.modeChip.visibility = View.VISIBLE
        b.modeChip.setText(if (full) R.string.ar_mode_full else R.string.ar_mode_simple)
        if (!full) {
            Snackbar.make(b.root, R.string.ar_simple_info, Snackbar.LENGTH_LONG).show()
        }
        resumeEngine(e)
    }

    private fun resumeEngine(e: DoodleEngine) {
        try {
            e.resume()
        } catch (_: Exception) {
            MaterialAlertDialogBuilder(this)
                .setMessage(R.string.ar_camera_error)
                .setCancelable(false)
                .setPositiveButton(R.string.ok) { _, _ -> finish() }
                .show()
        }
    }

    /** A one-time tip after the first line (how to see it in 3D), then back to the normal hint. */
    private fun showTip(res: Int) {
        showingTip = true
        b.hint.setText(res)
        handler.postDelayed({
            showingTip = false
            if (hintRes != 0) b.hint.setText(hintRes)
        }, 7000)
    }

    // ---------------- controls ----------------

    private fun setupControls() {
        b.touchLayer.setOnTouchListener { v, ev ->
            engine?.onTouch(ev)
            if (ev.actionMasked == android.view.MotionEvent.ACTION_UP) v.performClick()
            true
        }
        b.btnClose.setOnClickListener { finish() }
        b.btnUndo.setOnClickListener { engine?.undo() }
        b.btnClear.setOnClickListener {
            MaterialAlertDialogBuilder(this)
                .setTitle(R.string.clear_q)
                .setNegativeButton(R.string.cancel, null)
                .setPositiveButton(R.string.clear) { _, _ -> engine?.clear() }
                .show()
        }

        ColorDots.populate(b.colorRow, ColorDots.AR_COLORS, color, 0xFFFFFFFF.toInt(), sizeDp = 38) { c ->
            color = c
            engine?.color = c
            refreshSizeDot()
        }

        val styleButtons = mapOf(
            DoodleStyle.NORMAL to b.styleNormal,
            DoodleStyle.NEON to b.styleNeon,
            DoodleStyle.RAINBOW to b.styleRainbow,
        )
        fun refreshStyles() = styleButtons.forEach { (s, btn) -> highlight(btn, s == style) }
        styleButtons.forEach { (s, btn) ->
            btn.setOnClickListener {
                style = s
                engine?.style = s
                refreshStyles()
            }
        }
        refreshStyles()

        b.sizeSlider.value = size
        b.sizeSlider.addOnChangeListener { _, v, _ ->
            size = v
            engine?.size = v
            refreshSizeDot()
        }
        refreshSizeDot()

        b.shutter.setOnClickListener { capture() }
        b.thumb.setOnClickListener { photoMenu() }
    }

    private fun highlight(btn: MaterialButton, on: Boolean) {
        btn.backgroundTintList = ColorStateList.valueOf(
            if (on) ContextCompat.getColor(this, R.color.brand) else 0x00000000,
        )
    }

    private fun refreshSizeDot() {
        val d = resources.displayMetrics.density
        // exactly the thickness a new line gets on screen
        val px = (penDiameterDp(size) * d).roundToInt()
        b.sizeDot.updateLayoutParams {
            width = px
            height = px
        }
        b.sizeDot.background = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(color)
            setStroke((1 * d).roundToInt(), 0x66FFFFFF)
        }
    }

    // ---------------- photos ----------------

    private fun capture() {
        val e = engine ?: return
        b.shutter.isEnabled = false
        b.flash.animate().cancel()
        b.flash.alpha = 0.85f
        b.flash.animate().alpha(0f).setDuration(350).start()
        e.capture { bmp ->
            if (bmp == null) {
                b.shutter.isEnabled = true
                toast(R.string.ar_capture_failed)
                return@capture
            }
            savePhoto(bmp)
        }
    }

    private fun savePhoto(bmp: Bitmap) {
        lifecycleScope.launch {
            val file = withContext(Dispatchers.IO) {
                try {
                    val id = targetNoteId ?: repo.create(getString(R.string.ar_note_title)).id.also {
                        targetNoteId = it
                    }
                    val f = repo.imageFile(id, repo.newImageName("ar"))
                    val tmp = File(f.path + ".tmp")
                    tmp.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
                    if (!tmp.renameTo(f)) {
                        tmp.copyTo(f, true)
                        tmp.delete()
                    }
                    repo.touch(id)
                    f
                } catch (_: Exception) {
                    null
                }
            }
            b.shutter.isEnabled = true
            if (file == null) {
                toast(R.string.ar_capture_failed)
                return@launch
            }
            lastPhoto = file
            b.thumb.setImageBitmap(Bitmap.createScaledBitmap(bmp, bmp.width / 6, bmp.height / 6, true))
            b.thumb.visibility = View.VISIBLE
            b.thumb.scaleX = 0.6f
            b.thumb.scaleY = 0.6f
            b.thumb.animate().scaleX(1f).scaleY(1f).setDuration(200).start()
            val bar = Snackbar.make(b.root, R.string.ar_captured, Snackbar.LENGTH_SHORT)
            if (!fromEditor) bar.setAction(R.string.ar_open_note) { openNote() }
            bar.show()
        }
    }

    private fun photoMenu() {
        val f = lastPhoto ?: return
        val pm = PopupMenu(this, b.thumb)
        pm.menu.add(0, 1, 0, R.string.ar_open_note)
        pm.menu.add(0, 2, 1, R.string.share)
        pm.menu.add(0, 3, 2, R.string.save_to_gallery)
        pm.setOnMenuItemClickListener {
            when (it.itemId) {
                1 -> openNote()
                2 -> Share.image(this, f)
                3 -> saveToGallery(f)
            }
            true
        }
        pm.show()
    }

    private fun openNote() {
        val id = targetNoteId ?: return
        if (fromEditor) {
            finish() // the editor is right behind us and refreshes its pictures
        } else {
            startActivity(NoteEditorActivity.intent(this, id))
            finish()
        }
    }

    companion object {
        const val EXTRA_NOTE_ID = "note_id"
    }
}
