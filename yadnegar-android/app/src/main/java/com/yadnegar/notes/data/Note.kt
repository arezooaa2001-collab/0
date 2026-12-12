package com.yadnegar.notes.data

/** Lightweight note metadata. The (unbounded) body text lives in its own file. */
data class Note(
    val id: String,
    var title: String = "",
    var preview: String = "",
    var color: Int = 0,
    var pinned: Boolean = false,
    val created: Long = System.currentTimeMillis(),
    var updated: Long = created,
    /** File names of the note's pictures (drawings and AR photos), oldest first. */
    var images: List<String> = emptyList(),
)
