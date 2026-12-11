package com.yadnegar.notes.data

import android.content.Context
import android.util.AtomicFile
import org.json.JSONObject
import java.io.File
import java.util.Locale
import kotlin.random.Random

/**
 * Stores every note in the app's private storage:
 *
 *   files/notes/<id>/meta.json      title, color, pin, dates, short preview
 *   files/notes/<id>/body.txt       full text (no length limit)
 *   files/notes/<id>/<name>.png     pictures (drawings / AR photos)
 *   files/notes/<id>/<name>.mp4     AR videos
 *
 * Writes go through [AtomicFile], so a note is never left half-written,
 * and everything survives closing and reopening the app.
 */
class NoteRepository private constructor(context: Context) {

    val root: File = File(context.filesDir, "notes").apply { mkdirs() }
    private val lock = Any()

    fun dir(id: String) = File(root, id)

    fun list(): List<Note> {
        val dirs = root.listFiles { f -> f.isDirectory } ?: return emptyList()
        return dirs.mapNotNull { read(it.name) }
            .sortedWith(compareByDescending<Note> { it.pinned }.thenByDescending { it.updated })
    }

    fun search(query: String): List<Note> {
        val q = query.trim().lowercase(Locale.ROOT)
        if (q.isEmpty()) return list()
        return list().filter { n ->
            n.title.lowercase(Locale.ROOT).contains(q) ||
                n.preview.lowercase(Locale.ROOT).contains(q) ||
                readBody(n.id).lowercase(Locale.ROOT).contains(q)
        }
    }

    fun read(id: String): Note? {
        val f = File(dir(id), META)
        if (!f.exists()) return null
        return try {
            val j = JSONObject(AtomicFile(f).readFully().toString(Charsets.UTF_8))
            Note(
                id = id,
                title = j.optString("title"),
                preview = j.optString("preview"),
                color = j.optInt("color"),
                pinned = j.optBoolean("pinned"),
                created = j.optLong("created"),
                updated = j.optLong("updated"),
                images = images(id),
            )
        } catch (_: Exception) {
            null
        }
    }

    fun create(title: String = ""): Note {
        val now = System.currentTimeMillis()
        val id = "n" + now.toString(36) + Random.nextInt(0, 46656).toString(36)
        dir(id).mkdirs()
        val note = Note(id = id, title = title, created = now, updated = now)
        synchronized(lock) { writeMeta(note) }
        return note
    }

    fun readBody(id: String): String {
        val f = File(dir(id), BODY)
        if (!f.exists()) return ""
        return try {
            AtomicFile(f).readFully().toString(Charsets.UTF_8)
        } catch (_: Exception) {
            ""
        }
    }

    /** Saves metadata, and the body too when [body] is not null. */
    fun save(note: Note, body: String?) = synchronized(lock) {
        if (!dir(note.id).exists()) dir(note.id).mkdirs()
        if (body != null) {
            note.preview = body.take(PREVIEW_LEN)
            writeText(File(dir(note.id), BODY), body)
        }
        writeMeta(note)
    }

    /** Marks a note as changed now (used after a picture is added). */
    fun touch(id: String) = synchronized(lock) {
        val n = read(id) ?: return@synchronized
        n.updated = System.currentTimeMillis()
        writeMeta(n)
    }

    fun delete(id: String) = synchronized(lock) { dir(id).deleteRecursively() }

    fun images(id: String): List<String> =
        dir(id).list()?.filter(::isMainImage)?.sorted() ?: emptyList()

    fun imageFile(id: String, name: String) = File(dir(id), name)
    fun layerFile(id: String, name: String) = File(dir(id), name.removeSuffix(".png") + ".layer.png")
    fun baseFile(id: String, name: String) = File(dir(id), name.removeSuffix(".png") + ".base.png")

    fun newImageName(prefix: String) = "${prefix}_${System.currentTimeMillis()}.png"
    fun newVideoName(prefix: String) = "${prefix}_${System.currentTimeMillis()}.mp4"

    fun deleteImage(id: String, name: String) {
        imageFile(id, name).delete()
        layerFile(id, name).delete()
        baseFile(id, name).delete()
        touch(id)
    }

    fun isEmpty(note: Note, body: String) =
        note.title.isBlank() && body.isBlank() && images(note.id).isEmpty()

    private fun writeMeta(note: Note) {
        val j = JSONObject()
            .put("title", note.title)
            .put("preview", note.preview)
            .put("color", note.color)
            .put("pinned", note.pinned)
            .put("created", note.created)
            .put("updated", note.updated)
        writeText(File(dir(note.id), META), j.toString())
    }

    private fun writeText(f: File, text: String) {
        val af = AtomicFile(f)
        val out = af.startWrite()
        try {
            out.write(text.toByteArray(Charsets.UTF_8))
            af.finishWrite(out)
        } catch (e: Exception) {
            af.failWrite(out)
            throw e
        }
    }

    companion object {
        const val META = "meta.json"
        const val BODY = "body.txt"
        private const val PREVIEW_LEN = 400

        /** Pictures and videos shown in a note (not the drawing layers kept for editing). */
        fun isMainImage(name: String) =
            isVideo(name) || name.endsWith(".png") && !name.endsWith(".layer.png") && !name.endsWith(".base.png")

        fun isVideo(name: String) = name.endsWith(".mp4")

        @Volatile
        private var instance: NoteRepository? = null

        fun get(context: Context): NoteRepository =
            instance ?: synchronized(this) {
                instance ?: NoteRepository(context.applicationContext).also { instance = it }
            }
    }
}
