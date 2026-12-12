package com.yadnegar.notes.ar

import android.content.Context
import android.graphics.Bitmap
import android.opengl.Matrix
import android.os.SystemClock
import android.util.Log
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.core.Delegate
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.handlandmarker.HandLandmarker
import java.nio.ByteBuffer
import java.util.concurrent.Executors

/**
 * Finds hands in the camera picture (Google MediaPipe, on the phone, offline) and places each one
 * in the room: 21 joints (wrist, and four per finger) in metres. The renderer puts an invisible
 * hand there, so a real hand hides the parts of the drawing behind it and can hold it.
 *
 * The camera picture comes from the GL thread exactly as it is shown on the screen (crop, zoom
 * and mirror included), so a point found in it is a point on the screen.
 */
class HandTracker(context: Context) {

    private val app = context.applicationContext
    private val worker = Executors.newSingleThreadExecutor { r ->
        Thread(r, "YadnegarHands").apply { priority = Thread.NORM_PRIORITY - 1 }
    }
    private var landmarker: HandLandmarker? = null
    private var bitmap: Bitmap? = null
    private var lastStamp = 0L
    private var lastFound = 0L
    private val depths = FloatArray(MAX_HANDS)
    private var depthsKnown = 0
    private var seen = false
    private val eye = FloatArray(JOINTS * 3)
    private val p = FloatArray(4)
    private val q = FloatArray(4)

    /** False once the hand finder could not start on this phone: the drawing simply stays in front. */
    @Volatile var available = true
        private set
    @Volatile private var busy = false
    @Volatile private var closed = false

    /** The hands found last, each [JOINTS] × (x, y, z) in the room (world space). */
    @Volatile var hands: List<FloatArray> = emptyList()
        private set
    /** Pictures looked at, and pictures with a hand in them (for tests). */
    @Volatile var looked = 0
        private set
    @Volatile var found = 0
        private set
    /** How long the last picture took (ms). */
    @Volatile var lastMs = 0L
        private set

    /** Ready for the next picture. */
    val idle: Boolean get() = available && !busy && !closed

    /**
     * GL thread: [rgba] holds a [w]×[h] picture of the screen's camera image, rows from the
     * bottom (as glReadPixels gives them). [proj] (camera -> clip) and [invView] (camera -> room)
     * are copies made for this picture. The buffer is not touched again until [idle].
     */
    fun submit(rgba: ByteBuffer, w: Int, h: Int, proj: FloatArray, invView: FloatArray, timeMs: Long) {
        if (!idle) return
        busy = true
        worker.execute {
            try {
                if (!closed) look(rgba, w, h, proj, invView, timeMs)
            } catch (t: Throwable) {
                Log.w(TAG, "hands", t)
                if (landmarker == null) available = false
            } finally {
                busy = false
            }
        }
    }

    /** Forget the hands (no lines to hold, or the screen closes). */
    fun forget() {
        hands = emptyList()
    }

    fun close() {
        closed = true
        hands = emptyList()
        worker.execute {
            try {
                landmarker?.close()
            } catch (_: Throwable) {
            }
            landmarker = null
        }
        worker.shutdown()
    }

    // ---------- worker thread ----------

    private fun start(): HandLandmarker? {
        landmarker?.let { return it }
        if (!available) return null
        return try {
            val t0 = SystemClock.uptimeMillis()
            val base = BaseOptions.builder()
                .setModelAssetPath(MODEL)
                .setDelegate(Delegate.CPU)
                .build()
            val options = HandLandmarker.HandLandmarkerOptions.builder()
                .setBaseOptions(base)
                .setRunningMode(RunningMode.VIDEO)
                .setNumHands(MAX_HANDS)
                .setMinHandDetectionConfidence(0.5f)
                .setMinHandPresenceConfidence(0.5f)
                .setMinTrackingConfidence(0.5f)
                .build()
            HandLandmarker.createFromOptions(app, options).also {
                landmarker = it
                Log.i(TAG, "hand finder ready in ${SystemClock.uptimeMillis() - t0} ms")
            }
        } catch (t: Throwable) {
            Log.w(TAG, "no hand finder on this phone", t)
            available = false
            null
        }
    }

