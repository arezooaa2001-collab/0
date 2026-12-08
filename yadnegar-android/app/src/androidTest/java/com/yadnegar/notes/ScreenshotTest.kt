package com.yadnegar.notes

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.yadnegar.notes.ar.ArActivity
import com.yadnegar.notes.ar.SensorEngine
import com.yadnegar.notes.data.NoteRepository
import com.yadnegar.notes.data.Writer
import com.yadnegar.notes.draw.DrawingActivity
import com.yadnegar.notes.draw.DrawingView
import com.yadnegar.notes.ui.MainActivity
import com.yadnegar.notes.ui.NoteEditorActivity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.FixMethodOrder
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.MethodSorters
import java.io.File
import kotlin.math.sin

/**
 * Walks through every screen and saves a picture of each one into
 * Android/data/com.yadnegar.notes/files/shots (pulled with adb for review).
 */
@RunWith(AndroidJUnit4::class)
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
class ScreenshotTest {
    private val ctx: Context = ApplicationProvider.getApplicationContext()
    private val repo = NoteRepository.get(ctx)
    private val shots = File(ctx.getExternalFilesDir(null), "shots").apply { mkdirs() }

    @get:Rule
    val showOverLock = ShowOverLockRule()

    @Before
    fun clean() {
        Writer.awaitPending()
        repo.root.deleteRecursively()
        repo.root.mkdirs()
    }

    private fun idle(ms: Long = 0) {
        if (ms > 0) Thread.sleep(ms)
        InstrumentationRegistry.getInstrumentation().waitForIdleSync()
    }

