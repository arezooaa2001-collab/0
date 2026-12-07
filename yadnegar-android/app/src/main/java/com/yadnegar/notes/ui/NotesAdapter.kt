package com.yadnegar.notes.ui

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import com.yadnegar.notes.R
import com.yadnegar.notes.data.Note
import com.yadnegar.notes.data.NoteRepository
import com.yadnegar.notes.databinding.ItemNoteBinding
import com.yadnegar.notes.util.Fa
import com.yadnegar.notes.util.NoteColors
import com.yadnegar.notes.util.Thumbs

class NotesAdapter(
    private val repo: NoteRepository,
    private val onClick: (Note) -> Unit,
    private val onLongClick: (Note, View) -> Unit,
) : ListAdapter<Note, NotesAdapter.Holder>(Diff) {

    class Holder(val b: ItemNoteBinding) : RecyclerView.ViewHolder(b.root)

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
        Holder(ItemNoteBinding.inflate(LayoutInflater.from(parent.context), parent, false))

    override fun onBindViewHolder(h: Holder, position: Int) {
        val n = getItem(position)
        val ctx = h.itemView.context
        val b = h.b
        b.card.setCardBackgroundColor(NoteColors.get(ctx, n.color))

        val preview = n.preview.trim()
        b.title.text = n.title.ifBlank {
            if (preview.isEmpty() && n.images.isNotEmpty()) ctx.getString(R.string.drawing_only)
            else ctx.getString(R.string.untitled)
        }
        b.title.visibility = if (n.title.isBlank() && preview.isNotEmpty()) View.GONE else View.VISIBLE
        b.preview.text = preview
        b.preview.visibility = if (preview.isEmpty()) View.GONE else View.VISIBLE
        b.pin.visibility = if (n.pinned) View.VISIBLE else View.GONE
        b.date.text = Fa.short(n.updated)

        val img = n.images.lastOrNull()
        if (img != null) {
            b.thumb.visibility = View.VISIBLE
            Thumbs.load(b.thumb, repo.imageFile(n.id, img), 400)
        } else {
            b.thumb.visibility = View.GONE
            b.thumb.setImageDrawable(null)
        }

        b.card.setOnClickListener { onClick(n) }
        b.card.setOnLongClickListener {
            onLongClick(n, it)
            true
        }
    }

    object Diff : DiffUtil.ItemCallback<Note>() {
        override fun areItemsTheSame(a: Note, b: Note) = a.id == b.id
        override fun areContentsTheSame(a: Note, b: Note) = a == b
    }
}
