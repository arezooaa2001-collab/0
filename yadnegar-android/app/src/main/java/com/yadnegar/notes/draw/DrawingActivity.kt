package com.yadnegar.notes.draw

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.View
import androidx.activity.OnBackPressedCallback
import androidx.core.content.ContextCompat
import androidx.core.view.updateLayoutParams
import androidx.lifecycle.lifecycleScope
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.yadnegar.notes.R
import com.yadnegar.notes.data.NoteRepository
import com.yadnegar.notes.databinding.ActivityDrawingBinding
import com.yadnegar.notes.util.BaseActivity
import com.yadnegar.notes.util.ColorDots
import com.yadnegar.notes.util.onBars
import com.yadnegar.notes.util.padWith
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import kotlin.math.roundToInt

/** Full screen drawing editor. Saves the picture into a note. */
class DrawingActivity : BaseActivity() {

    private lateinit var b: ActivityDrawingBinding
    private lateinit var repo: NoteRepository
    private lateinit var noteId: String
    private var imageName: String? = null
    private var saving = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        b = ActivityDrawingBinding.inflate(layoutInflater)
        setContentView(b.root)
        repo = NoteRepository.get(this)
        noteId = intent.getStringExtra(EXTRA_NOTE_ID) ?: run { finish(); return }
        imageName = intent.getStringExtra(EXTRA_IMAGE)

        b.root.onBars { bars ->
            b.root.padWith(left = bars.left, top = bars.top, right = bars.right)
            b.panel.padWith(bottom = bars.bottom)
        }

        val canvas = b.canvas
        canvas.onHistoryChanged = ::refreshButtons
        refreshButtons()

        b.tools.check(R.id.toolPen)
        b.tools.addOnButtonCheckedListener { _, id, checked ->
            if (!checked) return@addOnButtonCheckedListener
            canvas.tool = when (id) {
                R.id.toolMarker -> DrawingView.Tool.MARKER
                R.id.toolNeon -> DrawingView.Tool.NEON
                R.id.toolEraser -> DrawingView.Tool.ERASER
                else -> DrawingView.Tool.PEN
            }
            refreshSizeDot()
        }

        canvas.color = ColorDots.DRAW_COLORS[0]
        ColorDots.populate(b.colors, ColorDots.DRAW_COLORS, canvas.color,
            ContextCompat.getColor(this, R.color.brand)) { c ->
            canvas.color = c
            if (canvas.tool == DrawingView.Tool.ERASER) b.tools.check(R.id.toolPen)
            refreshSizeDot()
        }

        b.size.addOnChangeListener { _, v, _ ->
            canvas.brushDp = v
            refreshSizeDot()
        }
        canvas.brushDp = b.size.value
        refreshSizeDot()

        b.btnUndo.setOnClickListener { canvas.undo() }
        b.btnRedo.setOnClickListener { canvas.redo() }
        b.btnClear.setOnClickListener {
            MaterialAlertDialogBuilder(this)
                .setTitle(R.string.clear_q)
                .setNegativeButton(R.string.cancel, null)
                .setPositiveButton(R.string.clear) { _, _ -> canvas.clearAll() }
                .show()
        }
        b.btnSave.setOnClickListener { save() }
        b.btnClose.setOnClickListener { close() }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() = close()
        })

        load()
    }

    private fun load() {
        val name = imageName
        if (name == null) {
            b.canvas.setup(null, null)
            return
        }
        b.progress.visibility = View.VISIBLE
        lifecycleScope.launch {
            val (base, ink) = withContext(Dispatchers.IO) {
                val main = repo.imageFile(noteId, name)
                val layer = repo.layerFile(noteId, name)
                val baseF = repo.baseFile(noteId, name)
                if (layer.exists()) {
                    val baseBmp = if (baseF.exists()) decode(baseF) else null
                    baseBmp to decode(layer)
                } else {
                    // a photo (e.g. from AR): draw on top of it
                    decode(main) to null
                }
            }
            b.progress.visibility = View.GONE
            b.canvas.setup(base, ink)
        }
    }

    private fun decode(f: File): Bitmap? =
        BitmapFactory.decodeFile(f.path, BitmapFactory.Options().apply {
            inPreferredConfig = Bitmap.Config.ARGB_8888
        })

    private fun refreshButtons() {
        b.btnUndo.isEnabled = b.canvas.canUndo
        b.btnRedo.isEnabled = b.canvas.canRedo
    }

    private fun refreshSizeDot() {
        val d = resources.displayMetrics.density
        val mult = when (b.canvas.tool) {
            DrawingView.Tool.MARKER -> 2.6f
            DrawingView.Tool.NEON -> 2.2f
            DrawingView.Tool.ERASER -> 3f
            else -> 1f
        }
        val px = (b.canvas.brushDp * mult * d).coerceIn(4 * d, 40 * d).roundToInt()
        b.sizeDot.updateLayoutParams {
            width = px
            height = px
        }
        b.sizeDot.background = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            if (b.canvas.tool == DrawingView.Tool.ERASER) {
                setColor(0)
                setStroke((1.5f * d).roundToInt(), ContextCompat.getColor(this@DrawingActivity, R.color.on_bg_muted))
            } else {
                setColor(b.canvas.color)
                setStroke((1 * d).roundToInt(), ContextCompat.getColor(this@DrawingActivity, R.color.outline))
            }
        }
    }

    private fun close() {
        if (!b.canvas.modified || saving) {
            finish()
            return
        }
        MaterialAlertDialogBuilder(this)
            .setTitle(R.string.discard_q)
            .setMessage(R.string.discard_msg)
            .setNeutralButton(R.string.cancel, null)
            .setNegativeButton(R.string.discard) { _, _ -> finish() }
            .setPositiveButton(R.string.save) { _, _ -> save() }
            .show()
    }

    private fun save() {
        if (saving) return
        if (!b.canvas.modified && imageName != null) {
            finish()
            return
        }
        val flat = b.canvas.exportFlattened() ?: return
        val ink = b.canvas.exportInk() ?: return
        saving = true
        b.progress.visibility = View.VISIBLE
        b.btnSave.isEnabled = false
        val name = imageName ?: repo.newImageName("draw")
        val hadBase = b.canvas.hasBase
        lifecycleScope.launch {
            val ok = withContext(Dispatchers.IO) {
                try {
                    val main = repo.imageFile(noteId, name)
                    val baseF = repo.baseFile(noteId, name)
                    // keep the original photo so the drawing on it stays editable
                    if (hadBase && !baseF.exists() && main.exists()) main.copyTo(baseF, overwrite = true)
                    write(ink, repo.layerFile(noteId, name))
                    write(flat, main)
                    repo.touch(noteId)
                    true
                } catch (_: Exception) {
                    false
                }
            }
            if (ok) {
                toast(R.string.drawing_saved)
                setResult(RESULT_OK)
                finish()
            } else {
                saving = false
                b.progress.visibility = View.GONE
                b.btnSave.isEnabled = true
                toast(R.string.save_failed)
            }
        }
    }

    private fun write(bmp: Bitmap, file: File) {
        val tmp = File(file.path + ".tmp")
        tmp.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
        if (!tmp.renameTo(file)) {
            tmp.copyTo(file, overwrite = true)
            tmp.delete()
        }
    }

    companion object {
        const val EXTRA_NOTE_ID = "note_id"
        const val EXTRA_IMAGE = "image"

        fun intent(context: Context, noteId: String, imageName: String?) =
            Intent(context, DrawingActivity::class.java)
                .putExtra(EXTRA_NOTE_ID, noteId)
                .putExtra(EXTRA_IMAGE, imageName)
    }
}
