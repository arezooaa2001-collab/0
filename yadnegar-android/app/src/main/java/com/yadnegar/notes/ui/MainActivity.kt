package com.yadnegar.notes.ui

import android.content.Intent
import android.os.Bundle
import android.view.View
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.widget.PopupMenu
import androidx.core.widget.doAfterTextChanged
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.RecyclerView
import androidx.recyclerview.widget.StaggeredGridLayoutManager
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.google.android.material.snackbar.Snackbar
import com.yadnegar.notes.R
import com.yadnegar.notes.ar.ArActivity
import com.yadnegar.notes.data.Backup
import com.yadnegar.notes.data.Note
import com.yadnegar.notes.data.NoteRepository
import com.yadnegar.notes.data.Writer
import com.yadnegar.notes.databinding.ActivityMainBinding
import com.yadnegar.notes.util.BaseActivity
import com.yadnegar.notes.util.Fa
import com.yadnegar.notes.util.NoteColors
import com.yadnegar.notes.util.Share
import com.yadnegar.notes.util.onBars
import com.yadnegar.notes.util.padWith
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlin.math.roundToInt

class MainActivity : BaseActivity() {

    private lateinit var b: ActivityMainBinding
    private lateinit var repo: NoteRepository
    private lateinit var adapter: NotesAdapter
    private var loadJob: Job? = null

    private val exportLauncher =
        registerForActivityResult(ActivityResultContracts.CreateDocument("application/zip")) { uri ->
            if (uri == null) return@registerForActivityResult
            lifecycleScope.launch {
                val n = withContext(Dispatchers.IO) { runCatching { Backup.export(this@MainActivity, uri) }.getOrNull() }
                if (n == null) toast(R.string.backup_failed) else toast(getString(R.string.backup_done, Fa.num(n)))
            }
        }

    private val importLauncher =
        registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
            if (uri == null) return@registerForActivityResult
            lifecycleScope.launch {
                val n = withContext(Dispatchers.IO) { runCatching { Backup.import(this@MainActivity, uri) }.getOrDefault(-1) }
                if (n < 0) toast(R.string.restore_failed) else toast(getString(R.string.restore_done, Fa.num(n)))
                reload()
            }
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        b = ActivityMainBinding.inflate(layoutInflater)
        setContentView(b.root)
        repo = NoteRepository.get(this)

        val d = resources.displayMetrics.density
        b.root.onBars { bars ->
            b.root.padWith(left = bars.left, top = bars.top, right = bars.right)
            b.list.padWith(bottom = bars.bottom)
            (b.fabAdd.layoutParams as androidx.coordinatorlayout.widget.CoordinatorLayout.LayoutParams)
                .bottomMargin = (16 * d).roundToInt() + bars.bottom
            (b.fabDraw.layoutParams as androidx.coordinatorlayout.widget.CoordinatorLayout.LayoutParams)
                .bottomMargin = (92 * d).roundToInt() + bars.bottom
            b.fabAdd.requestLayout()
            b.fabDraw.requestLayout()
        }

        adapter = NotesAdapter(repo, onClick = ::openNote, onLongClick = ::showNoteMenu)
        val columns = if (resources.configuration.screenWidthDp >= 600) 3 else 2
        b.list.layoutManager = StaggeredGridLayoutManager(columns, StaggeredGridLayoutManager.VERTICAL)
        b.list.adapter = adapter
        b.list.addOnScrollListener(object : RecyclerView.OnScrollListener() {
            override fun onScrolled(rv: RecyclerView, dx: Int, dy: Int) {
                if (dy > 6) b.fabAdd.shrink() else if (dy < -6) b.fabAdd.extend()
            }
        })

        b.fabAdd.setOnClickListener { startActivity(NoteEditorActivity.intent(this, null)) }
        b.fabDraw.setOnClickListener { startActivity(NoteEditorActivity.intent(this, null, startDrawing = true)) }
        b.arCard.setOnClickListener { startActivity(Intent(this, ArActivity::class.java)) }
        b.arStart.setOnClickListener { startActivity(Intent(this, ArActivity::class.java)) }