    private fun look(rgba: ByteBuffer, w: Int, h: Int, proj: FloatArray, invView: FloatArray, timeMs: Long) {
        val finder = start() ?: return
        val t0 = SystemClock.uptimeMillis()
        // rows top-down, like every picture
        val row = w * 4
        val a = ByteArray(row)
        val b = ByteArray(row)
        for (y in 0 until h / 2) {
            val top = y * row
            val bottom = (h - 1 - y) * row
            rgba.position(top); rgba.get(a)
            rgba.position(bottom); rgba.get(b)
            rgba.position(top); rgba.put(b)
            rgba.position(bottom); rgba.put(a)
        }
        rgba.rewind()
        var bmp = bitmap
        if (bmp == null || bmp.width != w || bmp.height != h) {
            bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            bitmap = bmp
        }
        bmp!!.copyPixelsFromBuffer(rgba)
        rgba.rewind()

        val stamp = maxOf(timeMs, lastStamp + 1)
        lastStamp = stamp
        val result = finder.detectForVideo(BitmapImageBuilder(bmp).build(), stamp)
        looked++

        val marks = result.landmarks()
        val world = result.worldLandmarks()
        val out = ArrayList<FloatArray>(marks.size)
        val screen = FloatArray(JOINTS * 2)
        val shape = FloatArray(JOINTS * 3)
        for (k in marks.indices) {
            if (k >= world.size || k >= MAX_HANDS) break
            val m = marks[k]
            val wl = world[k]
            if (m.size < JOINTS || wl.size < JOINTS) continue
            for (i in 0 until JOINTS) {
                screen[i * 2] = m[i].x() * 2f - 1f
                screen[i * 2 + 1] = 1f - m[i].y() * 2f
                shape[i * 3] = wl[i].x()
                shape[i * 3 + 1] = wl[i].y()
                shape[i * 3 + 2] = wl[i].z()
            }
            val depth = HandMath.place(screen, shape, proj, eye) ?: continue
            // the distance jitters a little from picture to picture: smooth it (not the joints,
            // which must stay on the real fingers)
            val smooth = if (k < depthsKnown && marks.size == depthsKnown) {
                depths[k] + (depth - depths[k]) * 0.5f
            } else depth
            depths[k] = smooth
            HandMath.scaleDepth(eye, smooth / depth)
            val room = FloatArray(JOINTS * 3)
            for (i in 0 until JOINTS) {
                p[0] = eye[i * 3]; p[1] = eye[i * 3 + 1]; p[2] = eye[i * 3 + 2]; p[3] = 1f
                Matrix.multiplyMV(q, 0, invView, 0, p, 0)
                room[i * 3] = q[0]; room[i * 3 + 1] = q[1]; room[i * 3 + 2] = q[2]
            }
            out.add(room)
        }
        depthsKnown = out.size
        val now = SystemClock.uptimeMillis()
        if (out.isNotEmpty()) {
            found++
            lastFound = now
            hands = out
        } else if (now - lastFound > HOLD_MS) {
            // a single blurred picture does not make the hand vanish
            hands = emptyList()
        }
        lastMs = now - t0
        // only when a hand comes or goes: what the finder sees, for testing on a phone
        if (out.isNotEmpty() != seen) {
            seen = out.isNotEmpty()
            if (seen) {
                Log.i(TAG, "hands found: ${out.size}, ${depths.take(out.size).joinToString { "%.2f m".format(java.util.Locale.ROOT, it) }}, $lastMs ms a picture")
            } else {
                Log.i(TAG, "hands gone")
            }
        }
    }

    companion object {
        private const val TAG = "YadnegarHands"
        const val MODEL = "hand_landmarker.task"
        const val JOINTS = 21
        const val MAX_HANDS = 2
        private const val HOLD_MS = 250L
    }
}

/**
 * Puts a hand seen on the screen into 3D. MediaPipe gives each joint on the screen and the shape of
 * the hand (around its middle, axes like the picture: x right, y down, z away). Its size in metres
 * varies a lot from picture to picture, so the shape is first scaled to an average adult hand
 * (all 20 bones together [ADULT_BONES] long). The distance is then the one at which that shape
 * covers the screen points best (least squares); every joint sits exactly on its screen point at
 * its own depth.
 */
object HandMath {

