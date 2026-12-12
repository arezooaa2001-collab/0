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
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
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
import com.yadnegar.notes.util.Fa
import com.yadnegar.notes.util.Thumbs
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
 * (lines are pinned in space, or to your face with the selfie camera), otherwise a simpler
 * rotation-sensor mode. Every line is a 3D tube and every closed shape a filled 3D object.
 * Takes photos and videos of camera + drawing, with zoom up to 5x (2x on the selfie camera).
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
    private var style = DoodleStyle.NORMAL
    private var size = 0.45f
    private var fill = true

    /** Front (selfie) camera. */
    private var front = false
    /**
     * The drawing stays in the room where it was drawn, like a real thing (the usual way, both
     * cameras). Off: it stays fixed in the frame however the phone moves.
     */
    private var anchored = true
    /** "No ARCore on this phone" was said once already. */
    private var simpleInfoShown = false
    private var zoom = 1f
    private var videoMode = false
    private var recorder: VideoRecorder? = null
    private var recordStarted = 0L
    private var startingVideo = false
    private var askedAudio = false
    private val recHandler = Handler(Looper.getMainLooper())

    /** Note that receives the photos: the one we came from, or one created on the first photo. */
    private var targetNoteId: String? = null
    private var fromEditor = false
    private var lastPhoto: File? = null

    private val audioLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { startVideo() }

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
        // a video ends when the screen is left
        stopVideo()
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
        if (!anchored) {
            // fixed in the frame: nothing needs to follow the room
            attach(SensorEngine(this, front, fixedToScreen = true), full = false)
            return
        }
        when (arCoreState()) {
            ArState.CHECKING -> handler.postDelayed({ startEngine() }, 250)
            // the check normally takes a moment; give up after ~5 s and use the simple mode
            ArState.INSTALLING -> b.hint.setText(R.string.ar_installing) // we come back in onResume
            ArState.READY -> {
                val session = createSession(front)
                if (session != null) attach(ArCoreEngine(this, session, front), full = true)
                else attach(SensorEngine(this, front), full = false)
            }
            ArState.UNAVAILABLE -> attach(SensorEngine(this, front), full = false)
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

    private fun createSession(front: Boolean): Session? = if (front) createFaceSession() else try {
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

    /** Selfie camera with ARCore face tracking (Augmented Faces), if this phone has it. */
    private fun createFaceSession(): Session? {
        var session: Session? = null
        return try {
            session = Session(this, EnumSet.noneOf(Session.Feature::class.java))
            val filter = CameraConfigFilter(session).setFacingDirection(CameraConfig.FacingDirection.FRONT)
            val configs = session.getSupportedCameraConfigs(filter)
            if (configs.isEmpty()) throw IllegalStateException("no front camera for ARCore")
            session.cameraConfig = configs.maxBy { it.textureSize.width * it.textureSize.height }
            session.configure(
                Config(session).apply {
                    augmentedFaceMode = Config.AugmentedFaceMode.MESH3D
                    updateMode = Config.UpdateMode.LATEST_CAMERA_IMAGE
                    planeFindingMode = Config.PlaneFindingMode.DISABLED
                    lightEstimationMode = Config.LightEstimationMode.DISABLED
                },
            )
            session
        } catch (_: Exception) {
            try {
                session?.close()
            } catch (_: Exception) {
            }
            null
        }
    }

    private fun attach(e: DoodleEngine, full: Boolean) {
        engine = e
        b.engineContainer.removeAllViews()
        b.engineContainer.addView(e.view, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        e.color = color
        e.style = style
        e.size = size
        e.fill = fill
        e.zoom = zoom
        if (e is GlDoodleEngine) {
            e.handsOn = handsOn
            // test environment, debug builds only: the invisible hand painted see-through, to look at its fit
            val debuggable = applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE != 0
            if (debuggable && intent.getBooleanExtra(EXTRA_SHOW_HANDS, false)) e.showHands = true
        }
        e.onHint = { res ->
            hintRes = res
            if (!showingTip) b.hint.setText(res)
        }
        val fixed = (e as? SensorEngine)?.fixedToScreen == true
        e.onFirstStroke = {
            showTip(
                when {
                    fixed -> R.string.ar_tip_fixed
                    full && !front -> R.string.ar_tip_full
                    else -> R.string.ar_tip_simple
                },
            )
        }
        e.onOffscreen = { on, angle -> if (engine === e) showOffscreen(on, angle) }
        b.modeChip.visibility = View.VISIBLE
        b.modeChip.setText(
            when {
                fixed -> R.string.ar_mode_fixed
                front && full -> R.string.ar_mode_face
                front -> R.string.ar_mode_selfie
                full -> R.string.ar_mode_full
                else -> R.string.ar_mode_simple
            },
        )
        // the chip opens the choice: in the room / fixed in the frame
        b.modeChip.isClickable = true
        b.modeChip.isFocusable = true
        b.modeChip.setBackgroundResource(R.drawable.bg_pill_choice)
        if (!full && !fixed && !front && !simpleInfoShown) {
            simpleInfoShown = true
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
        b.btnRecenter.setOnClickListener { engine?.recenter() }
        b.offscreenArrow.setOnClickListener { engine?.recenter() }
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

        b.btnFill.setOnClickListener {
            fill = !fill
            engine?.fill = fill
            highlight(b.btnFill, fill)
            Snackbar.make(b.root, if (fill) R.string.ar_fill_on else R.string.ar_fill_off, Snackbar.LENGTH_SHORT).show()
        }
        highlight(b.btnFill, fill)

        b.btnFlip.visibility =
            if (packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_FRONT)) View.VISIBLE else View.GONE
        b.btnFlip.setOnClickListener { switchCamera() }
        b.modeChip.setOnClickListener { chooseMode() }
        buildZoomChips()

        b.modePhoto.setOnClickListener { setVideoMode(false) }
        b.modeVideo.setOnClickListener { setVideoMode(true) }
        setVideoMode(false)

        b.shutter.setOnClickListener {
            when {
                !videoMode -> capture()
                recorder == null -> startVideo()
                else -> stopVideo()
            }
        }
        b.thumb.setOnClickListener { photoMenu() }
    }

    // ---------------- zoom ----------------

    /** 1x, 2x, 3x, 5x on the back camera; 1x, 1.5x, 2x on the selfie camera. */
    private fun buildZoomChips() {
        val row = b.zoomRow
        row.removeAllViews()
        val d = resources.displayMetrics.density
        for (z in if (front) FRONT_ZOOMS else BACK_ZOOMS) {
            val label = Fa.digits(if (z % 1f == 0f) z.toInt().toString() else z.toString()) + "×"
            val chip = TextView(this).apply {
                text = label
                gravity = Gravity.CENTER
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
                setTypeface(typeface, android.graphics.Typeface.BOLD)
                setBackgroundResource(R.drawable.bg_zoom_chip)
                contentDescription = getString(R.string.ar_zoom, label)
                tag = z
                setOnClickListener { setZoom(z) }
            }
            row.addView(chip, LinearLayout.LayoutParams((40 * d).roundToInt(), (40 * d).roundToInt()).apply {
                marginStart = (5 * d).roundToInt()
                marginEnd = (5 * d).roundToInt()
            })
        }
        refreshZoomChips()
    }

    private fun setZoom(z: Float) {
        zoom = z
        engine?.zoom = z
        refreshZoomChips()
    }

    private fun refreshZoomChips() {
        for (i in 0 until b.zoomRow.childCount) {
            val chip = b.zoomRow.getChildAt(i) as TextView
            val on = chip.tag == zoom
            chip.isSelected = on
            chip.setTextColor(if (on) 0xFF1C1A24.toInt() else 0xFFFFFFFF.toInt())
            chip.animate().scaleX(if (on) 1.12f else 1f).scaleY(if (on) 1.12f else 1f).setDuration(150).start()
        }
    }

    // ---------------- front / back camera ----------------

    private fun switchCamera() {
        if (recorder != null || startingVideo) return
        val e = engine
        if (e is GlDoodleEngine && e.lineCount > 0) {
            MaterialAlertDialogBuilder(this)
                .setTitle(R.string.ar_switch_q)
                .setMessage(R.string.ar_switch_msg)
                .setNegativeButton(R.string.cancel, null)
                .setPositiveButton(R.string.ar_switch) { _, _ -> doSwitchCamera() }
                .show()
        } else {
            doSwitchCamera()
        }
    }

    private fun doSwitchCamera() {
        front = !front
        zoom = 1f
        buildZoomChips()
        restartEngine()
    }

    // ---------------- in the room / fixed in the frame ----------------

    private fun chooseMode() {
        if (recorder != null || startingVideo) return
        val menu = PopupMenu(this, b.modeChip)
        menu.menu.add(0, 2, 0, R.string.ar_choose_room).apply {
            isCheckable = true
            isChecked = anchored
        }
        menu.menu.add(0, 1, 1, R.string.ar_choose_fixed).apply {
            isCheckable = true
            isChecked = !anchored
        }
        menu.menu.add(1, 3, 2, R.string.ar_choose_hands).apply {
            isCheckable = true
            isChecked = handsOn
        }
        menu.setOnMenuItemClickListener {
            if (it.itemId == 3) setHandsOn(!handsOn) else setAnchored(it.itemId == 2)
            true
        }
        menu.show()
    }

    /** A real hand in front of the camera hides the drawing behind it, and can hold it. */
    private var handsOn: Boolean
        get() = getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean(PREF_HANDS, true)
        set(v) {
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean(PREF_HANDS, v).apply()
        }

    internal fun setHandsOn(on: Boolean) {
        handsOn = on
        (engine as? GlDoodleEngine)?.handsOn = on
        Toast.makeText(this, if (on) R.string.ar_hands_on else R.string.ar_hands_off, Toast.LENGTH_SHORT).show()
    }

    /** The drawing stays in the room (on), or fixed in the frame. */
    internal fun setAnchored(on: Boolean) {
        if (on == anchored || recorder != null || startingVideo) return
        val e = engine
        if (e is GlDoodleEngine && e.lineCount > 0) {
            MaterialAlertDialogBuilder(this)
                .setTitle(if (on) R.string.ar_mode_room_q else R.string.ar_mode_fixed_q)
                .setMessage(R.string.ar_switch_msg)
                .setNegativeButton(R.string.cancel, null)
                .setPositiveButton(R.string.ar_switch) { _, _ ->
                    anchored = on
                    restartEngine()
                }
                .show()
        } else {
            anchored = on
            restartEngine()
        }
    }

    private fun restartEngine() {
        engine?.let {
            it.pause()
            it.destroy()
        }
        engine = null
        showOffscreen(false, 0f)
        b.engineContainer.removeAllViews()
        hintRes = 0
        b.hint.text = ""
        startEngine()
    }

    // ---------------- drawing out of the picture ----------------

    private var offscreenShown = false

    /**
     * The drawing left the picture (a shake, or the phone turned away): an arrow on the edge of
     * the screen points to it, and a button brings it back in front of the camera.
     */
    private fun showOffscreen(on: Boolean, angle: Float) {
        if (on) placeOffscreenSigns(angle)
        if (on == offscreenShown) return
        offscreenShown = on
        fadeView(b.offscreenArrow, on)
        fadeView(b.btnRecenter, on)
    }

    private fun fadeView(v: View, show: Boolean) {
        v.animate().cancel()
        if (show) {
            if (v.visibility != View.VISIBLE) {
                v.alpha = 0f
                v.visibility = View.VISIBLE
            }
            v.animate().alpha(1f).setDuration(180).start()
        } else {
            v.animate().alpha(0f).setDuration(180).withEndAction { v.visibility = View.GONE }.start()
        }
    }

    /** Puts the arrow on the edge of the free part of the screen, pointing [angle] degrees (0 = right, 90 = down). */
    private fun placeOffscreenSigns(angle: Float) {
        val w = b.root.width.toFloat()
        val h = b.root.height.toFloat()
        if (w <= 0f || h <= 0f) return
        val d = resources.displayMetrics.density
        val half = 23 * d
        val gap = 14 * d
        val left = gap + half
        val right = w - gap - half
        val top = (if (b.topBar.isShown) b.topBar.bottom.toFloat() else 0f) + gap + half
        val bottom = (if (b.bottomPanel.isShown) b.bottomPanel.top.toFloat() else h) - gap - half
        if (right <= left || bottom <= top) return
        val cx = (left + right) / 2f
        val cy = (top + bottom) / 2f
        val a = Math.toRadians(angle.toDouble())
        val dx = kotlin.math.cos(a).toFloat()
        val dy = kotlin.math.sin(a).toFloat()
        var t = Float.MAX_VALUE
        if (dx > 1e-4f) t = minOf(t, (right - cx) / dx)
        if (dx < -1e-4f) t = minOf(t, (left - cx) / dx)
        if (dy > 1e-4f) t = minOf(t, (bottom - cy) / dy)
        if (dy < -1e-4f) t = minOf(t, (top - cy) / dy)
        if (t == Float.MAX_VALUE) t = 0f
        var px = cx + t * dx
        val py = cy + t * dy
        // keep clear of the tool column on the side
        val tools = b.sideTools
        if (tools.isShown && py + half > tools.top && py - half < tools.bottom) {
            if (tools.left > w / 2f) px = minOf(px, tools.left - gap - half)
            else px = maxOf(px, tools.right + gap + half)
        }
        b.offscreenArrow.translationX = px - w / 2f
        b.offscreenArrow.translationY = py - h / 2f
        b.offscreenArrow.rotation = angle
        // the button sits in the middle of the free space
        b.btnRecenter.translationY = cy - h / 2f
    }

    // ---------------- video ----------------

    private fun setVideoMode(on: Boolean) {
        if (recorder != null || startingVideo) return
        videoMode = on
        b.modePhoto.isSelected = !on
        b.modeVideo.isSelected = on
        b.shutter.setBackgroundResource(if (on) R.drawable.bg_shutter_video else R.drawable.bg_shutter)
        b.shutter.contentDescription = getString(if (on) R.string.ar_record_start else R.string.ar_capture)
    }

    private fun startVideo() {
        val e = engine ?: return
        if (recorder != null || startingVideo) return
        // sound is optional: asked once, the video records either way
        val audio = ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED
        if (!audio && !askedAudio) {
            askedAudio = true
            audioLauncher.launch(Manifest.permission.RECORD_AUDIO)
            return
        }
        if (!resumed) return
        startingVideo = true
        val viewW = e.view.width
        val viewH = e.view.height
        val noteId = targetNoteId
        val title = getString(R.string.ar_note_title)
        // setting up the encoder can take a moment: never on the main thread. A plain thread,
        // so a recorder that is ready after the screen closed is still finished properly.
        Thread {
            val file = try {
                val id = noteId ?: repo.create(title).id
                repo.imageFile(id, repo.newVideoName("ar")) to id
            } catch (_: Exception) {
                null
            }
            fun recorder(sound: Boolean) = try {
                file?.let { VideoRecorder(this, it.first, sound, viewW, viewH) }
            } catch (ex: Exception) {
                android.util.Log.w("YadnegarVideo", "recorder (sound: $sound)", ex)
                null
            }
            // the microphone may be busy: then the video is recorded without sound
            val video = recorder(audio) ?: if (audio) recorder(false) else null
            runOnUiThread {
                if (file != null && targetNoteId == null) targetNoteId = file.second
                if (video == null || engine !== e || !resumed || isDestroyed) {
                    video?.let { Thread { it.finish() }.start() }
                    startingVideo = false
                    if (!isDestroyed) toast(R.string.ar_video_failed)
                    return@runOnUiThread
                }
                e.startRecording(video.surface, video.width, video.height) { ok ->
                    startingVideo = false
                    if (!ok || engine !== e || isDestroyed || !resumed) {
                        // failed, or the screen was left meanwhile: no video
                        val drop = Runnable { Thread { video.finish() }.start() }
                        if (ok) e.stopRecording { drop.run() } else drop.run()
                        if (!ok && !isDestroyed) toast(R.string.ar_video_failed)
                        return@startRecording
                    }
                    recorder = video
                    recordStarted = android.os.SystemClock.uptimeMillis()
                    showRecording(true)
                }
            }
        }.start()
    }

    /** Ends the video (if one is being recorded) and saves it into the note. */
    private fun stopVideo() {
        val rec = recorder ?: return
        recorder = null
        showRecording(false)
        var finished = false
        val noteId = targetNoteId
        val finish = Runnable {
            if (finished) return@Runnable
            finished = true
            recHandler.removeCallbacksAndMessages(null)
            // not tied to this screen: the video is saved even if the screen is closing
            Thread {
                val ok = rec.finish()
                if (ok) noteId?.let { repo.touch(it) }
                val thumb = if (ok) Thumbs.decode(rec.file, 160) else null
                runOnUiThread {
                    if (isDestroyed) return@runOnUiThread
                    if (!ok) {
                        toast(R.string.ar_video_failed)
                        return@runOnUiThread
                    }
                    lastPhoto = rec.file
                    showThumb(thumb)
                    val bar = Snackbar.make(b.root, R.string.ar_video_saved, Snackbar.LENGTH_SHORT)
                    if (!fromEditor) bar.setAction(R.string.ar_open_note) { openNote() }
                    bar.show()
                }
            }.start()
        }
        val e = engine
        if (e != null) e.stopRecording { finish.run() } else finish.run()
        // the drawing thread may already be gone: finish anyway
        recHandler.postDelayed(finish, 2000)
    }

    private val recTick = object : Runnable {
        override fun run() {
            val s = (android.os.SystemClock.uptimeMillis() - recordStarted) / 1000
            b.recChip.text = "● " + Fa.digits("%02d:%02d".format(java.util.Locale.ROOT, s / 60, s % 60))
            b.recChip.postDelayed(this, 500)
        }
    }

    private fun showRecording(on: Boolean) {
        b.recChip.removeCallbacks(recTick)
        b.recChip.visibility = if (on) View.VISIBLE else View.GONE
        if (on) recTick.run()
        b.shutter.setBackgroundResource(
            if (on) R.drawable.bg_shutter_recording else if (videoMode) R.drawable.bg_shutter_video else R.drawable.bg_shutter,
        )
        b.shutter.contentDescription = getString(if (on) R.string.ar_record_stop else R.string.ar_record_start)
        val v = if (on) View.INVISIBLE else View.VISIBLE
        b.hint.visibility = v
        b.btnFlip.visibility = if (on || !packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_FRONT)) View.INVISIBLE else View.VISIBLE
        b.modePhoto.visibility = v
        b.modeVideo.visibility = v
        b.modeChip.visibility = v
        b.btnClose.isEnabled = !on
    }

    private fun showThumb(bmp: Bitmap?) {
        if (bmp != null) b.thumb.setImageBitmap(bmp)
        b.thumb.visibility = View.VISIBLE
        b.thumb.scaleX = 0.6f
        b.thumb.scaleY = 0.6f
        b.thumb.animate().scaleX(1f).scaleY(1f).setDuration(200).start()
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
            val t0 = android.os.SystemClock.uptimeMillis()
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
                } catch (e: Exception) {
                    android.util.Log.w("YadnegarAR", "photo", e)
                    null
                }
            }
            b.shutter.isEnabled = true
            android.util.Log.i("YadnegarAR", "photo saved: ${file != null}, ${android.os.SystemClock.uptimeMillis() - t0} ms")
            if (file == null) {
                toast(R.string.ar_capture_failed)
                return@launch
            }
            lastPhoto = file
            showThumb(Bitmap.createScaledBitmap(bmp, bmp.width / 6, bmp.height / 6, true))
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
        if (NoteRepository.isVideo(f.name)) pm.menu.add(0, 4, 3, R.string.play_video)
        pm.setOnMenuItemClickListener {
            when (it.itemId) {
                4 -> if (!Share.play(this, f)) toast(R.string.no_video_player)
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
        /** Debug builds only (testing/): paint the hand finder's hands see-through. */
        const val EXTRA_SHOW_HANDS = "show_hands"
        private const val PREFS = "ar"
        private const val PREF_HANDS = "hands"
        val BACK_ZOOMS = floatArrayOf(1f, 2f, 3f, 5f)
        val FRONT_ZOOMS = floatArrayOf(1f, 1.5f, 2f)
    }
}
