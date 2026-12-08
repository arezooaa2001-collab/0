package com.yadnegar.notes.ar

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.Color
import android.opengl.GLES20
import android.opengl.GLSurfaceView
import android.opengl.Matrix
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.view.MotionEvent
import android.view.Surface
import android.view.View
import com.google.ar.core.Anchor
import com.google.ar.core.TrackingState
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.ConcurrentLinkedQueue
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.sqrt

/**
 * Everything both AR modes share: a camera picture drawn with OpenGL, lines that are real
 * 3D tubes placed in the room, and the gestures.
 *
 * - One finger draws. Keep it on the screen and move the phone to draw in depth.
 * - A line starts at the depth of whatever is under the finger: an existing line, a real
 *   surface (full mode) or the last used distance.
 * - Two fingers turn the whole drawing (drag) and make it bigger or smaller (pinch).
 *
 * Subclasses supply the camera picture and the camera pose for every frame.
 */
abstract class GlDoodleEngine(protected val activity: Activity) : DoodleEngine, GLSurfaceView.Renderer {

    protected val glView: GLSurfaceView = GLSurfaceView(activity).apply {
        preserveEGLContextOnPause = true
        setEGLContextClientVersion(2)
        setEGLConfigChooser(8, 8, 8, 8, 16, 0)
        setRenderer(this@GlDoodleEngine)
        renderMode = GLSurfaceView.RENDERMODE_CONTINUOUSLY
    }
    override val view: View get() = glView

    @Volatile override var color: Int = Color.WHITE
    @Volatile override var style: DoodleStyle = DoodleStyle.NEON
    @Volatile override var size: Float = 0.35f
    override var onHint: ((Int) -> Unit)? = null
    override var onFirstStroke: (() -> Unit)? = null

    protected val main = Handler(Looper.getMainLooper())
    private val density = activity.resources.displayMetrics.density

    // ---------- filled in by the subclass every frame ----------
    /** world -> camera */
    protected val viewM = FloatArray(16)
    /** camera -> clip space */
    protected val projM = FloatArray(16)
    protected var viewW = 1
        private set
    protected var viewH = 1
        private set

    /** World "up" (ARCore: +Y, rotation sensor: +Z). */
    protected abstract val worldUp: FloatArray
    /** Drawing distance (metres) when nothing tells us better. */
    protected abstract val defaultDepth: Float

    /** GL context is (re)created. */
    protected abstract fun onGlCreated()
    protected abstract fun onGlSized(width: Int, height: Int)
    /** Updates and draws the camera picture and fills [viewM] / [projM]. False while the pose is unknown. */
    protected abstract fun beginFrame(): Boolean
    /** Direction towards the main light, in world space (unit length). */
    protected abstract fun keyLight(out: FloatArray)
    /** Distance in front of the camera of a real surface under (x, y), if known. */
    protected open fun surfaceDepth(x: Float, y: Float): Float? = null
    /** Anchor that keeps a line glued to the room (full mode only). */
    protected open fun newAnchor(x: Float, y: Float, z: Float): Anchor? = null

    // ---------- GL thread state ----------
    private val tubes = TubeRenderer()
    private val strokes = ArrayList<Stroke3D>()
    private var active: Stroke3D? = null
    private var groups = 0
    private var fingerDown = false
    private var fingerX = 0f
    private var fingerY = 0f
    private var activeDepth = 0f
    private var lastDepth = -1f
    private var firstStrokeDone = false

    /** Two-finger turn / zoom applied to the whole drawing. */
    private val global = FloatArray(16).also { Matrix.setIdentityM(it, 0) }
    private var globalScale = 1f

    private val vp = FloatArray(16)
    private val invVp = FloatArray(16)
    private val invView = FloatArray(16)
    private val camPos = FloatArray(3)
    private val key = FloatArray(3)
    private val tmpA = FloatArray(16)
    private val tmpB = FloatArray(16)
    private val tmpC = FloatArray(16)
    private val v4 = FloatArray(4)
    private val r4 = FloatArray(4)

