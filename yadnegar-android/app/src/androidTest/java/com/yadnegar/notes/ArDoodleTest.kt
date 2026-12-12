package com.yadnegar.notes

import android.Manifest
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.os.SystemClock
import android.view.InputDevice
import android.view.MotionEvent
import android.view.View
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.yadnegar.notes.ar.ArActivity
import com.yadnegar.notes.ar.DoodleStyle
import com.yadnegar.notes.ar.SensorEngine
import com.yadnegar.notes.ar.SolidMesh
import com.yadnegar.notes.ar.Stroke3D
import com.yadnegar.notes.data.NoteRepository
import com.yadnegar.notes.data.Writer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Everything drawn in AR is 3D: checks the tube and filled-shape geometry, then draws on the AR
 * screen (simple mode on the emulator) and looks at the drawing from the front and from the side,
 * zooms, records a video and draws with the selfie camera.
 * Pictures go to Android/data/com.yadnegar.notes/files/shots3d.
 */
@RunWith(AndroidJUnit4::class)
class ArDoodleTest {
    private val ctx: Context = ApplicationProvider.getApplicationContext()
    private val repo = NoteRepository.get(ctx)
    // looked up when used: just after the emulator boots, shared storage may not be ready yet
    private val shots: File
        get() = File(ctx.getExternalFilesDir(null) ?: ctx.filesDir, "shots3d").apply { mkdirs() }

    @get:Rule
    val showOverLock = ShowOverLockRule()

    @Before
    fun clean() {
        Writer.awaitPending()
        repo.root.deleteRecursively()
        repo.root.mkdirs()
    }

    // ---------------- geometry ----------------

    @Test
    fun tube_isRoundClosedAndFacesOutward() {
        val r = 0.01f
        val s = Stroke3D(1, null, Color.RED, DoodleStyle.NORMAL, r)
        repeat(30) { i -> s.add(i * 0.01f, sin(i * 0.3f) * 0.03f, cos(i * 0.2f) * 0.02f) }
        val m = s.buildMesh()
        val sides = Stroke3D.SIDES
        val f = Stroke3D.FLOATS
        assertEquals(30 + 2 * Stroke3D.CAP, s.ringCount)
        assertEquals(s.ringCount * sides * f, m.size)

        fun v(ring: Int, k: Int) = (ring * sides + k) * f
        // all normals are unit length; every vertex is exactly one radius from its line point
        for (i in 0 until s.ringCount * sides) {
            val o = i * f
            val len = sqrt(m[o + 3] * m[o + 3] + m[o + 4] * m[o + 4] + m[o + 5] * m[o + 5])
            assertEquals(1f, len, 1e-4f)
        }
        // body rings are perpendicular to the line (a round tube, not a flat ribbon)
        for (ring in Stroke3D.CAP until Stroke3D.CAP + 30) {
            val p = ring - Stroke3D.CAP
            val a = maxOf(p - 1, 0)
            val b = minOf(p + 1, 29)
            val tx = s.x(b) - s.x(a)
            val ty = s.y(b) - s.y(a)
            val tz = s.z(b) - s.z(a)
            val tl = sqrt(tx * tx + ty * ty + tz * tz)
            var spreadX = 0f
            var spreadY = 0f
            var spreadZ = 0f
            for (k in 0 until sides) {
                val o = v(ring, k)
                val dot = (m[o + 3] * tx + m[o + 4] * ty + m[o + 5] * tz) / tl
                assertEquals(0f, dot, 1e-3f)
                spreadX += m[o + 3]
                spreadY += m[o + 4]
                spreadZ += m[o + 5]
            }
            // normals go all the way around
            assertEquals(0f, sqrt(spreadX * spreadX + spreadY * spreadY + spreadZ * spreadZ), 1e-3f)
        }
        // rounded ends: the very first and last rings point straight out of the line
        fun tangentDot(o: Int, from: Int, to: Int): Float {
            val tx = s.x(to) - s.x(from)
            val ty = s.y(to) - s.y(from)
            val tz = s.z(to) - s.z(from)
            val tl = sqrt(tx * tx + ty * ty + tz * tz)
            return (m[o + 3] * tx + m[o + 4] * ty + m[o + 5] * tz) / tl
        }
        for (k in 0 until sides) {
            assertEquals(-1f, tangentDot(v(0, k), 0, 1), 1e-3f)
            assertEquals(1f, tangentDot(v(s.ringCount - 1, k), 28, 29), 1e-3f)
        }

        // triangles face outwards (needed for back-face culling and lighting)
        for (ring in 0 until s.ringCount - 1) {
            for (k in 0 until sides) {
                val ia = v(ring, k)
                val ib = v(ring, (k + 1) % sides)
                val ic = v(ring + 1, k)
                val pa = pos(m, ia, r)
                val pb = pos(m, ib, r)
                val pc = pos(m, ic, r)
                val ux = pb[0] - pa[0]; val uy = pb[1] - pa[1]; val uz = pb[2] - pa[2]
                val wx = pc[0] - pa[0]; val wy = pc[1] - pa[1]; val wz = pc[2] - pa[2]
                val nx = uy * wz - uz * wy
                val ny = uz * wx - ux * wz
                val nz = ux * wy - uy * wx
                val area = sqrt(nx * nx + ny * ny + nz * nz)
                if (area < 1e-9f) continue // tip of a cap
                val dot = nx * m[ia + 3] + ny * m[ia + 4] + nz * m[ia + 5]
                assertTrue("triangle $ring/$k faces inwards", dot > 0f)
            }
        }
    }