    /**
     * [screen]: 21 × (x, y) in normalized device coordinates; [shape]: 21 × (x, y, z) metres;
     * [proj]: camera -> clip. Fills [eye] with 21 × (x, y, z) in camera space (GL: -z ahead) and
     * returns the distance of the hand's middle, or null if no sensible place was found.
     */
    fun place(screen: FloatArray, shape: FloatArray, proj: FloatArray, eye: FloatArray): Float? {
        val n = screen.size / 2
        if (n < 3 || proj[0] == 0f || proj[5] == 0f) return null
        val k = adultScale(shape) ?: return null
        // with a = (X + P8) / P0 and b = (Y + P9) / P5 a camera-space point is (a·d, b·d, -d).
        // Unknowns: the hand's middle (tx, ty) and its distance D; joint i lies at depth D + z_i:
        //   tx - a_i·D = a_i·z_i - x_i        ty - b_i·D = b_i·z_i + y_i
        var sa = 0.0
        var sb = 0.0
        var saa = 0.0
        var rx = 0.0
        var ry = 0.0
        var rd = 0.0
        for (i in 0 until n) {
            val a = (screen[i * 2] + proj[8]) / proj[0].toDouble()
            val b = (screen[i * 2 + 1] + proj[9]) / proj[5].toDouble()
            val x = shape[i * 3] * k
            val y = shape[i * 3 + 1] * k
            val z = shape[i * 3 + 2] * k
            val ex = a * z - x
            val ey = b * z + y
            sa += a
            sb += b
            saa += a * a + b * b
            rx += ex
            ry += ey
            rd += -a * ex - b * ey
        }
        // normal equations [[n,0,-sa],[0,n,-sb],[-sa,-sb,saa]] · (tx, ty, D) = (rx, ry, rd);
        // only D is needed: the screen points already give every joint's x and y
        val d = solveDepth(n.toDouble(), sa, sb, saa, rx, ry, rd) ?: return null
        if (d !in MIN_DEPTH.toDouble()..MAX_DEPTH.toDouble()) return null
        for (i in 0 until n) {
            val a = (screen[i * 2] + proj[8]) / proj[0]
            val b = (screen[i * 2 + 1] + proj[9]) / proj[5]
            val di = (d + shape[i * 3 + 2] * k).toFloat().coerceAtLeast(MIN_DEPTH * 0.5f)
            eye[i * 3] = a * di
            eye[i * 3 + 1] = b * di
            eye[i * 3 + 2] = -di
        }
        return d.toFloat()
    }

    /** How much bigger [shape] must be to have an average adult hand's bones; null if it has none. */
    fun adultScale(shape: FloatArray): Double? {
        var sum = 0.0
        for (k in BONES.indices step 2) {
            val i = BONES[k] * 3
            val j = BONES[k + 1] * 3
            val dx = (shape[i] - shape[j]).toDouble()
            val dy = (shape[i + 1] - shape[j + 1]).toDouble()
            val dz = (shape[i + 2] - shape[j + 2]).toDouble()
            sum += kotlin.math.sqrt(dx * dx + dy * dy + dz * dz)
        }
        return if (sum > 1e-3) ADULT_BONES / sum else null
    }

    /** D from the 3×3 normal equations (tx and ty eliminated). */
    private fun solveDepth(n: Double, sa: Double, sb: Double, saa: Double, rx: Double, ry: Double, rd: Double): Double? {
        // tx = (rx + sa·D) / n,  ty = (ry + sb·D) / n  ->  (saa - (sa² + sb²)/n)·D = rd + (sa·rx + sb·ry)/n
        val k = saa - (sa * sa + sb * sb) / n
        if (k < 1e-12) return null
        return (rd + (sa * rx + sb * ry) / n) / k
    }

    /** Moves every joint along its line of sight: depth × [f] (the screen points stay). */
    fun scaleDepth(eye: FloatArray, f: Float) {
        if (f == 1f || !f.isFinite()) return
        for (i in eye.indices) eye[i] *= f
    }

    const val MIN_DEPTH = 0.08f
    const val MAX_DEPTH = 2.5f

    /** Every bone of the hand: wrist to each finger's base, and along each finger. */
    val BONES = intArrayOf(
        0, 1, 1, 2, 2, 3, 3, 4,
        0, 5, 5, 6, 6, 7, 7, 8,
        0, 9, 9, 10, 10, 11, 11, 12,
        0, 13, 13, 14, 14, 15, 15, 16,
        0, 17, 17, 18, 18, 19, 19, 20,
    )
    /** Those bones of an average adult hand together, in metres (wrist to middle fingertip: 18 cm). */
    const val ADULT_BONES = 0.814
}
