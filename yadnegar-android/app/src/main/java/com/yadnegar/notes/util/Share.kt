package com.yadnegar.notes.util

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.core.content.FileProvider
import com.yadnegar.notes.R
import java.io.File

object Share {
    private fun uri(context: Context, file: File): Uri =
        FileProvider.getUriForFile(context, "${context.packageName}.files", file)

    private fun mime(file: File) = if (file.name.endsWith(".mp4")) "video/mp4" else "image/png"

    fun note(context: Context, title: String, body: String, images: List<File>) {
        val text = listOf(title, body).filter { it.isNotBlank() }.joinToString("\n\n")
        val types = images.map(::mime).distinct()
        val intent = if (images.isEmpty()) {
            Intent(Intent.ACTION_SEND).apply { type = "text/plain" }
        } else if (images.size == 1) {
            Intent(Intent.ACTION_SEND).apply {
                type = types[0]
                putExtra(Intent.EXTRA_STREAM, uri(context, images[0]))
            }
        } else {
            Intent(Intent.ACTION_SEND_MULTIPLE).apply {
                type = types.singleOrNull() ?: "*/*"
                putParcelableArrayListExtra(Intent.EXTRA_STREAM, ArrayList(images.map { uri(context, it) }))
            }
        }
        if (text.isNotBlank()) intent.putExtra(Intent.EXTRA_TEXT, text)
        if (title.isNotBlank()) intent.putExtra(Intent.EXTRA_SUBJECT, title)
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        context.startActivity(Intent.createChooser(intent, context.getString(R.string.share)))
    }

    fun image(context: Context, file: File) = note(context, "", "", listOf(file))

    /** Opens a video in the phone's video player. Returns false if there is none. */
    fun play(context: Context, file: File): Boolean = try {
        context.startActivity(
            Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri(context, file), "video/mp4")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION),
        )
        true
    } catch (_: Exception) {
        false
    }

    /** Copies a picture (PNG) or video (MP4) into the phone's gallery (Pictures or Movies/Yadnegar). */
    fun toGallery(context: Context, file: File): Boolean = try {
        val video = file.name.endsWith(".mp4")
        val name = "Yadnegar_${System.currentTimeMillis()}." + if (video) "mp4" else "png"
        val folder = if (video) Environment.DIRECTORY_MOVIES else Environment.DIRECTORY_PICTURES
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, name)
                put(MediaStore.MediaColumns.MIME_TYPE, mime(file))
                put(MediaStore.MediaColumns.RELATIVE_PATH, "$folder/Yadnegar")
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }
            val resolver = context.contentResolver
            val collection = if (video) MediaStore.Video.Media.EXTERNAL_CONTENT_URI else MediaStore.Images.Media.EXTERNAL_CONTENT_URI
            val item = resolver.insert(collection, values)!!
            resolver.openOutputStream(item)!!.use { out -> file.inputStream().use { it.copyTo(out) } }
            values.clear()
            values.put(MediaStore.MediaColumns.IS_PENDING, 0)
            resolver.update(item, values, null, null)
            true
        } else {
            @Suppress("DEPRECATION")
            val dir = File(Environment.getExternalStoragePublicDirectory(folder), "Yadnegar")
            dir.mkdirs()
            val out = File(dir, name)
            file.copyTo(out, overwrite = true)
            @Suppress("DEPRECATION")
            context.sendBroadcast(Intent(Intent.ACTION_MEDIA_SCANNER_SCAN_FILE, Uri.fromFile(out)))
            true
        }
    } catch (_: Exception) {
        false
    }
}