    @Test
    fun closedLine_becomesPuffed3dSolid_openLineDoesNot() {
        // a circle of 10 cm, 1 m in front of a camera at the origin looking along -z
        val n = 80
        val pts = FloatArray(n * 3)
        for (i in 0 until n) {
            val a = i * 2 * Math.PI / (n - 1)
            pts[i * 3] = (0.1 * cos(a)).toFloat()
            pts[i * 3 + 1] = (0.1 * sin(a)).toFloat()
            pts[i * 3 + 2] = -1f
        }
        val eye = floatArrayOf(0f, 0f, 0f)
        val m = SolidMesh.build(pts, n, eye, 0.005f, Color.RED, DoodleStyle.NORMAL)
        assertNotNull("circle -> solid", m)
        val mesh = m!!
        val f = Stroke3D.FLOATS
        val count = mesh.verts.size / f
        // it faces the camera and is as thick as a real object (not a flat disc)
        assertEquals(1f, mesh.normal[2], 1e-3f)
        var lo = 1f
        var hi = -1f
        for (i in 0 until count) {
            val z = mesh.verts[i * f + 2] - mesh.center[2]
            lo = minOf(lo, z)
            hi = maxOf(hi, z)
            // unit normals
            val nx = mesh.verts[i * f + 3]
            val ny = mesh.verts[i * f + 4]
            val nz = mesh.verts[i * f + 5]
            assertEquals(1f, sqrt(nx * nx + ny * ny + nz * nz), 1e-3f)
        }
        assertTrue("thickness ${hi - lo}", hi - lo > 0.1f)
        assertTrue("front and back", hi > 0.04f && lo < -0.04f)
        // every triangle faces outwards, away from the middle of the shape
        var outward = 0
        val tris = mesh.idx.size / 3
        for (t in 0 until tris) {
            val ia = (mesh.idx[t * 3].toInt() and 0xFFFF) * f
            val ib = (mesh.idx[t * 3 + 1].toInt() and 0xFFFF) * f
            val ic = (mesh.idx[t * 3 + 2].toInt() and 0xFFFF) * f
            val v = mesh.verts
            val ux = v[ib] - v[ia]; val uy = v[ib + 1] - v[ia + 1]; val uz = v[ib + 2] - v[ia + 2]
            val wx = v[ic] - v[ia]; val wy = v[ic + 1] - v[ia + 1]; val wz = v[ic + 2] - v[ia + 2]
            val nx = uy * wz - uz * wy
            val ny = uz * wx - ux * wz
            val nz = ux * wy - uy * wx
            val cx = (v[ia] + v[ib] + v[ic]) / 3 - mesh.center[0]
            val cy = (v[ia + 1] + v[ib + 1] + v[ic + 1]) / 3 - mesh.center[1]
            val cz = (v[ia + 2] + v[ib + 2] + v[ic + 2]) / 3 - mesh.center[2]
            if (nx * cx + ny * cy + nz * cz > 0f) outward++
        }
        assertTrue("outward $outward of $tris", outward > tris * 0.97f)

        // an open wave stays a line
        val wave = FloatArray(n * 3)
        for (i in 0 until n) {
            wave[i * 3] = -0.2f + 0.4f * i / n
            wave[i * 3 + 1] = 0.05f * sin(i * 0.3f)
            wave[i * 3 + 2] = -1f
        }
        assertNull("open line", SolidMesh.build(wave, n, eye, 0.005f, Color.RED, DoodleStyle.NORMAL))
        // a line drawn out and back again has no inside
        val back = FloatArray(n * 3)
        for (i in 0 until n) {
            val t = if (i < n / 2) i / (n / 2f) else (n - 1 - i) / (n / 2f)
            back[i * 3] = 0.2f * t
            back[i * 3 + 1] = 0.002f * (i % 2)
            back[i * 3 + 2] = -1f
        }
        assertNull("out and back", SolidMesh.build(back, n, eye, 0.005f, Color.RED, DoodleStyle.NORMAL))
    }

    private fun pos(m: FloatArray, o: Int, r: Float) =
        floatArrayOf(m[o] + m[o + 3] * r, m[o + 1] + m[o + 4] * r, m[o + 2] + m[o + 5] * r)

    // ---------------- on screen ----------------

    private fun onMain(block: () -> Unit) = InstrumentationRegistry.getInstrumentation().runOnMainSync(block)

    private fun startAr(intent: Intent): ArActivity {
        ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        val end = SystemClock.uptimeMillis() + 60_000
        while (SystemClock.uptimeMillis() < end) {
            (showOverLock.resumed as? ArActivity)?.let { return it }
            Thread.sleep(200)
        }
        error("AR screen did not open")
    }

    /** Phone held upright looking at the horizon, turned [yaw] degrees left and tilted [pitch] up. */
    private fun pose(yaw: Float, pitch: Float = 0f): FloatArray {
        // phone -> world (east, north, up): x -> east, y (top) -> up, z (screen) -> south
        val base = floatArrayOf(1f, 0f, 0f, 0f, 0f, -1f, 0f, 1f, 0f)
        val p = Math.toRadians(pitch.toDouble())
        val tilt = floatArrayOf(
            1f, 0f, 0f,
            0f, cos(p).toFloat(), -sin(p).toFloat(),
            0f, sin(p).toFloat(), cos(p).toFloat(),
        )
        val y = Math.toRadians(yaw.toDouble())
        val turn = floatArrayOf(
            cos(y).toFloat(), -sin(y).toFloat(), 0f,
            sin(y).toFloat(), cos(y).toFloat(), 0f,
            0f, 0f, 1f,
        )
        return mul(turn, mul(base, tilt))
    }

