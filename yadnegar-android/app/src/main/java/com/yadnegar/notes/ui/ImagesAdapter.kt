package com.yadnegar.notes.ui

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.recyclerview.widget.RecyclerView
import com.yadnegar.notes.data.NoteRepository
import com.yadnegar.notes.databinding.ItemImageBinding
import com.yadnegar.notes.util.Thumbs
import java.io.File

class ImagesAdapter(
    private val onClick: (String) -> Unit,
    private val onLongClick: (String, View) -> Unit,
) : RecyclerView.Adapter<ImagesAdapter.Holder>() {

    class Holder(val b: ItemImageBinding) : RecyclerView.ViewHolder(b.root)

    private var items: List<Pair<String, File>> = emptyList()

    fun submit(list: List<Pair<String, File>>) {
        items = list
        @Suppress("NotifyDataSetChanged")
        notifyDataSetChanged()
    }

    override fun getItemCount() = items.size

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
        Holder(ItemImageBinding.inflate(LayoutInflater.from(parent.context), parent, false))

    override fun onBindViewHolder(h: Holder, position: Int) {
        val (name, file) = items[position]
        Thumbs.load(h.b.image, file, 360)
        h.b.play.visibility = if (NoteRepository.isVideo(name)) View.VISIBLE else View.GONE
        h.b.card.setOnClickListener { onClick(name) }
        h.b.card.setOnLongClickListener {
            onLongClick(name, it)
            true
        }
    }
}
