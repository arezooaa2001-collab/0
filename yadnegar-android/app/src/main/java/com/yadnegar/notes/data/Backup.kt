package com.yadnegar.notes.data

import android.content.Context
import android.net.Uri
import java.io.File
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

/** Exports all notes into one zip file and restores them from it. */
object Backup {
    private const val MARKER = "yadnegar-backup.txt"

    /** @return number of notes written */
    fun export(context: Context, uri: Uri): Int {
        val repo = NoteRepository.get(context)
        var count = 0
        val stream = context.contentResolver.openOutputStream(uri) ?: error("no stream")
        ZipOutputStream(stream.buffered()).use { zip ->
            zip.putNextEntry(ZipEntry(MARKER))
            zip.write("Yadnegar notes backup v1".toByteArray())
            zip.closeEntry()
            repo.root.listFiles { f -> f.isDirectory }?.forEach { dir ->
                if (!File(dir, NoteRepository.META).exists()) return@forEach
                count++
                dir.listFiles()?.filter { it.isFile }?.forEach { f ->
                    zip.putNextEntry(ZipEntry("notes/${dir.name}/${f.name}"))
                    f.inputStream().use { it.copyTo(zip) }
                    zip.closeEntry()
                }
            }
        }
        return count
    }

    /** @return number of notes restored, or -1 if the file is not a backup */
    fun import(context: Context, uri: Uri): Int {
        val repo = NoteRepository.get(context)
        val rootPath = repo.root.canonicalPath + File.separator
        val ids = HashSet<String>()
        var valid = false
        val stream = context.contentResolver.openInputStream(uri) ?: return -1
        ZipInputStream(stream.buffered()).use { zip ->
            while (true) {
                val e = zip.nextEntry ?: break
                if (e.name == MARKER) {
                    valid = true
                    continue
                }
                if (e.isDirectory || !e.name.startsWith("notes/")) continue
                val parts = e.name.removePrefix("notes/").split('/')
                if (parts.size != 2 || parts.any { it.isBlank() || it == ".." }) continue
                val target = File(repo.root, "${parts[0]}/${parts[1]}")
                // protects against "zip slip" paths
                if (!target.canonicalPath.startsWith(rootPath)) continue
                target.parentFile?.mkdirs()
                target.outputStream().use { zip.copyTo(it) }
                if (parts[1] == NoteRepository.META) ids.add(parts[0])
            }
        }
        return if (valid || ids.isNotEmpty()) ids.size else -1
    }
}
