package com.yadnegar.notes

import android.content.Context
import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import android.widget.EditText
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.yadnegar.notes.data.NoteRepository
import com.yadnegar.notes.data.Writer
import com.yadnegar.notes.draw.DrawingActivity
import com.yadnegar.notes.draw.DrawingView
import com.yadnegar.notes.ui.NoteEditorActivity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import kotlin.math.sin

@RunWith(AndroidJUnit4::class)
class FlowTest {
    private val ctx: Context = ApplicationProvider.getApplicationContext()
    private val repo = NoteRepository.get(ctx)

    @get:Rule
    val showOverLock = ShowOverLockRule()

    @Before
    fun clean() {
        Writer.awaitPending()
        repo.root.deleteRecursively()
        repo.root.mkdirs()
    }

    private fun idle() = InstrumentationRegistry.getInstrumentation().waitForIdleSync()

    @Test
    fun editor_textSurvivesClosingAndReopening() {
        val long = buildString { repeat(5000) { append("خط شماره $it از یک یادداشت خیلی طولانی\n") } }
        val sc = ActivityScenario.launch<NoteEditorActivity>(NoteEditorActivity.intent(ctx, null))
        sc.onActivity { a ->
            a.findViewById<EditText>(R.id.title).setText("یادداشت آزمایشی")
            a.findViewById<EditText>(R.id.body).setText("سلام!\n$long")
        }
        idle()
        sc.close() // leave the screen, like closing the app
        Writer.awaitPending()

        val notes = repo.list()
        assertEquals(1, notes.size)
        assertEquals("یادداشت آزمایشی", notes[0].title)
        assertEquals("سلام!\n$long", repo.readBody(notes[0].id))

        ActivityScenario.launch<NoteEditorActivity>(NoteEditorActivity.intent(ctx, notes[0].id)).use { sc2 ->
            sc2.onActivity { a ->
                assertEquals("یادداشت آزمایشی", a.findViewById<EditText>(R.id.title).text.toString())
                assertEquals("سلام!\n$long", a.findViewById<EditText>(R.id.body).text.toString())
            }
        }
    }

    @Test
    fun editor_autosavesWhileTyping() {
        val sc = ActivityScenario.launch<NoteEditorActivity>(NoteEditorActivity.intent(ctx, null))
        sc.onActivity { a -> a.findViewById<EditText>(R.id.body).setText("ذخیره خودکار") }
        // no close: the app could be killed at any moment; autosave runs shortly after typing
        Thread.sleep(2500)
        Writer.awaitPending()
        assertTrue(repo.list().any { repo.readBody(it.id) == "ذخیره خودکار" })
        sc.close()
    }

    @Test
    fun editor_emptyNoteIsNotKept() {
        val sc = ActivityScenario.launch<NoteEditorActivity>(NoteEditorActivity.intent(ctx, null))
        idle()
        sc.close()
        Writer.awaitPending()
        assertTrue(repo.list().isEmpty())
    }

    private fun drag(v: View, pts: List<Pair<Float, Float>>) {
        val t = SystemClock.uptimeMillis()
        v.dispatchTouchEvent(MotionEvent.obtain(t, t, MotionEvent.ACTION_DOWN, pts[0].first, pts[0].second, 0))
        pts.drop(1).forEachIndexed { i, p ->
            v.dispatchTouchEvent(MotionEvent.obtain(t, t + 10L * i, MotionEvent.ACTION_MOVE, p.first, p.second, 0))
        }
        val l = pts.last()
        v.dispatchTouchEvent(MotionEvent.obtain(t, t + 999, MotionEvent.ACTION_UP, l.first, l.second, 0))
    }

    private fun wave(x0: Float, y0: Float, w: Float, amp: Float) =
        (0..40).map { i -> (x0 + w * i / 40f) to (y0 + amp * sin(i / 40f * 6.28f * 2)) }

    @Test
    fun drawing_undoRedoAndSave_thenEditAgain() {
        val note = repo.create("")
        val sc = ActivityScenario.launch<DrawingActivity>(DrawingActivity.intent(ctx, note.id, null))
        idle()
        sc.onActivity { a ->
            val canvas = a.findViewById<DrawingView>(R.id.canvas)
            canvas.color = 0xFFF44336.toInt()
            drag(canvas, wave(100f, 400f, 700f, 120f))
            canvas.tool = DrawingView.Tool.NEON
            drag(canvas, wave(100f, 800f, 700f, -150f))
            canvas.tool = DrawingView.Tool.ERASER
            drag(canvas, listOf(100f to 400f, 800f to 400f))
            assertTrue(canvas.canUndo)
            canvas.undo()
            assertTrue(canvas.canRedo)
            canvas.redo()
            assertFalse(canvas.canRedo)
            a.findViewById<View>(R.id.btnSave).performClick()
        }
        val end = SystemClock.uptimeMillis() + 120_000
        while (repo.images(note.id).isEmpty() && SystemClock.uptimeMillis() < end) Thread.sleep(100)
        val imgs = repo.images(note.id)
        assertEquals(1, imgs.size)
        assertTrue(repo.layerFile(note.id, imgs[0]).exists())
        sc.close()

        // re-open the saved drawing: the ink layer is editable again
        ActivityScenario.launch<DrawingActivity>(DrawingActivity.intent(ctx, note.id, imgs[0])).use { sc2 ->
            Thread.sleep(1500)
            idle()
            sc2.onActivity { a ->
                val canvas = a.findViewById<DrawingView>(R.id.canvas)
                assertFalse(canvas.hasBase) // white paper, not a photo
                assertFalse(canvas.modified)
            }
        }
    }
}
