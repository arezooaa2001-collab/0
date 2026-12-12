package com.yadnegar.notes

import android.content.Context
import android.net.Uri
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.yadnegar.notes.data.Backup
import com.yadnegar.notes.data.NoteRepository
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

@RunWith(AndroidJUnit4::class)
class RepositoryTest {
    private val ctx: Context = ApplicationProvider.getApplicationContext()
    private val repo = NoteRepository.get(ctx)

    @Test
    fun hugeTextIsStoredCompletely() {
        val n = repo.create()
        n.title = "متن بلند"
        // ~6 MB of Persian text: there is no length limit
        val body = buildString { repeat(200_000) { append("سلام دنیا، این یک آزمایش است. ") } }
        repo.save(n, body)
        val back = repo.read(n.id)!!
        assertEquals("متن بلند", back.title)
        assertEquals(body, repo.readBody(n.id))
        assertEquals(400, back.preview.length)
    }

    @Test
    fun pinnedNotesComeFirstThenNewest() {
        repo.root.deleteRecursively(); repo.root.mkdirs()
        val a = repo.create("a").also { it.updated = 1000; repo.save(it, "") }
        val b = repo.create("b").also { it.updated = 3000; repo.save(it, "") }
        val c = repo.create("c").also { it.updated = 2000; it.pinned = true; repo.save(it, "") }
        assertEquals(listOf(c.id, b.id, a.id), repo.list().map { it.id })
    }

    @Test
    fun searchLooksInsideBody() {
        val n = repo.create("خرید")
        repo.save(n, "نان، شیر، " + "x".repeat(1000) + " پنیر لیقوان")
        assertTrue(repo.search("لیقوان").any { it.id == n.id })
        assertTrue(repo.search("خرید").any { it.id == n.id })
    }

    @Test
    fun imagesIgnoreHelperFilesAndDeleteTogether() {
        val n = repo.create()
        val name = repo.newImageName("draw")
        repo.imageFile(n.id, name).writeText("x")
        repo.layerFile(n.id, name).writeText("x")
        repo.baseFile(n.id, name).writeText("x")
        assertEquals(listOf(name), repo.images(n.id))
        repo.deleteImage(n.id, name)
        assertTrue(repo.images(n.id).isEmpty())
        assertTrue(!repo.layerFile(n.id, name).exists())
    }

    @Test
    fun backupRoundTrip() {
        repo.root.deleteRecursively(); repo.root.mkdirs()
        val n = repo.create("پشتیبان")
        repo.save(n, "متن مهم")
        repo.imageFile(n.id, "draw_1.png").writeBytes(byteArrayOf(1, 2, 3))
        val zip = File(ctx.cacheDir, "b.zip")
        assertEquals(1, Backup.export(ctx, Uri.fromFile(zip)))

        repo.delete(n.id)
        assertNull(repo.read(n.id))
        assertEquals(1, Backup.import(ctx, Uri.fromFile(zip)))
        assertEquals("پشتیبان", repo.read(n.id)!!.title)
        assertEquals("متن مهم", repo.readBody(n.id))
        assertEquals(listOf("draw_1.png"), repo.images(n.id))
    }

    @Test
    fun notABackupIsRejected() {
        val bad = File(ctx.cacheDir, "bad.zip").apply { writeText("hello") }
        assertEquals(-1, Backup.import(ctx, Uri.fromFile(bad)))
    }
}