    private val events = ConcurrentLinkedQueue<FloatArray>()
    /** Surface pixels per view pixel (the GL picture can be smaller than the view). */
    @Volatile private var touchScale = 1f
    @Volatile private var captureCallback: ((Bitmap?) -> Unit)? = null

    /** Frames drawn so far (for tests). */
    @Volatile var frames = 0L
        private set

    /** Number of lines (for tests). */
    @Volatile var lineCount = 0
        private set

    // ================= UI thread =================

    private var multi = false
    private var lastCx = 0f
    private var lastCy = 0f
    private var lastSpan = 0f

    override fun onTouch(e: MotionEvent) {
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                multi = false
                events.add(floatArrayOf(DOWN, e.x * touchScale, e.y * touchScale))
            }
            MotionEvent.ACTION_POINTER_DOWN -> {
                if (!multi) {
                    multi = true
                    events.add(floatArrayOf(MULTI, 0f, 0f))
                }
                measure(e, -1)
            }
            MotionEvent.ACTION_POINTER_UP -> measure(e, e.actionIndex)
            MotionEvent.ACTION_MOVE -> {
                if (multi) {
                    if (e.pointerCount < 2) return
                    val span0 = lastSpan
                    val cx0 = lastCx
                    val cy0 = lastCy
                    measure(e, -1)
                    val ratio = if (span0 > 20f && lastSpan > 20f) lastSpan / span0 else 1f
                    events.add(floatArrayOf(TWO, (lastCx - cx0) * touchScale, (lastCy - cy0) * touchScale, ratio))
                } else {
                    val k = touchScale
                    for (i in 0 until e.historySize) {
                        events.add(floatArrayOf(MOVE, e.getHistoricalX(i) * k, e.getHistoricalY(i) * k))
                    }
                    events.add(floatArrayOf(MOVE, e.x * k, e.y * k))
                }
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                events.add(floatArrayOf(UP, e.x * touchScale, e.y * touchScale))
                multi = false
            }
        }
    }

    /** Centre and spread of the fingers on the screen, leaving out pointer [skip]. */
    private fun measure(e: MotionEvent, skip: Int) {
        var sx = 0f
        var sy = 0f
        var n = 0
        for (i in 0 until e.pointerCount) {
            if (i == skip) continue
            sx += e.getX(i)
            sy += e.getY(i)
            n++
        }
        if (n == 0) return
        val cx = sx / n
        val cy = sy / n
        var spread = 0f
        for (i in 0 until e.pointerCount) {
            if (i == skip) continue
            spread += hypot(e.getX(i) - cx, e.getY(i) - cy)
        }
        lastCx = cx
        lastCy = cy
        lastSpan = if (n >= 2) spread / n * 2f else 0f
    }

    override fun undo() = glView.queueEvent {
        endStroke()
        val last = strokes.lastOrNull() ?: return@queueEvent
        removeGroup(last.group)
    }

    override fun clear() = glView.queueEvent {
        endStroke()
        strokes.forEach {
            tubes.release(it)
            it.releaseAnchor()
        }
        strokes.clear()
        Matrix.setIdentityM(global, 0)
        globalScale = 1f
        lineCount = 0
    }

    override fun capture(callback: (Bitmap?) -> Unit) {
        captureCallback = callback
    }

    // ================= GL thread =================

    override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
        GLES20.glClearColor(0f, 0f, 0f, 1f)
        tubes.create()
        strokes.forEach {
            it.vbo = 0
            it.dirty = true
        }
        onGlCreated()
    }

    override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
        GLES20.glViewport(0, 0, width, height)
        viewW = max(width, 1)
        viewH = max(height, 1)
        touchScale = if (glView.width > 0) viewW / glView.width.toFloat() else 1f
        onGlSized(width, height)
    }

    override fun onDrawFrame(gl: GL10?) {
        val started = SystemClock.uptimeMillis()
        frames++
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)
        val ok = try {
            beginFrame()
        } catch (_: Exception) {
            false
        }
        if (ok) {
            Matrix.multiplyMM(vp, 0, projM, 0, viewM, 0)
            Matrix.invertM(invVp, 0, vp, 0)
            Matrix.invertM(invView, 0, viewM, 0)
            camPos[0] = invView[12]
            camPos[1] = invView[13]
            camPos[2] = invView[14]
            handleEvents()
            // the finger rests but the phone moves: keep drawing, this is how lines get depth
            if (fingerDown) extend(fingerX, fingerY)
            keyLight(key)
            val minK = MIN_DIAMETER_DP / 2f * pxPerDp() / focalPx()
            tubes.draw(strokes, global, globalScale, viewM, projM, camPos, key, worldUp, minK)
        } else {
            // position unknown (e.g. tracking lost): finish the current line
            events.clear()
            endStroke()
        }

        captureCallback?.let { cb ->
            captureCallback = null
            val bmp = readPixels()
            main.post { cb(bmp) }
        }
        val took = SystemClock.uptimeMillis() - started
        if (took > 1000) Log.w(TAG, "slow frame: $took ms, ${strokes.size} pieces")
    }

    private fun handleEvents() {
        while (true) {
            val e = events.poll() ?: break
            when (e[0]) {
                DOWN -> startStroke(e[1], e[2])
                MOVE -> if (fingerDown) {
                    // light smoothing of the finger path
                    fingerX += (e[1] - fingerX) * 0.6f
                    fingerY += (e[2] - fingerY) * 0.6f
                    extend(fingerX, fingerY)
                }
                UP -> endStroke()
                MULTI -> {
                    // a second finger came down: this is a turn/zoom, not a line
                    val s = active
                    if (s != null && SystemClock.uptimeMillis() - s.startedAt < 350) removeGroup(s.group)
                    endStroke()
                }
                TWO -> turnAndZoom(e[1], e[2], e[3])
            }
        }
    }

    private fun focalPx() = projM[5] * viewH / 2f

    /** Surface pixels per dp. */
    private fun pxPerDp() = density * touchScale

    private fun startStroke(x: Float, y: Float) {
        val depth = pickDepth(x, y)
        lastDepth = depth
        activeDepth = depth
        fingerX = x
        fingerY = y
        fingerDown = true
        // the line is exactly as thick on screen as the pen size shows, wherever it is drawn
        val radiusPx = penDiameterDp(size) * pxPerDp() / 2f
        val radius = radiusPx * depth / focalPx()

        val world = pointAt(x, y, depth)
        val p = toDrawing(world)
        val anchor = try {
            newAnchor(p[0], p[1], p[2])
        } catch (_: Exception) {
            null
        }
        val s = Stroke3D(++groups, anchor, color, style, radius / globalScale)
        strokes.add(s)
        active = s
        countLines()
        extend(x, y)
    }

    private fun endStroke() {
        val s = active
        fingerDown = false
        active = null
        if (s != null && !firstStrokeDone) {
            firstStrokeDone = true
            main.post { onFirstStroke?.invoke() }
        }
    }

    private fun extend(x: Float, y: Float) {
        var s = active ?: return
        val world = pointAt(x, y, activeDepth)
        val local = toStroke(s, world)
        val step = s.radius * 0.45f
        if (!s.extendTo(local[0], local[1], local[2], max(step, MIN_STEP / globalScale), s.radius * 0.9f)) return
        if (s.isFull) {
            // long line: continue in a new piece that starts where this one ends
            val n = s.count - 1
            val next = Stroke3D(s.group, s.anchor, s.color, s.style, s.radius, s.length)
            next.add(s.x(n), s.y(n), s.z(n))
            strokes.add(next)
            active = next
            s = next
        }
    }

    private fun removeGroup(group: Int) {
        val it = strokes.iterator()
        var anchorReleased = false
        while (it.hasNext()) {
            val s = it.next()
            if (s.group != group) continue
            tubes.release(s)
            if (!anchorReleased) {
                s.releaseAnchor()
                anchorReleased = true
            }
            it.remove()
        }
        if (active?.group == group) active = null
        countLines()
    }

    private fun countLines() {
        lineCount = strokes.map { it.group }.distinct().size
    }

    // ---------- geometry ----------

    /** Point in the room behind screen pixel (x, y), [depth] metres in front of the camera. */
    private fun pointAt(x: Float, y: Float, depth: Float): FloatArray {
        val nx = 2f * x / viewW - 1f
        val ny = 1f - 2f * y / viewH
        val near = unproject(nx, ny, -1f)
        val far = unproject(nx, ny, 1f)
        var dx = far[0] - near[0]
        var dy = far[1] - near[1]
        var dz = far[2] - near[2]
        val len = sqrt(dx * dx + dy * dy + dz * dz)
        dx /= len; dy /= len; dz /= len
        // camera looks along its -Z axis
        val fx = -invView[8]
        val fy = -invView[9]
        val fz = -invView[10]
        val along = max(dx * fx + dy * fy + dz * fz, 0.2f)
        val t = depth / along
        return floatArrayOf(camPos[0] + dx * t, camPos[1] + dy * t, camPos[2] + dz * t)
    }

    private fun unproject(x: Float, y: Float, z: Float): FloatArray {
        v4[0] = x; v4[1] = y; v4[2] = z; v4[3] = 1f
        Matrix.multiplyMV(r4, 0, invVp, 0, v4, 0)
        val w = if (r4[3] != 0f) r4[3] else 1f
        return floatArrayOf(r4[0] / w, r4[1] / w, r4[2] / w)
    }

    /** World point -> drawing coordinates (before the two-finger transform). */
    private fun toDrawing(world: FloatArray): FloatArray {
        Matrix.invertM(tmpA, 0, global, 0)
        return transform(tmpA, world)
    }

    /** World point -> coordinates of stroke [s] (its anchor, under the two-finger transform). */
    private fun toStroke(s: Stroke3D, world: FloatArray): FloatArray {
        strokeModel(s, tmpB)
        Matrix.invertM(tmpA, 0, tmpB, 0)
        return transform(tmpA, world)
    }

    private fun strokeModel(s: Stroke3D, out: FloatArray) {
        val anchor = s.anchor
        if (anchor != null) {
            anchor.pose.toMatrix(tmpC, 0)
            Matrix.multiplyMM(out, 0, global, 0, tmpC, 0)
        } else {
            System.arraycopy(global, 0, out, 0, 16)
        }
    }

    private fun transform(m: FloatArray, p: FloatArray): FloatArray {
        v4[0] = p[0]; v4[1] = p[1]; v4[2] = p[2]; v4[3] = 1f
        Matrix.multiplyMV(r4, 0, m, 0, v4, 0)
        return floatArrayOf(r4[0], r4[1], r4[2])
    }

    /** Depth for a new line: continue an existing line, else stick to a real surface, else as before. */
    private fun pickDepth(x: Float, y: Float): Float {
        nearbyLineDepth(x, y)?.let { return it }
        surfaceDepth(x, y)?.let { if (it in MIN_DEPTH..MAX_DEPTH) return it }
        return if (lastDepth > 0f && strokes.isNotEmpty()) lastDepth else defaultDepth
    }

    /** Camera distance of the existing line closest to (x, y) on the screen, if one is close. */
    private fun nearbyLineDepth(x: Float, y: Float): Float? {
        val limit = NEAR_LINE_DP * pxPerDp()
        var best = limit * limit
        var depth: Float? = null
        for (s in strokes) {
            if (s.anchor != null && s.anchor.trackingState != TrackingState.TRACKING) continue
            strokeModel(s, tmpB)
            Matrix.multiplyMM(tmpA, 0, vp, 0, tmpB, 0)
            val m = tmpA
            for (i in 0 until s.count) {
                val px = s.x(i)
                val py = s.y(i)
                val pz = s.z(i)
                val cw = m[3] * px + m[7] * py + m[11] * pz + m[15]
                if (cw < 0.05f) continue
                val cx = m[0] * px + m[4] * py + m[8] * pz + m[12]
                val cy = m[1] * px + m[5] * py + m[9] * pz + m[13]
                val sx = (cx / cw * 0.5f + 0.5f) * viewW
                val sy = (0.5f - cy / cw * 0.5f) * viewH
                val d = (sx - x) * (sx - x) + (sy - y) * (sy - y)
                if (d < best) {
                    best = d
                    depth = cw
                }
            }
        }
        return depth
    }

    /** Turns the drawing around its centre (drag) and scales it (pinch). */
    private fun turnAndZoom(dx: Float, dy: Float, ratio: Float) {
        if (strokes.isEmpty()) return
        // centre of the whole drawing, in world space
        var cx = 0f
        var cy = 0f
        var cz = 0f
        var n = 0
        for (s in strokes) {
            if (s.count == 0) continue
            strokeModel(s, tmpB)
            val c = transform(tmpB, floatArrayOf(s.sum[0] / s.count, s.sum[1] / s.count, s.sum[2] / s.count))
            cx += c[0] * s.count
            cy += c[1] * s.count
            cz += c[2] * s.count
            n += s.count
        }
        if (n == 0) return
        cx /= n; cy /= n; cz /= n

        val newScale = (globalScale * ratio).coerceIn(MIN_SCALE, MAX_SCALE)
        val k = newScale / globalScale
        globalScale = newScale
        val yaw = (dx / viewW * 180f)
        val pitch = (dy / viewH * 180f)
        val up = worldUp
        // camera "right" in world space
        val rx = invView[0]
        val ry = invView[1]
        val rz = invView[2]

        val m = FloatArray(16)
        Matrix.setIdentityM(m, 0)
        Matrix.translateM(m, 0, cx, cy, cz)
        Matrix.rotateM(m, 0, yaw, up[0], up[1], up[2])
        Matrix.rotateM(m, 0, pitch, rx, ry, rz)
        Matrix.scaleM(m, 0, k, k, k)
        Matrix.translateM(m, 0, -cx, -cy, -cz)
        val g = FloatArray(16)
        Matrix.multiplyMM(g, 0, m, 0, global, 0)
        System.arraycopy(g, 0, global, 0, 16)
    }

    private fun readPixels(): Bitmap? = try {
        val w = viewW
        val h = viewH
        val buf = ByteBuffer.allocateDirect(w * h * 4).order(ByteOrder.nativeOrder())
        GLES20.glReadPixels(0, 0, w, h, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, buf)
        // GL rows start at the bottom: flip them in place
        val row = w * 4
        val a = ByteArray(row)
        val b = ByteArray(row)
        for (y in 0 until h / 2) {
            val top = y * row
            val bottom = (h - 1 - y) * row
            buf.position(top); buf.get(a)
            buf.position(bottom); buf.get(b)
            buf.position(top); buf.put(b)
            buf.position(bottom); buf.put(a)
        }
        buf.rewind()
        Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888).apply { copyPixelsFromBuffer(buf) }
    } catch (_: Throwable) {
        null
    }

    protected fun displayRotation(): Int {
        val r = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) activity.display?.rotation
        else @Suppress("DEPRECATION") activity.windowManager.defaultDisplay.rotation
        return r ?: Surface.ROTATION_0
    }

    protected companion object {
        const val TAG = "YadnegarAR"
        const val DOWN = 0f
        const val MOVE = 1f
        const val UP = 2f
        const val MULTI = 3f
        const val TWO = 4f

        const val MIN_STEP = 0.0015f
        const val MIN_DEPTH = 0.2f
        const val MAX_DEPTH = 3f
        const val NEAR_LINE_DP = 40f
        /** Lines never get thinner than this on screen, however far away you walk. */
        const val MIN_DIAMETER_DP = 4f
        const val MIN_SCALE = 0.2f
        const val MAX_SCALE = 6f

        fun normalize(v: FloatArray) {
            val l = sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
            if (l > 1e-6f) {
                v[0] /= l; v[1] /= l; v[2] /= l
            }
        }
    }
}
