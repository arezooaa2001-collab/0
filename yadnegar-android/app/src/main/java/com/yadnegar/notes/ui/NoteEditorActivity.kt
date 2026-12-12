package com.yadnegar.notes.ui

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.inputmethod.InputMethodManager
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.widget.PopupMenu
import androidx.core.widget.doAfterTextChanged
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.yadnegar.notes.R
import com.yadnegar.notes.ar.ArActivity
import com.yadnegar.notes.data.Note
import com.yadnegar.notes.data.NoteRepository
import com.yadnegar.notes.data.Writer
import com.yadnegar.notes.databinding.ActivityEditorBinding
import com.yadnegar.notes.draw.DrawingActivity
import com.yadnegar.notes.util.BaseActivity
import com.yadnegar.notes.util.Fa
import com.yadnegar.notes.util.NoteColors
import com.yadnegar.notes.util.Share
import com.yadnegar.notes.util.onBars
import com.yadnegar.notes.util.padWith
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Text editor for one note. Everything typed is saved automatically
 * (shortly after typing stops, and whenever the screen is left).
 */
class NoteEditorActivity : BaseActivity() {

    private lateinit var b: ActivityEditorBinding
    private lateinit var repo: NoteRepository
    private lateinit var note: Note
    private lateinit var images: ImagesAdapter

    private var dirty = false
    private val handler = Handler(Looper.getMainLooper())
    private val autoSave = Runnable { save() }
    private val updateCounter = Runnable { refreshCounter() }

    private val childLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { refreshImages() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        b = ActivityEditorBinding.inflate(layoutInflater)
        setContentView(b.root)
        repo = NoteRepository.get(this)

        val id = intent.getStringExtra(EXTRA_ID)
        note = id?.let { repo.read(it) } ?: repo.create()
        // keep the same note if the screen is recreated (rotation, theme change...)
        intent.putExtra(EXTRA_ID, note.id)

        b.root.onBars { bars ->
            b.root.padWith(left = bars.left, top = bars.top, right = bars.right, bottom = maxOf(bars.bottom, bars.ime))
        }

        b.title.setText(note.title)
        b.body.setText(repo.readBody(note.id))
        applyColor()
        refreshInfo()
        refreshCounter()

        b.title.doAfterTextChanged { changed() }
        b.body.doAfterTextChanged { changed() }

        b.toolbar.setNavigationOnClickListener { finish() }
        b.toolbar.setOnMenuItemClickListener {
            when (it.itemId) {
                R.id.action_pin -> {
                    note.pinned = !note.pinned
                    refreshPin()
                    toast(if (note.pinned) R.string.pin else R.string.unpin)
                    changed()
                }
                R.id.action_share -> {
                    save()
                    Share.note(this, b.title.text.toString(), b.body.text.toString(),
                        repo.images(note.id).map { n -> repo.imageFile(note.id, n) })
                }
                R.id.action_delete -> confirmDelete()
            }
            true
        }
        refreshPin()

        images = ImagesAdapter(onClick = ::openImage, onLongClick = ::imageMenu)
        b.images.layoutManager = LinearLayoutManager(this, LinearLayoutManager.HORIZONTAL, false)
        b.images.adapter = images

        b.btnDraw.setOnClickListener { openDrawing(null) }
        b.btnAr.setOnClickListener {
            save()
            childLauncher.launch(Intent(this, ArActivity::class.java).putExtra(ArActivity.EXTRA_NOTE_ID, note.id))
        }
        b.btnColor.setOnClickListener {
            NoteColors.pick(this, note.color) { c ->
                note.color = c
                applyColor()
                changed()
            }
        }

        if (savedInstanceState == null) {
            if (intent.getBooleanExtra(EXTRA_START_DRAWING, false)) {
                openDrawing(null)
            } else if (id == null) {
                b.body.requestFocus()
                handler.postDelayed({
                    getSystemService(InputMethodManager::class.java)
                        .showSoftInput(b.body, InputMethodManager.SHOW_IMPLICIT)
                }, 250)
            }
        }
    }

    override fun onResume() {
        super.onResume()
        refreshImages()
    }

    override fun onPause() {
        super.onPause()
        handler.removeCallbacks(autoSave)
        if (isFinishing && discardIfEmpty()) return
        if (dirty) save()
    }

    override fun onDestroy() {
        // also covers closing while the screen was already in the background
        if (isFinishing) discardIfEmpty()
        handler.removeCallbacksAndMessages(null)
        super.onDestroy()
    }