    private fun shot(view: View, name: String) {
        val bmp = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
        view.draw(Canvas(bmp))
        File(shots, "$name.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    private fun <A : Activity> shot(sc: ActivityScenario<A>, name: String) =
        sc.onActivity { shot(it.window.decorView, name) }

    private fun sampleDrawing(): Bitmap {
        val b = Bitmap.createBitmap(600, 800, Bitmap.Config.ARGB_8888)
        val c = Canvas(b)
        c.drawColor(Color.WHITE)
        val p = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = 18f
            strokeCap = Paint.Cap.ROUND
        }
        p.color = 0xFFFF6B57.toInt(); c.drawCircle(300f, 330f, 170f, p)
        p.color = 0xFF5B47E0.toInt(); c.drawLine(120f, 620f, 480f, 560f, p)
        p.color = 0xFF34C759.toInt(); c.drawLine(140f, 700f, 460f, 690f, p)
        return b
    }

    private fun seed(): String {
        repo.create("لیست خرید").also {
            it.color = 1; it.pinned = true
            repo.save(it, "نان سنگک\nشیر و پنیر\nسبزی خوردن\nچای")
        }
        repo.create("ایده‌های پروژه").also {
            it.color = 5
            repo.save(it, "یک برنامه یادداشت با قابلیت نقاشی و AR که همه چیز را خودکار ذخیره می‌کند.")
        }
        val drawingId = repo.create("نقاشی گربه").also {
            repo.save(it, "این نقاشی را برای تولد سارا کشیدم 🎂")
            repo.imageFile(it.id, "draw_1.png").outputStream().use { o ->
                sampleDrawing().compress(Bitmap.CompressFormat.PNG, 100, o)
            }
        }.id
        repo.create("").also {
            it.color = 3
            repo.save(it, "جلسه فردا ساعت ۱۰ صبح با تیم طراحی. فراموش نشود!")
        }
        repo.create("کتاب‌هایی که باید بخوانم").also {
            it.color = 7
            repo.save(it, "۱. بوف کور\n۲. کلیدر\n۳. سمفونی مردگان")
        }
        return drawingId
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
    fun s1_mainEmpty() {
        ActivityScenario.launch(MainActivity::class.java).use { sc ->
            idle(4000)
            shot(sc, "01_main_empty")
        }
    }

    @Test
    fun s2_mainWithNotes_andEditor() {
        val drawingId = seed()
        ActivityScenario.launch(MainActivity::class.java).use { sc ->
            idle(5000)
            sc.onActivity { a ->
                assertEquals(5, a.findViewById<androidx.recyclerview.widget.RecyclerView>(R.id.list).adapter!!.itemCount)
            }
            shot(sc, "02_main")
        }
        ActivityScenario.launch<NoteEditorActivity>(NoteEditorActivity.intent(ctx, drawingId)).use { sc ->
            idle(5000)
            shot(sc, "03_editor")
        }
    }

    @Test
    fun s3_drawing() {
        val note = repo.create("")
        ActivityScenario.launch<DrawingActivity>(DrawingActivity.intent(ctx, note.id, null)).use { sc ->
            idle(3000)
            sc.onActivity { a ->
                val c = a.findViewById<DrawingView>(R.id.canvas)
                c.color = 0xFFF44336.toInt()
                drag(c, wave(120f, 350f, 760f, 120f))
                c.tool = DrawingView.Tool.MARKER
                c.color = 0xFFFFEB3B.toInt()
                drag(c, listOf(150f to 700f, 900f to 700f))
                c.tool = DrawingView.Tool.NEON
                c.color = 0xFF2196F3.toInt()
                drag(c, wave(120f, 1000f, 760f, -150f))
                assertTrue(c.canUndo)
            }
            idle(1000)
            shot(sc, "04_drawing")
            sc.onActivity { it.findViewById<View>(R.id.btnSave).performClick() }
            val end = SystemClock.uptimeMillis() + 120_000
            while (repo.images(note.id).isEmpty() && SystemClock.uptimeMillis() < end) Thread.sleep(200)
            assertEquals(1, repo.images(note.id).size)
        }
    }

    private fun onMain(block: () -> Unit) = InstrumentationRegistry.getInstrumentation().runOnMainSync(block)

    /** The AR screen redraws constantly, so it is driven with plain timers instead of "wait for idle". */
    private fun startAr(intent: Intent): ArActivity {
        ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        val end = SystemClock.uptimeMillis() + 60_000
        while (SystemClock.uptimeMillis() < end) {
            (showOverLock.resumed as? ArActivity)?.let { return it }
            Thread.sleep(200)
        }
        error("AR screen did not open")
    }

    @Test
    fun s4_arPermissionDialog() {
        // fresh install: the camera has not been allowed yet
        assumeTrue(ctx.checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED)
        val a = startAr(Intent(ctx, ArActivity::class.java))
        Thread.sleep(3000)
        onMain {
            val d = a.permissionDialog!!
            assertTrue(d.isShowing)
            shot(d.window!!.decorView, "05_ar_permission_dialog")
            d.dismiss()
            a.finish()
        }
        Thread.sleep(2000)
    }

    @Test
    fun s5_arScreen_drawAndCapture() {
        InstrumentationRegistry.getInstrumentation().uiAutomation
            .grantRuntimePermission(ctx.packageName, Manifest.permission.CAMERA)
        val note = repo.create("سفر")
        val a = startAr(Intent(ctx, ArActivity::class.java).putExtra(ArActivity.EXTRA_NOTE_ID, note.id))
        // no ARCore on the emulator -> simple mode after the availability check; then the camera starts
        val camEnd = SystemClock.uptimeMillis() + 120_000
        while ((a.engineForTest as? SensorEngine)?.cameraLive != true && SystemClock.uptimeMillis() < camEnd) Thread.sleep(200)
        Thread.sleep(2000)
        onMain {
            assertEquals(View.VISIBLE, a.findViewById<View>(R.id.modeChip).visibility)
            val touch = a.findViewById<View>(R.id.touchLayer)
            drag(touch, wave(150f, 900f, 780f, 180f))
            drag(touch, wave(200f, 1300f, 680f, -120f))
        }
        Thread.sleep(2000)
        onMain { shot(a.window.decorView, "06_ar_screen") }
        onMain { a.findViewById<View>(R.id.shutter).performClick() }
        val end = SystemClock.uptimeMillis() + 90_000
        while (repo.images(note.id).isEmpty() && SystemClock.uptimeMillis() < end) Thread.sleep(200)
        val imgs = repo.images(note.id)
        assertEquals(1, imgs.size)
        repo.imageFile(note.id, imgs[0]).copyTo(File(shots, "07_ar_captured_photo.png"), true)
        Thread.sleep(2000)
        onMain { shot(a.window.decorView, "08_ar_after_capture") }
        onMain { a.finish() }
        Thread.sleep(2000)
    }
}