    private fun mul(a: FloatArray, b: FloatArray) = FloatArray(9) { i ->
        val r = i / 3
        val c = i % 3
        a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]
    }

    private fun ev(down: Long, t: Long, action: Int, pts: List<Pair<Float, Float>>): MotionEvent {
        val props = Array(pts.size) {
            MotionEvent.PointerProperties().apply {
                id = it
                toolType = MotionEvent.TOOL_TYPE_FINGER
            }
        }
        val coords = Array(pts.size) {
            MotionEvent.PointerCoords().apply {
                x = pts[it].first
                y = pts[it].second
                pressure = 1f
                size = 1f
            }
        }
        return MotionEvent.obtain(down, t, action, pts.size, props, coords, 0, 0, 1f, 1f, 0, 0, InputDevice.SOURCE_TOUCHSCREEN, 0)
    }

    private fun drag(v: View, pts: List<Pair<Float, Float>>) = onMain {
        val t = SystemClock.uptimeMillis()
        v.dispatchTouchEvent(ev(t, t, MotionEvent.ACTION_DOWN, listOf(pts[0])))
        pts.drop(1).forEachIndexed { i, p -> v.dispatchTouchEvent(ev(t, t + 8L * i, MotionEvent.ACTION_MOVE, listOf(p))) }
        v.dispatchTouchEvent(ev(t, t + 999, MotionEvent.ACTION_UP, listOf(pts.last())))
    }

    /** Two fingers [gap] apart moving by (dx, dy) while their distance is multiplied by [zoom]. */
    private fun twoFingers(v: View, cx: Float, cy: Float, dx: Float, dy: Float, zoom: Float = 1f) = onMain {
        val gap = 220f
        val t = SystemClock.uptimeMillis()
        fun at(f: Float): List<Pair<Float, Float>> {
            val g = gap * (1f + (zoom - 1f) * f) / 2f
            val x = cx + dx * f
            val y = cy + dy * f
            return listOf(x - g to y, x + g to y)
        }
        v.dispatchTouchEvent(ev(t, t, MotionEvent.ACTION_DOWN, at(0f).take(1)))
        v.dispatchTouchEvent(ev(t, t + 5, MotionEvent.ACTION_POINTER_DOWN or (1 shl MotionEvent.ACTION_POINTER_INDEX_SHIFT), at(0f)))
        for (i in 1..20) v.dispatchTouchEvent(ev(t, t + 5 + 10L * i, MotionEvent.ACTION_MOVE, at(i / 20f)))
        v.dispatchTouchEvent(ev(t, t + 300, MotionEvent.ACTION_POINTER_UP or (1 shl MotionEvent.ACTION_POINTER_INDEX_SHIFT), at(1f)))
        v.dispatchTouchEvent(ev(t, t + 310, MotionEvent.ACTION_UP, at(1f).take(1)))
    }

    private fun wave(x0: Float, y0: Float, w: Float, amp: Float) =
        (0..60).map { i -> (x0 + w * i / 60f) to (y0 + amp * sin(i / 60f * 6.28f * 1.5f)) }

    private fun circle(cx: Float, cy: Float, r: Float) =
        (0..72).map { i -> (cx + r * cos(i / 72f * 6.283f)) to (cy + r * sin(i / 72f * 6.283f)) }

    private fun spiral(cx: Float, cy: Float, r: Float) =
        (0..90).map { i ->
            val a = i / 90f * 6.283f * 2.2f
            val rr = r * (0.15f + 0.85f * i / 90f)
            (cx + rr * cos(a)) to (cy + rr * sin(a))
        }

    private fun grab(e: com.yadnegar.notes.ar.DoodleEngine): Bitmap {
        val latch = CountDownLatch(1)
        var out: Bitmap? = null
        onMain {
            e.capture {
                out = it
                latch.countDown()
            }
        }
        assertTrue("capture (${(e as? SensorEngine)?.frames} frames)", latch.await(240, TimeUnit.SECONDS))
        return out!!
    }

    /** The screen's buttons and texts, drawn once on a transparent picture. */
    private fun uiLayer(a: ArActivity): Bitmap {
        val root = a.findViewById<View>(R.id.root)
        val out = Bitmap.createBitmap(root.width, root.height, Bitmap.Config.ARGB_8888)
        onMain {
            val c = Canvas(out)
            for (id in intArrayOf(R.id.topBar, R.id.sideTools, R.id.bottomPanel, R.id.offscreenArrow, R.id.btnRecenter)) {
                val v = a.findViewById<View>(id)
                if (v.visibility != View.VISIBLE) continue
                c.save()
                c.translate(v.left + v.translationX, v.top + v.translationY)
                c.rotate(v.rotation, v.width / 2f, v.height / 2f)
                v.draw(c)
                c.restore()
            }
        }
        return out
    }

    /** The GL picture with the screen's buttons on top, like the user sees it. */
    private fun withUi(gl: Bitmap, ui: Bitmap): Bitmap {
        val out = gl.copy(Bitmap.Config.ARGB_8888, true)
        Canvas(out).drawBitmap(ui, null, android.graphics.Rect(0, 0, out.width, out.height), null)
        return out
    }

    private fun save(b: Bitmap, name: String) {
        shots.mkdirs()
        File(shots, "$name.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    /** Share of the picture that differs clearly from the empty camera view. */
    private fun coverage(bg: Bitmap, b: Bitmap): Float {
        var n = 0
        var hit = 0
        val step = 4
        for (y in 0 until b.height step step) for (x in 0 until b.width step step) {
            val p = b.getPixel(x, y)
            val q = bg.getPixel(x, y)
            val d = abs(Color.red(p) - Color.red(q)) + abs(Color.green(p) - Color.green(q)) + abs(Color.blue(p) - Color.blue(q))
            if (d > 90) hit++
            n++
        }
        return hit.toFloat() / n
    }

    private fun isCyan(p: Int) = Color.blue(p) > 190 && Color.green(p) > 160 && Color.red(p) < 140

    /** Of the cyan pixels in [a], the share that is cyan in [b] too. */
    private fun sameCyan(a: Bitmap, b: Bitmap): Float {
        var n = 0
        var both = 0
        for (y in 0 until a.height step 4) for (x in 0 until a.width step 4) {
            if (!isCyan(a.getPixel(x, y))) continue
            n++
            if (isCyan(b.getPixel(x, y))) both++
        }
        return if (n == 0) 0f else both.toFloat() / n
    }

    /** Share of the rows between [y0] and [y1] in the magenta of a line (the camera picture has none). */
    private fun magentaShare(b: Bitmap, y0: Float, y1: Float): Float {
        var n = 0
        var hit = 0
        for (y in y0.toInt() until y1.toInt() step 4) for (x in 0 until b.width step 4) {
            val p = b.getPixel(x, y)
            if (Color.red(p) > 170 && Color.blue(p) > 170 && Color.green(p) < 110) hit++
            n++
        }
        return hit.toFloat() / n
    }

    /** Middle of the neon cyan line's pixels (x, y). */
    private fun cyanCentre(b: Bitmap): FloatArray {
        var sx = 0.0
        var sy = 0.0
        var n = 0
        for (y in 0 until b.height step 2) for (x in 0 until b.width step 2) {
            if (!isCyan(b.getPixel(x, y))) continue
            sx += x
            sy += y
            n++
        }
        return if (n == 0) floatArrayOf(-1f, -1f) else floatArrayOf((sx / n).toFloat(), (sy / n).toFloat())
    }

    /** Share of the picture in the neon cyan of a line (the camera picture has none of it). */
    private fun cyanShare(b: Bitmap): Float {
        var n = 0
        var hit = 0
        for (y in 0 until b.height step 4) for (x in 0 until b.width step 4) {
            val p = b.getPixel(x, y)
            if (isCyan(p)) hit++
            n++
        }
        return hit.toFloat() / n
    }

    private fun waitUntil(what: String, ms: Long = 60_000, ok: () -> Boolean) {
        val end = SystemClock.uptimeMillis() + ms
        while (!ok() && SystemClock.uptimeMillis() < end) Thread.sleep(100)
        assertTrue(what, ok())
    }

    /**
     * Opens the AR screen and waits for the camera picture: the drawing in the room (the usual
     * way; the rotation sensor, there is no ARCore on the emulator), or [fixed] in the frame.
     */
    private fun openAr(noteId: String, fixed: Boolean = false): Pair<ArActivity, SensorEngine> {
        val ui = InstrumentationRegistry.getInstrumentation().uiAutomation
        ui.grantRuntimePermission(ctx.packageName, Manifest.permission.CAMERA)
        ui.grantRuntimePermission(ctx.packageName, Manifest.permission.RECORD_AUDIO)
        val a = startAr(Intent(ctx, ArActivity::class.java).putExtra(ArActivity.EXTRA_NOTE_ID, noteId))
        waitUntil("engine in the room") { (a.engineForTest as? SensorEngine)?.fixedToScreen == false }
        if (fixed) onMain { a.setAnchored(false) }
        var e: SensorEngine? = null
        waitUntil("AR engine") {
            e = (a.engineForTest as? SensorEngine)?.takeIf { it.fixedToScreen == fixed }
            e != null
        }
        val engine = e!!
        engine.fixedRotation = pose(0f)
        waitUntil("camera picture", 120_000) { engine.cameraLive }
        Thread.sleep(2000)
        return a to engine
    }

    private fun waitLines(e: SensorEngine, n: Int) {
        val end = SystemClock.uptimeMillis() + 60_000
        while (e.lineCount < n && SystemClock.uptimeMillis() < end) Thread.sleep(100)
        assertEquals(n, e.lineCount)
        Thread.sleep(600)
    }

    @Test
    fun arDoodle_linesAreSolid3d_andStayVisibleFromTheSide() {
        InstrumentationRegistry.getInstrumentation().uiAutomation
            .grantRuntimePermission(ctx.packageName, Manifest.permission.CAMERA)
        val note = repo.create("AR سه‌بعدی")
        val a = startAr(Intent(ctx, ArActivity::class.java).putExtra(ArActivity.EXTRA_NOTE_ID, note.id))

        // the back camera starts with the drawing in the room (rotation sensor on the emulator)
        var e: SensorEngine? = null
        val end = SystemClock.uptimeMillis() + 60_000
        while (e == null && SystemClock.uptimeMillis() < end) {
            e = a.engineForTest as? SensorEngine
            Thread.sleep(200)
        }
        assertNotNull(e)
        val engine = e!!
        assertFalse(engine.fixedToScreen)
        assertEquals(DoodleStyle.NORMAL, engine.style)
        assertTrue(engine.fill)
        engine.fixedRotation = pose(0f)
        // the emulator's camera takes a while to start
        val camEnd = SystemClock.uptimeMillis() + 120_000
        while (!engine.cameraLive && SystemClock.uptimeMillis() < camEnd) Thread.sleep(200)
        assertTrue("camera picture", engine.cameraLive)
        Thread.sleep(3000)

        val touch = a.findViewById<View>(R.id.touchLayer)
        val w = touch.width.toFloat()
        val h = touch.height.toFloat()
        // keep work inside the app process light while the camera runs (the emulator has a
        // slow CPU): pictures are only shrunk here and analysed/saved after the camera closes
        val pics = LinkedHashMap<String, Bitmap>()
        fun snap(name: String) {
            pics[name] = grab(engine)
        }
        snap("empty")

        engine.style = DoodleStyle.NORMAL
        engine.color = 0xFFFF3D3D.toInt()
        drag(touch, circle(w * 0.36f, h * 0.36f, w * 0.18f))
        waitLines(engine, 1)
        // the closed circle becomes a filled 3D shape
        // (seconds on a phone; the emulator without hardware acceleration is far slower)
        waitUntil("circle filled", 240_000) { engine.solidCount == 1 }

        engine.style = DoodleStyle.NEON
        engine.color = 0xFF00E5FF.toInt()
        drag(touch, wave(w * 0.12f, h * 0.58f, w * 0.76f, h * 0.05f))
        waitLines(engine, 2)

        engine.style = DoodleStyle.RAINBOW
        drag(touch, spiral(w * 0.68f, h * 0.30f, w * 0.15f))
        waitLines(engine, 3)

        // a line drawn while the hand trembles: it goes where the finger goes
        engine.style = DoodleStyle.NORMAL
        engine.color = 0xFFFFD54A.toInt()
        val t = SystemClock.uptimeMillis()
        val cy = h * 0.74f
        onMain { touch.dispatchTouchEvent(ev(t, t, MotionEvent.ACTION_DOWN, listOf(w * 0.2f to cy))) }
        waitLines(engine, 4)
        for (i in 1..24) {
            engine.fixedRotation = pose(if (i % 2 == 0) 0.4f else -0.3f, if (i % 3 == 0) 0.3f else -0.2f)
            val x = w * (0.2f + 0.6f * i / 24f)
            onMain { touch.dispatchTouchEvent(ev(t, SystemClock.uptimeMillis(), MotionEvent.ACTION_MOVE, listOf(x to cy))) }
            Thread.sleep(250)
        }
        onMain { touch.dispatchTouchEvent(ev(t, SystemClock.uptimeMillis(), MotionEvent.ACTION_UP, listOf(w * 0.8f to cy))) }
        engine.fixedRotation = pose(0f)
        Thread.sleep(2500)
        snap("ar3d_1_front")

        // photo of camera + lines, taken early while the emulator still keeps up with the camera
        onMain { a.findViewById<View>(R.id.shutter).performClick() }
        val photoEnd = SystemClock.uptimeMillis() + 240_000
        while (repo.images(note.id).isEmpty() && SystemClock.uptimeMillis() < photoEnd) Thread.sleep(200)
        assertEquals(1, repo.images(note.id).size)
        repo.imageFile(note.id, repo.images(note.id)[0]).copyTo(File(shots, "ar3d_5_photo.png"), true)

        // two fingers: turn the drawing to look at it from the side
        twoFingers(touch, w * 0.5f, h * 0.5f, w * 0.42f, 0f)
        Thread.sleep(2500)
        snap("ar3d_2_side")

        twoFingers(touch, w * 0.5f, h * 0.5f, -w * 0.2f, h * 0.22f)
        Thread.sleep(2500)
        snap("ar3d_3_tilted")

        twoFingers(touch, w * 0.5f, h * 0.5f, 0f, 0f, zoom = 1.6f)
        Thread.sleep(2500)
        snap("ar3d_4_zoomed")
        assertEquals(4, engine.lineCount) // two-finger gestures draw nothing
        val ui = uiLayer(a)

        onMain { a.findViewById<View>(R.id.btnUndo).performClick() }
        val undoEnd = SystemClock.uptimeMillis() + 30_000
        while (engine.lineCount != 3 && SystemClock.uptimeMillis() < undoEnd) Thread.sleep(100)
        assertEquals(3, engine.lineCount)

        onMain { a.finish() }
        Thread.sleep(3000)

        // camera closed: now compare and save the pictures
        val empty = pics.getValue("empty")
        val frontCover = coverage(empty, pics.getValue("ar3d_1_front"))
        val sideCover = coverage(empty, pics.getValue("ar3d_2_side"))
        for ((name, b) in pics) if (name != "empty") save(withUi(b, ui), name)
        // the lines are thick enough to see, and still visible when seen from the side
        assertTrue("front coverage $frontCover", frontCover > 0.04f)
        assertTrue("side coverage $sideCover vs $frontCover", sideCover > frontCover * 0.25f)
    }

    @Test
    fun arZoom_upTo5x_scalesCameraAndDrawingTogether() {
        val note = repo.create("AR زوم")
        val (a, engine) = openAr(note.id)
        val touch = a.findViewById<View>(R.id.touchLayer)
        val w = touch.width.toFloat()
        val h = touch.height.toFloat()
        drag(touch, wave(w * 0.2f, h * 0.45f, w * 0.6f, h * 0.04f))
        waitLines(engine, 1)
        val row = a.findViewById<android.widget.LinearLayout>(R.id.zoomRow)
        assertEquals(4, row.childCount) // 1x 2x 3x 5x
        val f1 = engine.projScaleY
        onMain { row.getChildAt(3).performClick() }
        waitUntil("zoom 5x", 30_000) { engine.currentZoom == 5f }
        Thread.sleep(1500)
        val f5 = engine.projScaleY
        assertEquals(5f, f5 / f1, 0.05f)
        val zoomed = grab(engine)
        // drawing while zoomed: the line is as thick on screen as the pen shows
        drag(touch, wave(w * 0.25f, h * 0.35f, w * 0.5f, h * 0.03f))
        waitLines(engine, 2)
        onMain { row.getChildAt(0).performClick() }
        waitUntil("back to 1x", 30_000) { engine.currentZoom == 1f }
        Thread.sleep(1500)
        val back = grab(engine)
        onMain { a.finish() }
        Thread.sleep(2000)
        save(zoomed, "ar3d_6_zoom5x")
        save(back, "ar3d_7_zoom1x")
    }

    @Test
    fun arVideo_isRecordedIntoTheNote() {
        val note = repo.create("AR ویدیو")
        val (a, engine) = openAr(note.id)
        val touch = a.findViewById<View>(R.id.touchLayer)
        val w = touch.width.toFloat()
        val h = touch.height.toFloat()
        onMain { a.findViewById<View>(R.id.modeVideo).performClick() }
        onMain { a.findViewById<View>(R.id.shutter).performClick() }
        waitUntil("recording", 120_000) { a.findViewById<View>(R.id.recChip).visibility == View.VISIBLE }
        engine.color = 0xFF00E5FF.toInt()
        drag(touch, circle(w * 0.5f, h * 0.4f, w * 0.2f))
        waitLines(engine, 1)
        for (i in 1..12) {
            engine.fixedRotation = pose(-i * 1f, i * 0.4f)
            Thread.sleep(250)
        }
        Thread.sleep(2000)
        onMain { a.findViewById<View>(R.id.shutter).performClick() }
        waitUntil("video saved", 60_000) { repo.images(note.id).any { NoteRepository.isVideo(it) } }
        onMain { a.finish() }
        Thread.sleep(2000)
        val name = repo.images(note.id).first { NoteRepository.isVideo(it) }
        val file = repo.imageFile(note.id, name)
        file.copyTo(File(shots, "ar3d_8_video.mp4"), true)
        val r = android.media.MediaMetadataRetriever()
        try {
            r.setDataSource(file.path)
            val ms = r.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_DURATION)!!.toLong()
            val vw = r.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)!!.toInt()
            val vh = r.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)!!.toInt()
            assertTrue("duration $ms", ms > 1000)
            assertTrue("portrait like the screen: ${vw}x$vh", vh > vw)
            val frame = r.getFrameAtTime(ms * 1000 / 2)
            assertNotNull("a picture from the video", frame)
            save(frame!!, "ar3d_9_video_frame")
        } finally {
            r.release()
        }
        // no half-written file is left behind
        assertFalse(File(file.path + ".part").exists())
    }

    @Test
    fun arFrontCamera_drawsMirrored3dSelfie() {
        val note = repo.create("AR سلفی")
        val (a, back) = openAr(note.id)
        assertFalse(back.front)
        onMain { a.findViewById<View>(R.id.btnFlip).performClick() }
        var e: SensorEngine? = null
        waitUntil("selfie engine") {
            e = (a.engineForTest as? SensorEngine)?.takeIf { it.front }
            e != null
        }
        val engine = e!!
        engine.fixedRotation = pose(0f)
        waitUntil("selfie camera picture", 120_000) { engine.cameraLive }
        Thread.sleep(2500)
        assertFalse("the selfie drawing stays in the room too", engine.fixedToScreen)
        assertEquals(
            a.getString(R.string.ar_mode_selfie),
            a.findViewById<android.widget.TextView>(R.id.modeChip).text.toString(),
        )
        assertTrue("drawing mirrored like the picture", engine.isMirrored)
        val row = a.findViewById<android.widget.LinearLayout>(R.id.zoomRow)
        assertEquals(3, row.childCount) // 1x 1.5x 2x
        val touch = a.findViewById<View>(R.id.touchLayer)
        val w = touch.width.toFloat()
        val h = touch.height.toFloat()
        val empty = grab(engine)
        // a heart: a closed shape, so it becomes a 3D object
        val heart = (0..80).map { i ->
            val t = i / 80f * 6.2832f
            val x = 16 * sin(t) * sin(t) * sin(t)
            val y = 13 * cos(t) - 5 * cos(2 * t) - 2 * cos(3 * t) - cos(4 * t)
            (w * 0.5f + x * w * 0.014f) to (h * 0.34f - y * w * 0.014f)
        }
        engine.color = 0xFFFF3D3D.toInt()
        drag(touch, heart)
        waitLines(engine, 1)
        waitUntil("heart filled", 240_000) { engine.solidCount == 1 }
        engine.style = DoodleStyle.RAINBOW
        drag(touch, wave(w * 0.15f, h * 0.56f, w * 0.7f, h * 0.035f))
        waitLines(engine, 2)
        Thread.sleep(1500)
        val front = grab(engine)
        onMain { row.getChildAt(2).performClick() }
        waitUntil("zoom 2x", 30_000) { engine.currentZoom == 2f }
        twoFingers(touch, w * 0.5f, h * 0.45f, w * 0.35f, 0f)
        Thread.sleep(2000)
        val turned = grab(engine)
        val ui = uiLayer(a)
        onMain { a.finish() }
        Thread.sleep(2000)
        save(withUi(front, ui), "ar3d_10_selfie")
        save(withUi(turned, ui), "ar3d_11_selfie_zoom_turned")
        assertTrue("selfie drawing visible", coverage(empty, front) > 0.03f)
    }

    /** A hand that trembles a few tenths of a degree, frame [i]. */
    private fun tremor(i: Int) = pose(if (i % 2 == 0) 0.4f else -0.35f, if (i % 3 == 0) 0.3f else -0.25f)

    @Test
    fun arBackCamera_aShakingHand_keepsTheDrawingInPlace_turningAwayTakesItOut() {
        val note = repo.create("AR لرزش دست")
        val (a, engine) = openAr(note.id)
        assertFalse("the drawing stays in the room", engine.fixedToScreen)
        assertFalse(engine.front)
        val chip = a.findViewById<android.widget.TextView>(R.id.modeChip)
        // no ARCore on the emulator: the rotation sensor keeps the drawing in the room
        assertEquals(a.getString(R.string.ar_mode_simple), chip.text.toString())
        assertTrue("the mode can be changed", chip.isClickable)
        val touch = a.findViewById<View>(R.id.touchLayer)
        val w = touch.width.toFloat()
        val h = touch.height.toFloat()
        val empty = grab(engine)
        engine.style = DoodleStyle.NEON
        engine.color = 0xFF00E5FF.toInt()
        drag(touch, wave(w * 0.15f, h * 0.38f, w * 0.7f, h * 0.05f))
        waitLines(engine, 1)
        val drawn = grab(engine)

        // the hand trembles while the phone is held: the drawing stays where it is
        for (i in 0 until 16) {
            engine.fixedRotation = tremor(i)
            Thread.sleep(120)
        }
        engine.fixedRotation = tremor(1)
        Thread.sleep(1500)
        assertFalse("still in the picture", engine.isOffscreen)
        val shaken = grab(engine)
        val shakenUi = uiLayer(a)

        // the next line, drawn while the hand trembles, goes right where the finger goes
        engine.style = DoodleStyle.NORMAL
        engine.color = 0xFFFF00FF.toInt()
        val t = SystemClock.uptimeMillis()
        val cy = h * 0.55f
        onMain { touch.dispatchTouchEvent(ev(t, t, MotionEvent.ACTION_DOWN, listOf(w * 0.2f to cy))) }
        waitLines(engine, 2)
        for (i in 1..20) {
            engine.fixedRotation = tremor(i)
            val x = w * (0.2f + 0.6f * i / 20f)
            onMain { touch.dispatchTouchEvent(ev(t, SystemClock.uptimeMillis(), MotionEvent.ACTION_MOVE, listOf(x to cy))) }
            Thread.sleep(200)
        }
        onMain { touch.dispatchTouchEvent(ev(t, SystemClock.uptimeMillis(), MotionEvent.ACTION_UP, listOf(w * 0.8f to cy))) }
        engine.fixedRotation = tremor(1)
        Thread.sleep(2000)
        val more = grab(engine)

        // turned far away, the drawing leaves the picture like a real thing...
        engine.fixedRotation = pose(55f)
        waitUntil("out of the picture", 60_000) { engine.isOffscreen }
        Thread.sleep(800)
        val away = grab(engine)
        val awayUi = uiLayer(a)
        // ...and turned back, it is right where it was
        engine.fixedRotation = pose(0f)
        waitUntil("back in the picture", 60_000) { !engine.isOffscreen }
        Thread.sleep(2000)
        val back = grab(engine)
        val backUi = uiLayer(a)
        onMain { a.finish() }
        Thread.sleep(2000)
        save(withUi(shaken, shakenUi), "ar3d_14_hand_trembles")
        save(withUi(more, shakenUi), "ar3d_15_next_line_while_trembling")
        save(withUi(away, awayUi), "ar3d_16_turned_away")
        save(withUi(back, backUi), "ar3d_17_turned_back")

        val before = cyanShare(drawn)
        assertTrue("line drawn ($before)", before > 0.002f)
        val c0 = cyanCentre(drawn)
        val after = cyanShare(shaken)
        assertEquals("all of it still in the picture ($after vs $before)", before, after, before * 0.25f)
        val c1 = cyanCentre(shaken)
        val moved = hypot(c1[0] - c0[0], c1[1] - c0[1]) / drawn.width
        // a tremble of a few tenths of a degree moves the camera picture about 1 % of the width
        assertTrue("a tremble moves it only a tiny bit ($moved of the width)", moved < 0.03f)
        // the magenta line is where it was drawn: around 55 % down the screen, not elsewhere
        val there = magentaShare(more, more.height * 0.45f, more.height * 0.65f)
        assertTrue("next line drawn where the finger was ($there)", there > 0.004f)
        assertTrue("nothing of it elsewhere", magentaShare(more, 0f, more.height * 0.4f) < there * 0.1f)
        val gone = cyanShare(away)
        assertTrue("turned away, it is out of the picture ($gone of $before)", gone < before * 0.1f)
        val again = cyanShare(back)
        assertEquals("turned back, all of it is there again ($again vs $before)", before, again, before * 0.25f)
        val c2 = cyanCentre(back)
        val off = hypot(c2[0] - c0[0], c2[1] - c0[1]) / back.width
        assertTrue("turned back, right where it was ($off of the width)", off < 0.01f)
        assertTrue("camera picture behind it", coverage(empty, back) < 0.5f)
    }

    /**
     * A hand (given directly, as the hand finder would) at three distances from a line 1 m away:
     * in front it hides the part of the line behind it, far behind it hides nothing, and reaching
     * for the line it holds it: its palm goes just behind the line, its bent fingers in front.
     */
    @Test
    fun arHand_inFrontHidesTheLine_behindHidesNothing_reachingForItHoldsIt() {
        val note = repo.create("AR دست")
        val (a, engine) = openAr(note.id)
        assertTrue("on unless switched off", engine.handsOn)
        // only the hands given here: the hand finder (and its camera) stays out of this test
        engine.testHands = emptyList()
        val touch = a.findViewById<View>(R.id.touchLayer)
        val w = touch.width.toFloat()
        val h = touch.height.toFloat()
        engine.style = DoodleStyle.NEON
        engine.color = 0xFF00E5FF.toInt()
        drag(touch, wave(w * 0.12f, h * 0.45f, w * 0.76f, h * 0.02f))
        waitLines(engine, 1)
        Thread.sleep(1500)
        val alone = grab(engine)
        val before = cyanShare(alone)
        assertTrue("line drawn ($before)", before > 0.002f)

        // a hand in the middle of the screen, [lift] metres above the line (the shapes' y points down);
        // in the middle of the screen the wave is at its top: 43 % down the screen
        val lineY = (1f - 2f * 0.43f) / engine.projScaleY // camera-space height of the line, per metre
        fun hand(depth: Float, shape: FloatArray, lift: Float): List<FloatArray> {
            val j = FloatArray(shape.size)
            for (i in 0 until shape.size / 3) {
                val p = engine.roomPoint(shape[i * 3], lineY * depth + lift - shape[i * 3 + 1], -(depth + shape[i * 3 + 2]))
                j[i * 3] = p[0]; j[i * 3 + 1] = p[1]; j[i * 3 + 2] = p[2]
            }
            return listOf(j)
        }

        // the open hand with the line across its palm; the reaching hand with its bent fingers across it
        engine.testHands = hand(0.4f, HandShapes.open(), 0.04f)
        Thread.sleep(2500)
        val front = grab(engine)
        val frontPalm = engine.palmDepths.firstOrNull() ?: -1f
        engine.testHands = hand(2f, HandShapes.open(), 0.04f)
        Thread.sleep(2500)
        val behind = grab(engine)
        val behindPalm = engine.palmDepths.firstOrNull() ?: -1f
        // (low enough that the bent fingertips, the part in front of the line, are on it, not above it)
        engine.testHands = hand(0.88f, HandShapes.cupped(), -0.055f)
        Thread.sleep(4000)
        val held = grab(engine)
        val heldPalm = engine.palmDepths.firstOrNull() ?: -1f
        engine.showHands = true
        Thread.sleep(1500)
        val model = grab(engine)
        engine.showHands = false
        engine.testHands = null
        onMain { a.finish() }
        Thread.sleep(2000)
        save(front, "ar3d_19_hand_in_front")
        save(behind, "ar3d_20_hand_behind")
        save(held, "ar3d_21_hand_holds_the_line")
        save(model, "ar3d_22_hand_model")

        assertEquals("in front stays in front ($frontPalm m)", 0.4f, frontPalm, 0.03f)
        assertEquals("far behind stays behind ($behindPalm m)", 2f, behindPalm, 0.1f)
        assertEquals("reaching for the line: palm just behind it ($heldPalm m)", 1.02f, heldPalm, 0.04f)
        val inFront = cyanShare(front)
        val farBehind = cyanShare(behind)
        val holding = cyanShare(held)
        assertTrue("a hand in front hides the line behind it ($inFront of $before)", inFront < before * 0.85f)
        assertEquals("a hand far behind hides nothing ($farBehind vs $before)", before, farBehind, before * 0.06f)
        assertTrue("holding: the fingers in front hide a little ($holding of $before)", holding < before * 0.98f)
        assertTrue("holding: most of the line still in front of the palm ($holding vs $inFront)", holding > inFront)
    }

    /**
     * The emulator's camera plays testing/media/hand.mp4 (a real hand coming up into the middle of the
     * picture): the hand finder finds it and it hides the line behind it. Runs only in that test
     * set-up:  -e handCamera true
     */
    @Test
    fun arHand_aRealHandInTheCamera_isFound_andHidesTheLineBehindIt() {
        val args = InstrumentationRegistry.getArguments()
        org.junit.Assume.assumeTrue("needs the hand video as camera", args.getString("handCamera") == "true")
        for (front in listOf(false, true)) {
            val note = repo.create(if (front) "AR دست سلفی" else "AR دست")
            val (a, engine) = openAr(note.id)
            if (front) {
                onMain { a.findViewById<View>(R.id.btnFlip).performClick() }
            }
            var e: SensorEngine = engine
            if (front) {
                waitUntil("selfie engine") { (a.engineForTest as? SensorEngine)?.front == true }
                e = a.engineForTest as SensorEngine
                e.fixedRotation = pose(0f)
                waitUntil("camera picture", 120_000) { e.cameraLive }
                Thread.sleep(2000)
            }
            val touch = a.findViewById<View>(R.id.touchLayer)
            val w = touch.width.toFloat()
            val h = touch.height.toFloat()
            e.style = DoodleStyle.NEON
            e.color = 0xFF00E5FF.toInt()
            drag(touch, wave(w * 0.12f, h * 0.45f, w * 0.76f, h * 0.02f))
            waitLines(e, 1)
            // the hand finder starts with the first line and looks at the picture over and over
            // (a few dozen milliseconds a look on a phone, minutes on an emulator without acceleration)
            waitUntil("the hand is found", 900_000) { (e.handTracker?.found ?: 0) > 0 && e.handsInFrame > 0 }
            val on = grab(e)
            val palm = e.palmDepths.firstOrNull() ?: -1f
            e.showHands = true
            val shown = grab(e)
            e.showHands = false
            e.handsOn = false
            Thread.sleep(800)
            val off = grab(e)
            val t = e.handTracker!!
            onMain { a.finish() }
            Thread.sleep(2000)
            val tag = if (front) "selfie" else "back"
            save(on, "ar3d_23_real_hand_${tag}")
            save(shown, "ar3d_24_real_hand_model_${tag}")
            save(off, "ar3d_25_real_hand_off_${tag}")
            android.util.Log.i("YadnegarTest", "$tag: looked ${t.looked}, found ${t.found}, ${t.lastMs} ms a picture, palm $palm m")
            assertTrue("a hand at hand distance ($palm m)", palm in 0.1f..0.9f)
            assertTrue(
                "the hand hides part of the line (${cyanShare(on)} vs ${cyanShare(off)} without hands)",
                cyanShare(on) < cyanShare(off) * 0.9f,
            )
        }
    }

    /**
     * The virtual phone really turns in the emulator's virtual room (testing/drive.py moves it):
     * camera picture and motion sensors change together, as in a hand. A trembling hand and a small
     * turn move the drawing exactly as much as the room picture behind it; a big turn takes it out
     * of the picture, and turning back brings it back to the same place. Runs only with the driver:
     * -e drive true
     */
    @Test
    fun arRoom_thePhoneReallyTurns_theDrawingMovesWithTheRoomPicture() {
        val args = InstrumentationRegistry.getArguments()
        org.junit.Assume.assumeTrue("needs testing/drive.py", args.getString("drive") == "true")
        assertTrue("the driver answers", Drive.here())
        Drive.turn(0f, 0f, 0f)
        val note = repo.create("AR چرخش واقعی")
        val (a, engine) = openAr(note.id)
        engine.fixedRotation = null // the real rotation sensor from now on
        Thread.sleep(3000)
        val touch = a.findViewById<View>(R.id.touchLayer)
        val w = touch.width.toFloat()
        val h = touch.height.toFloat()
        val empty = grab(engine)
        engine.style = DoodleStyle.NEON
        engine.color = 0xFF00E5FF.toInt()
        drag(touch, wave(w * 0.2f, h * 0.42f, w * 0.6f, h * 0.04f))
        waitLines(engine, 1)
        Thread.sleep(1500)
        val drawn = grab(engine)
        val c0 = cyanCentre(drawn)

        // a trembling hand: a few tenths of a degree this way and that
        for (i in 0 until 6) Drive.turn(if (i % 2 == 0) 0.4f else -0.3f, if (i % 3 == 0) 0.3f else -0.4f, 0f, settleMs = 300)
        // then a small, real turn of the phone
        Drive.turn(0.8f, 2f, 0f, settleMs = 2500)
        val turned = grab(engine)
        val room = shiftBetween(empty, turned)
        val c1 = cyanCentre(turned)
        val line = floatArrayOf(c1[0] - c0[0], c1[1] - c0[1])

        Drive.turn(0f, 60f, 0f, settleMs = 1500)
        waitUntil("turned far away: out of the picture", 60_000) { engine.isOffscreen }
        val away = grab(engine)
        Drive.turn(0f, 0f, 0f, settleMs = 1500)
        waitUntil("turned back: in the picture again", 60_000) { !engine.isOffscreen }
        Thread.sleep(2000)
        val back = grab(engine)
        val roomBack = shiftBetween(empty, back)
        val c2 = cyanCentre(back)
        onMain { a.finish() }
        Thread.sleep(2000)
        save(drawn, "ar3d_26_real_turn_start")
        save(turned, "ar3d_27_real_turn_small")
        save(away, "ar3d_28_real_turn_away")
        save(back, "ar3d_29_real_turn_back")

        android.util.Log.i("YadnegarTest", "room moved ${room.toList()}, line moved ${line.toList()}, back ${roomBack.toList()}")
        assertTrue("the room picture moved (${room.toList()})", hypot(room[0], room[1]) > 15f)
        assertEquals("the line moved with the room, across (${line.toList()} vs ${room.toList()})", room[0], line[0], 10f)
        assertEquals("the line moved with the room, up and down (${line.toList()} vs ${room.toList()})", room[1], line[1], 10f)
        assertTrue("away: out of the picture", cyanShare(away) < cyanShare(drawn) * 0.1f)
        assertTrue("back: the room picture is where it was (${roomBack.toList()})", hypot(roomBack[0], roomBack[1]) < 8f)
        val off = hypot(c2[0] - c0[0], c2[1] - c0[1])
        assertTrue("back: the line is where it was ($off px)", off < w * 0.01f + hypot(roomBack[0], roomBack[1]))
    }

    /** How far the camera picture in [b] moved from [a] (pixels, x and y), the cyan line left out. */
    private fun shiftBetween(a: Bitmap, b: Bitmap): FloatArray {
        fun grey(bmp: Bitmap, k: Int): Pair<FloatArray, BooleanArray> {
            val s = Bitmap.createScaledBitmap(bmp, bmp.width / k, bmp.height / k, true)
            val g = FloatArray(s.width * s.height)
            val ok = BooleanArray(g.size)
            for (y in 0 until s.height) for (x in 0 until s.width) {
                val p = s.getPixel(x, y)
                g[y * s.width + x] = (Color.red(p) * 0.3f + Color.green(p) * 0.59f + Color.blue(p) * 0.11f)
                ok[y * s.width + x] = !isCyan(p) && Color.blue(p) < 230
            }
            return g to ok
        }
        fun best(k: Int, cx: Int, cy: Int, r: Int): IntArray {
            val (ga, oa) = grey(a, k)
            val (gb, ob) = grey(b, k)
            val w = a.width / k
            val h = a.height / k
            var bx = cx
            var by = cy
            var bestErr = Float.MAX_VALUE
            for (dy in cy - r..cy + r) for (dx in cx - r..cx + r) {
                var err = 0f
                var n = 0
                for (y in h / 6 until h * 5 / 6 step 2) {
                    val yb = y + dy
                    if (yb < 0 || yb >= h) continue
                    for (x in w / 6 until w * 5 / 6 step 2) {
                        val xb = x + dx
                        if (xb < 0 || xb >= w) continue
                        val i = y * w + x
                        val j = yb * w + xb
                        if (!oa[i] || !ob[j]) continue
                        err += abs(ga[i] - gb[j])
                        n++
                    }
                }
                if (n > 50 && err / n < bestErr) {
                    bestErr = err / n
                    bx = dx
                    by = dy
                }
            }
            return intArrayOf(bx, by)
        }
        val coarse = best(8, 0, 0, 14)
        val fine = best(2, coarse[0] * 4, coarse[1] * 4, 4)
        return floatArrayOf(fine[0] * 2f, fine[1] * 2f)
    }

    /** Asks testing/drive.py (on the computer) to turn the virtual phone, and waits until it did. */
    private object Drive {
        private var n = 0

        private fun prop(): String {
            val ui = InstrumentationRegistry.getInstrumentation().uiAutomation
            val pfd = ui.executeShellCommand("getprop debug.yadnegar.drive")
            return android.os.ParcelFileDescriptor.AutoCloseInputStream(pfd).bufferedReader().use { it.readText() }.trim()
        }

        fun here(): Boolean = prop().isNotEmpty()

        fun turn(x: Float, y: Float, z: Float, settleMs: Long = 1200) {
            n++
            android.util.Log.i("YadnegarDrive", "turn $n $x $y $z")
            val end = SystemClock.uptimeMillis() + 60_000
            while (prop() != n.toString() && SystemClock.uptimeMillis() < end) Thread.sleep(150)
            assertEquals("the driver turned the phone", n.toString(), prop())
            Thread.sleep(settleMs)
        }
    }

    @Test
    fun arFixedInTheFrame_choice_keepsTheDrawingOnTheScreen() {
        val note = repo.create("AR ثابت در کادر")
        val (a, engine) = openAr(note.id, fixed = true)
        assertTrue(engine.fixedToScreen)
        val chip = a.findViewById<android.widget.TextView>(R.id.modeChip)
        assertEquals(a.getString(R.string.ar_mode_fixed), chip.text.toString())
        val touch = a.findViewById<View>(R.id.touchLayer)
        val w = touch.width.toFloat()
        val h = touch.height.toFloat()
        engine.style = DoodleStyle.NEON
        engine.color = 0xFF00E5FF.toInt()
        drag(touch, wave(w * 0.15f, h * 0.38f, w * 0.7f, h * 0.05f))
        waitLines(engine, 1)
        val drawn = grab(engine)
        // the phone turns hard, again and again: nothing moves
        for (i in 0 until 10) {
            engine.fixedRotation = pose(if (i % 2 == 0) 40f else -35f, if (i % 3 == 0) -25f else 20f)
            Thread.sleep(150)
        }
        Thread.sleep(1500)
        assertFalse("still in the picture", engine.isOffscreen)
        val shaken = grab(engine)
        val ui = uiLayer(a)
        onMain { a.finish() }
        Thread.sleep(2000)
        save(withUi(shaken, ui), "ar3d_18_fixed_in_the_frame")
        assertTrue("the same pixels: the line did not move", sameCyan(drawn, shaken) > 0.85f)
    }

    @Test
    fun arShake_drawingOutOfThePicture_comesBackWithOneTap() {
        val note = repo.create("AR تکان دست")
        val (a, engine) = openAr(note.id)
        val touch = a.findViewById<View>(R.id.touchLayer)
        val arrow = a.findViewById<View>(R.id.offscreenArrow)
        val button = a.findViewById<View>(R.id.btnRecenter)
        val w = touch.width.toFloat()
        val h = touch.height.toFloat()
        val empty = grab(engine)
        engine.style = DoodleStyle.NEON
        engine.color = 0xFF00E5FF.toInt()
        drag(touch, wave(w * 0.15f, h * 0.38f, w * 0.7f, h * 0.05f))
        waitLines(engine, 1)
        engine.style = DoodleStyle.NORMAL
        engine.color = 0xFFFF3D3D.toInt()
        drag(touch, wave(w * 0.2f, h * 0.5f, w * 0.6f, h * 0.04f))
        waitLines(engine, 2)
        val drawn = grab(engine)
        assertFalse("drawing in the picture", engine.isOffscreen)
        assertEquals(View.GONE, arrow.visibility)
        assertEquals(View.GONE, button.visibility)

        // the hand shakes and the phone ends up turned far to the left
        engine.fixedRotation = pose(110f, -10f)
        waitUntil("drawing noticed out of the picture", 60_000) { engine.isOffscreen }
        waitUntil("arrow and button shown", 20_000) {
            arrow.visibility == View.VISIBLE && button.visibility == View.VISIBLE && button.alpha > 0.95f
        }
        // turned left: the drawing is off to the right
        assertTrue("arrow points right (${arrow.rotation})", cos(Math.toRadians(arrow.rotation.toDouble())) > 0.5)
        val lost = grab(engine)
        val lostUi = uiLayer(a)
        // pointing at the floor: the drawing is up
        engine.fixedRotation = pose(0f, -75f)
        waitUntil("arrow points up", 60_000) { sin(Math.toRadians(arrow.rotation.toDouble())) < -0.7 }
        assertTrue("still out of the picture", engine.isOffscreen)

        // one tap brings the whole drawing back in front of the camera
        onMain { button.performClick() }
        waitUntil("drawing back in the picture", 30_000) { !engine.isOffscreen }
        waitUntil("signs hidden", 20_000) { arrow.visibility == View.GONE && button.visibility == View.GONE }
        Thread.sleep(2500)
        assertFalse("drawing stays in the picture", engine.isOffscreen)
        val back = grab(engine)
        val backUi = uiLayer(a)
        onMain { a.finish() }
        Thread.sleep(2000)
        save(withUi(lost, lostUi), "ar3d_12_shaken_out_of_frame")
        save(withUi(back, backUi), "ar3d_13_back_in_frame")
        // the virtual room's TV on the emulator flickers: count the neon line's own colour instead
        val seen = cyanShare(drawn)
        assertTrue("lines drawn ($seen)", seen > 0.002f)
        val gone = cyanShare(lost)
        assertTrue("nothing of it in the picture after the shake ($gone of $seen)", gone < seen * 0.1f)
        val again = cyanShare(back)
        assertTrue("the drawing is back in the picture ($again of $seen)", again > seen * 0.4f)
        assertTrue("camera picture behind it", coverage(empty, back) < 0.5f)
    }
}