    /** A new note left without title, text or pictures is not kept. */
    private fun discardIfEmpty(): Boolean {
        note.title = b.title.text.toString()
        if (!repo.isEmpty(note, b.body.text.toString())) return false
        dirty = false
        val id = note.id
        Writer.run { repo.delete(id) }
        return true
    }

    private fun changed() {
        dirty = true
        handler.removeCallbacks(autoSave)
        handler.postDelayed(autoSave, 700)
        handler.removeCallbacks(updateCounter)
        handler.postDelayed(updateCounter, 300)
    }

    /** Snapshot the text on the main thread, write it on one background thread (in order). */
    private fun save() {
        handler.removeCallbacks(autoSave)
        note.title = b.title.text.toString()
        note.updated = System.currentTimeMillis()
        val snapshot = note.copy()
        val body = b.body.text.toString()
        dirty = false
        Writer.run { repo.save(snapshot, body) }
        refreshInfo()
    }

    private fun applyColor() {
        val c = NoteColors.get(this, note.color)
        b.root.setBackgroundColor(c)
        window.decorView.setBackgroundColor(c)
    }

    private fun refreshPin() {
        val item = b.toolbar.menu.findItem(R.id.action_pin)
        item.title = getString(if (note.pinned) R.string.unpin else R.string.pin)
        item.icon?.mutate()?.alpha = if (note.pinned) 255 else 110
    }

    private fun refreshInfo() {
        b.info.text = getString(R.string.edited_at, Fa.full(note.updated))
    }

    private fun refreshCounter() {
        val text = b.body.text
        var words = 0
        var inWord = false
        for (ch in text) {
            if (Character.isWhitespace(ch)) inWord = false
            else if (!inWord) {
                inWord = true
                words++
            }
        }
        b.counter.text = getString(R.string.chars_words, Fa.num(text.length), Fa.num(words))
    }

    private fun refreshImages() {
        lifecycleScope.launch {
            val list = withContext(Dispatchers.IO) {
                repo.images(note.id).map { it to repo.imageFile(note.id, it) }.reversed()
            }
            images.submit(list)
            b.images.visibility = if (list.isEmpty()) View.GONE else View.VISIBLE
        }
    }

    /** A picture opens for drawing on it; a video plays. */
    private fun openImage(name: String) {
        if (!NoteRepository.isVideo(name)) {
            openDrawing(name)
        } else if (!Share.play(this, repo.imageFile(note.id, name))) {
            toast(R.string.no_video_player)
        }
    }

    private fun openDrawing(imageName: String?) {
        save()
        childLauncher.launch(DrawingActivity.intent(this, note.id, imageName))
    }

    private fun imageMenu(name: String, anchor: View) {
        val file = repo.imageFile(note.id, name)
        val video = NoteRepository.isVideo(name)
        val pm = PopupMenu(this, anchor)
        pm.menu.add(0, 1, 0, if (video) R.string.play_video else R.string.edit_drawing)
        pm.menu.add(0, 2, 1, R.string.share)
        pm.menu.add(0, 3, 2, R.string.save_to_gallery)
        pm.menu.add(0, 4, 3, R.string.delete)
        pm.setOnMenuItemClickListener {
            when (it.itemId) {
                1 -> openImage(name)
                2 -> Share.image(this, file)
                3 -> saveToGallery(file)
                4 -> MaterialAlertDialogBuilder(this)
                    .setTitle(if (video) R.string.delete_video_q else R.string.delete_image_q)
                    .setNegativeButton(R.string.cancel, null)
                    .setPositiveButton(R.string.delete) { _, _ ->
                        lifecycleScope.launch {
                            withContext(Dispatchers.IO) { repo.deleteImage(note.id, name) }
                            refreshImages()
                        }
                    }
                    .show()
            }
            true
        }
        pm.show()
    }

    private fun confirmDelete() {
        MaterialAlertDialogBuilder(this)
            .setTitle(R.string.delete_note_q)
            .setMessage(R.string.delete_note_msg)
            .setNegativeButton(R.string.cancel, null)
            .setPositiveButton(R.string.delete) { _, _ ->
                handler.removeCallbacks(autoSave)
                dirty = false
                val id = note.id
                Writer.run { repo.delete(id) }
                toast(R.string.note_deleted)
                finish()
            }
            .show()
    }

    companion object {
        const val EXTRA_ID = "note_id"
        const val EXTRA_START_DRAWING = "start_drawing"

        fun intent(context: Context, id: String?, startDrawing: Boolean = false) =
            Intent(context, NoteEditorActivity::class.java)
                .putExtra(EXTRA_ID, id)
                .putExtra(EXTRA_START_DRAWING, startDrawing)
    }
}