        b.search.doAfterTextChanged {
            b.searchClear.visibility = if (it.isNullOrEmpty()) View.GONE else View.VISIBLE
            reload(debounce = true)
        }
        b.search.setOnEditorActionListener { v, id, _ ->
            if (id == EditorInfo.IME_ACTION_SEARCH) {
                getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(v.windowToken, 0)
                true
            } else false
        }
        b.searchClear.setOnClickListener { b.search.text = null }

        b.toolbar.setOnMenuItemClickListener {
            when (it.itemId) {
                R.id.action_backup -> exportLauncher.launch("yadnegar-backup-${Fa.dateForFile(System.currentTimeMillis())}.zip")
                R.id.action_restore -> importLauncher.launch(arrayOf("application/zip", "application/octet-stream", "*/*"))
                R.id.action_about -> MaterialAlertDialogBuilder(this)
                    .setTitle(R.string.app_name)
                    .setMessage(R.string.about_text)
                    .setPositiveButton(R.string.ok, null)
                    .show()
            }
            true
        }
    }

    override fun onResume() {
        super.onResume()
        reload()
    }

    private fun reload(debounce: Boolean = false) {
        val query = b.search.text?.toString().orEmpty()
        loadJob?.cancel()
        loadJob = lifecycleScope.launch {
            if (debounce) delay(220)
            val notes = withContext(Dispatchers.IO) {
                Writer.awaitPending()
                repo.search(query)
            }
            adapter.submitList(notes)
            val empty = notes.isEmpty()
            b.empty.visibility = if (empty) View.VISIBLE else View.GONE
            if (empty) {
                val searching = query.isNotBlank()
                b.emptyTitle.setText(if (searching) R.string.no_results else R.string.empty_title)
                b.emptySub.visibility = if (searching) View.GONE else View.VISIBLE
            }
        }
    }

    private fun openNote(n: Note) = startActivity(NoteEditorActivity.intent(this, n.id))

    private fun showNoteMenu(n: Note, anchor: View) {
        val pm = PopupMenu(this, anchor)
        pm.menu.add(0, 1, 0, if (n.pinned) R.string.unpin else R.string.pin)
        pm.menu.add(0, 2, 1, R.string.color)
        pm.menu.add(0, 3, 2, R.string.share)
        pm.menu.add(0, 4, 3, R.string.delete)
        pm.setOnMenuItemClickListener { item ->
            when (item.itemId) {
                1 -> update(n) { it.pinned = !it.pinned }
                2 -> NoteColors.pick(this, n.color) { c -> update(n) { it.color = c } }
                3 -> lifecycleScope.launch {
                    val body = withContext(Dispatchers.IO) { repo.readBody(n.id) }
                    Share.note(this@MainActivity, n.title, body, n.images.map { repo.imageFile(n.id, it) })
                }
                4 -> confirmDelete(n)
            }
            true
        }
        pm.show()
    }

    private fun update(n: Note, change: (Note) -> Unit) {
        lifecycleScope.launch {
            withContext(Dispatchers.IO) {
                val fresh = repo.read(n.id) ?: return@withContext
                change(fresh)
                repo.save(fresh, null)
            }
            reload()
        }
    }

    private fun confirmDelete(n: Note) {
        MaterialAlertDialogBuilder(this)
            .setTitle(R.string.delete_note_q)
            .setMessage(R.string.delete_note_msg)
            .setNegativeButton(R.string.cancel, null)
            .setPositiveButton(R.string.delete) { _, _ ->
                lifecycleScope.launch {
                    withContext(Dispatchers.IO) { repo.delete(n.id) }
                    reload()
                    Snackbar.make(b.root, R.string.note_deleted, Snackbar.LENGTH_SHORT).show()
                }
            }
            .show()
    }
}
