package com.yadnegar.notes.ar

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.Color
import android.opengl.EGL14
import android.opengl.EGLExt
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
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.Executors
import javax.microedition.khronos.egl.EGL10
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.egl.EGLDisplay
import javax.microedition.khronos.opengles.GL10
import kotlin.math.abs
import kotlin.math.atan2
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
 * - A line that ends where it started (a circle, a heart…) becomes a filled 3D shape.
 *
 * Subclasses supply the camera picture and the camera pose for every frame. The same frame can
 * also be drawn into a video encoder (AR video recording).
 */
abstract class GlDoodleEngine(
    protected val activity: Activity,
    final override val front: Boolean = false,
) : DoodleEngine, GLSurfaceView.Renderer {

    protected val glView: GLSurfaceView = GLSurfaceView(activity).apply {
        preserveEGLContextOnPause = true
        setEGLContextClientVersion(2)
        setEGLConfigChooser(RecordableConfigChooser())
        setRenderer(this@GlDoodleEngine)
        renderMode = GLSurfaceView.RENDERMODE_CONTINUOUSLY
    }
    override val view: View get() = glView

    @Volatile override var color: Int = Color.WHITE
    @Volatile override var style: DoodleStyle = DoodleStyle.NORMAL
    @Volatile override var size: Float = 0.45f
    @Volatile override var fill: Boolean = true
    @Volatile override var zoom: Float = 1f
    override var onHint: ((Int) -> Unit)? = null
    override var onFirstStroke: (() -> Unit)? = null
    override var onOffscreen: ((Boolean, Float) -> Unit)? = null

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

    /** World "up" (+Y: the room is level, or the screen's up when fixed in the frame). */
    protected abstract val worldUp: FloatArray
    /** Drawing distance (metres) when nothing tells us better. */
    protected abstract val defaultDepth: Float

    /** GL context is (re)created. */
    protected abstract fun onGlCreated()
    protected abstract fun onGlSized(width: Int, height: Int)
    /** Updates the camera picture and fills [viewM] / [projM]. False while the pose is unknown. */
    protected abstract fun beginFrame(): Boolean
    /** Draws the camera picture (cropped by [digitalZoom]) over the whole viewport. */
    protected abstract fun drawBackground()
    /** Direction towards the main light, in world space (unit length). */
    protected abstract fun keyLight(out: FloatArray)
    /** Distance in front of the camera of a real surface under (x, y), if known. */
    protected open fun surfaceDepth(x: Float, y: Float): Float? = null
    /** What a new line starting at [world] goes with, other than the room: a face (ARCore only). */
    protected open fun newPin(world: FloatArray): Pin? = null
    /** Zoom the camera itself delivers right now (lens / sensor crop); the rest is done by cropping. */
    protected open fun cameraZoom(): Float = 1f
    /** The shown zoom changed (GL thread), so the camera can follow. */
    protected open fun onZoom(z: Float) {}

    // ---------- GL thread state ----------
    private val tubes = TubeRenderer()
    private val strokes = ArrayList<Stroke3D>()
    private val solids = ArrayList<Solid3D>()
    /** Filled shapes are built here, away from the drawing. */
    private val solidWorker = Executors.newSingleThreadExecutor()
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

    /** Zoom shown right now; glides towards [zoom]. */
    private var shownZoom = 1f
    /** Part of the zoom done by cropping the camera picture. */
    protected var digitalZoom = 1f
        private set
    /** The picture is a mirror image (front camera): left and right are swapped. */
    private var mirrored = false

    // the drawing out of the picture (GL thread)
    private var offscreen = false
    private var offscreenAngle = 0f
    private var hiddenSince = 0L
    private var lastOffscreenCheck = 0L
    private val center = FloatArray(3)

    // "bring the drawing back": a short glide of the whole drawing around the camera
    private val recenterFrom = FloatArray(16)
    private val recenterAxis = FloatArray(3)
    private val recenterPivot = FloatArray(3)
    private val recenterShift = FloatArray(3)
    private var recenterAngle = 0f
    private var recenterStart = 0L
    private val recenterStep = FloatArray(16)

    // video recording (GL thread)
    private var recDisplay: android.opengl.EGLDisplay? = null
    private var recSurface: android.opengl.EGLSurface? = null
    private var recW = 0
    private var recH = 0
    private var lastRecFrame = 0L

    // real hands: found in the camera picture, they hide what is behind them (GL thread)
    private val handShapes = HandOccluder()
    private var tracker: HandTracker? = null
    private var lastHandShot = 0L
    private var shownHands: List<FloatArray> = emptyList()
    private val heldHands = Array(HandTracker.MAX_HANDS) { FloatArray(HandTracker.JOINTS * 3) }
    private val handPull = FloatArray(HandTracker.MAX_HANDS) { 1f }
    private var lastHoldMs = 0L
    private val handEye = FloatArray(HandTracker.JOINTS * 3)
    private var depthsNear = FloatArray(256)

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

    /** Number of filled shapes (for tests). */
    @Volatile var solidCount = 0
        private set

    /** Vertical focal scale of the projection, zoom included (for tests). */
    @Volatile var projScaleY = 0f
        private set

    /** The drawing is shown mirrored (for tests). */
    @Volatile var isMirrored = false
        private set

    /** The whole drawing is out of the picture (for tests). */
    @Volatile var isOffscreen = false
        private set

    /** A real hand hides the parts of the drawing behind it (on unless the phone cannot find hands). */
    @Volatile var handsOn = true
    /** Tests: hands given directly (21 joints × x, y, z in the room each), instead of found ones. */
    @Volatile var testHands: List<FloatArray>? = null
    /** Paints the invisible hands see-through, to look at how well they fit the real ones. */
    @Volatile var showHands = false
    /** The hand finder, once lines exist (for tests). */
    val handTracker: HandTracker? get() = tracker
    /** Hands in the last frame (for tests). */
    @Volatile var handsInFrame = 0
        private set
    /** Distance of each hand's palm after [holdDrawing] (for tests). */
    @Volatile var palmDepths = FloatArray(0)
        private set
    /** camera -> room of the last frame, for [roomPoint] (tests). */
    @Volatile private var lastInvView = FloatArray(16).also { Matrix.setIdentityM(it, 0) }

    /** Tests: the room point at camera-space (x, y, z) (x right, y up, -z ahead), as the phone is now. */
    fun roomPoint(x: Float, y: Float, z: Float): FloatArray {
        val m = lastInvView
        return floatArrayOf(
            m[0] * x + m[4] * y + m[8] * z + m[12],
            m[1] * x + m[5] * y + m[9] * z + m[13],
            m[2] * x + m[6] * y + m[10] * z + m[14],
        )
    }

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
        val last = maxOf(strokes.maxOfOrNull { it.group } ?: 0, solids.maxOfOrNull { it.group } ?: 0)
        if (last > 0) removeGroup(last)
    }

    override fun clear() = glView.queueEvent {
        endStroke()
        val pins = HashSet<Pin>()
        strokes.forEach {
            tubes.release(it)
            it.pin?.let(pins::add)
        }
        solids.forEach {
            tubes.release(it)
            it.pin?.let(pins::add)
        }
        pins.forEach { it.release() }
        strokes.clear()
        solids.clear()
        recenterStart = 0L
        Matrix.setIdentityM(global, 0)
        globalScale = 1f
        countLines()
    }

    override fun capture(callback: (Bitmap?) -> Unit) {
        captureCallback = callback
    }

    // ================= GL thread =================

    override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
        GLES20.glClearColor(0f, 0f, 0f, 1f)
        tubes.create()
        handShapes.create()
        strokes.forEach {
            it.vbo = 0
            it.dirty = true
        }
        solids.forEach {
            it.vbo = 0
            it.ibo = 0
        }
        recSurface = null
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
        updateZoom()
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)
        val ok = try {
            beginFrame()
        } catch (_: Exception) {
            false
        }
        try {
            drawBackground()
        } catch (e: Exception) {
            Log.w(TAG, "background", e)
        }
        if (ok) {
            // zoom by cropping: the lines grow exactly like the camera picture
            val dz = digitalZoom
            if (dz != 1f) for (c in 0..3) {
                projM[c * 4] *= dz
                projM[c * 4 + 1] *= dz
            }
            projScaleY = projM[5]
            // a mirror image (selfie camera) turns every triangle the other way round
            val det = viewM[0] * (viewM[5] * viewM[10] - viewM[6] * viewM[9]) -
                viewM[4] * (viewM[1] * viewM[10] - viewM[2] * viewM[9]) +
                viewM[8] * (viewM[1] * viewM[6] - viewM[2] * viewM[5])
            mirrored = det * projM[0] * projM[5] < 0f
            isMirrored = mirrored
            Matrix.multiplyMM(vp, 0, projM, 0, viewM, 0)
            Matrix.invertM(invVp, 0, vp, 0)
            Matrix.invertM(invView, 0, viewM, 0)
            lastInvView = invView.copyOf()
            camPos[0] = invView[12]
            camPos[1] = invView[13]
            camPos[2] = invView[14]
            animateRecenter()
            handleEvents()
            // the finger rests but the phone moves: keep drawing, this is how lines get depth
            if (fingerDown) extend(fingerX, fingerY)
            keyLight(key)
            updateHands()
            drawScene()
            watchOffscreen()
        } else {
            // position unknown (e.g. tracking lost): finish the current line
            events.clear()
            endStroke()
        }

        captureCallback?.let { cb ->
            captureCallback = null
            val t0 = SystemClock.uptimeMillis()
            val bmp = readPixels()
            Log.i(TAG, "photo ${bmp?.width}x${bmp?.height} read in ${SystemClock.uptimeMillis() - t0} ms")
            main.post { cb(bmp) }
        }
        record(ok)
        val took = SystemClock.uptimeMillis() - started
        if (took > 1000) Log.w(TAG, "slow frame: $took ms, ${strokes.size} pieces")
    }

    /** Real hands first (invisible, they only hide what is behind them), then the lines. */
    private fun drawScene() {
        handShapes.drawDepth(vp)
        drawLines()
        if (showHands) handShapes.drawShown(vp)
    }

    private fun drawLines() {
        val minK = MIN_DIAMETER_DP / 2f * pxPerDp() / focalPx()
        tubes.draw(strokes, solids, global, globalScale, viewM, projM, camPos, key, worldUp, minK, mirrored)
    }

    /**
     * Gives the hand finder the camera picture (as often as it keeps up, at most every
     * [HAND_EVERY_MS]; on a slow phone with a short rest after each look, so the drawing never
     * waits for it) and builds the hands it found. Nothing to hold, nothing to look for.
     */
    private fun updateHands() {
        val given = testHands
        val anything = strokes.isNotEmpty() || solids.isNotEmpty()
        shownHands = when {
            !handsOn -> emptyList()
            given != null -> given
            !anything -> {
                tracker?.forget()
                emptyList()
            }
            else -> {
                val t = tracker ?: HandTracker(activity).also { tracker = it }
                val now = SystemClock.uptimeMillis()
                if (t.idle && now - lastHandShot >= maxOf(HAND_EVERY_MS, t.lastMs + t.lastMs / 4)) {
                    lastHandShot = now
                    val shot = try {
                        handShapes.capture(viewW, viewH) { drawBackground() }
                    } catch (e: Exception) {
                        Log.w(TAG, "hand picture", e)
                        null
                    }
                    if (shot != null) t.submit(shot, handShapes.shotW, handShapes.shotH, projM.copyOf(), invView.copyOf(), now)
                }
                t.hands
            }
        }
        handsInFrame = shownHands.size
        handShapes.build(holdDrawing(shownHands), camPos)
    }

    /**
     * One camera cannot tell exactly how far away a hand is (hands differ in size): a hand at
     * about the drawing's distance is taken to be right at it, its palm just behind the part of
     * the drawing in front of it. So a hand reaching for the drawing holds it — the drawing in the
     * palm, the fingers in front of it — instead of passing in front of it or behind it. A hand
     * clearly nearer still covers the drawing; one clearly farther stays behind it.
     */
    private fun holdDrawing(hands: List<FloatArray>): List<FloatArray> {
        if (hands.isEmpty()) {
            if (palmDepths.isNotEmpty()) palmDepths = FloatArray(0)
            return hands
        }
        val out = ArrayList<FloatArray>(hands.size)
        val palms = FloatArray(minOf(hands.size, heldHands.size))
        // the same glide however fast the phone draws
        val now = SystemClock.uptimeMillis()
        val dt = (now - lastHoldMs).coerceIn(0L, 1000L)
        lastHoldMs = now
        val glide = 1f - kotlin.math.exp(-dt / HOLD_GLIDE_MS)
        for ((k, joints) in hands.withIndex()) {
            if (k >= heldHands.size) break
            val eye = handEye
            var x0 = Float.MAX_VALUE
            var x1 = -Float.MAX_VALUE
            var y0 = Float.MAX_VALUE
            var y1 = -Float.MAX_VALUE
            for (i in 0 until HandTracker.JOINTS) {
                v4[0] = joints[i * 3]; v4[1] = joints[i * 3 + 1]; v4[2] = joints[i * 3 + 2]; v4[3] = 1f
                Matrix.multiplyMV(r4, 0, viewM, 0, v4, 0)
                eye[i * 3] = r4[0]; eye[i * 3 + 1] = r4[1]; eye[i * 3 + 2] = r4[2]
                val d = -r4[2]
                if (d < 0.01f) continue
                val nx = (projM[0] * r4[0] + projM[8] * r4[2]) / d
                val ny = (projM[5] * r4[1] + projM[9] * r4[2]) / d
                x0 = minOf(x0, nx); x1 = maxOf(x1, nx); y0 = minOf(y0, ny); y1 = maxOf(y1, ny)
            }
            var palm = 0f
            for (i in PALM_JOINTS) palm += -eye[i * 3 + 2]
            palm /= PALM_JOINTS.size
            val mx = (x1 - x0) * 0.15f
            val my = (y1 - y0) * 0.15f
            val drawing = if (x1 > x0 && palm > 0.01f) drawingDepthIn(x0 - mx, x1 + mx, y0 - my, y1 + my) else null
            var pull = 1f
            if (drawing != null) {
                val w = holdWeight(palm / drawing)
                pull = (palm + w * (drawing + HOLD_BEHIND - palm)) / palm
            }
            // no jumps from picture to picture
            pull = handPull[k] + (pull - handPull[k]) * glide
            handPull[k] = pull
            palms[k] = palm * pull
            val held = heldHands[k]
            for (i in 0 until HandTracker.JOINTS) {
                v4[0] = eye[i * 3] * pull; v4[1] = eye[i * 3 + 1] * pull; v4[2] = eye[i * 3 + 2] * pull; v4[3] = 1f
                Matrix.multiplyMV(r4, 0, invView, 0, v4, 0)
                held[i * 3] = r4[0]; held[i * 3 + 1] = r4[1]; held[i * 3 + 2] = r4[2]
            }
            out.add(held)
        }
        palmDepths = palms
        return out
    }

    /** 1 when the hand is about at the drawing's distance (ratio of the distances), fading to 0. */
    private fun holdWeight(ratio: Float): Float = when {
        ratio < HOLD_NEAR -> ((ratio - HOLD_NEAR_FADE) / (HOLD_NEAR - HOLD_NEAR_FADE)).coerceIn(0f, 1f)
        ratio > HOLD_FAR -> ((HOLD_FAR_FADE - ratio) / (HOLD_FAR_FADE - HOLD_FAR)).coerceIn(0f, 1f)
        else -> 1f
    }

    /** Typical distance (metres) of the drawing seen inside a box of the screen (device coordinates). */
    private fun drawingDepthIn(x0: Float, x1: Float, y0: Float, y1: Float): Float? {
        var n = 0
        fun check(m: FloatArray, px: Float, py: Float, pz: Float) {
            val cw = m[3] * px + m[7] * py + m[11] * pz + m[15]
            if (cw < 0.05f) return
            val nx = (m[0] * px + m[4] * py + m[8] * pz + m[12]) / cw
            val ny = (m[1] * px + m[5] * py + m[9] * pz + m[13]) / cw
            if (nx < x0 || nx > x1 || ny < y0 || ny > y1) return
            if (n == depthsNear.size) depthsNear = depthsNear.copyOf(n * 2)
            depthsNear[n++] = cw
        }
        for (s in strokes) {
            if (!modelOf(s.pin, tmpB)) continue
            Matrix.multiplyMM(tmpA, 0, vp, 0, tmpB, 0)
            for (i in 0 until s.count) check(tmpA, s.x(i), s.y(i), s.z(i))
        }
        for (s in solids) {
            if (!modelOf(s.pin, tmpB)) continue
            Matrix.multiplyMM(tmpA, 0, vp, 0, tmpB, 0)
            for (i in 0 until s.count step 3) check(tmpA, s.x(i), s.y(i), s.z(i))
        }
        if (n == 0) return null
        java.util.Arrays.sort(depthsNear, 0, n)
        return depthsNear[n / 2]
    }

    /** Glides the shown zoom to the wanted one, like a camera lens. */
    private fun updateZoom() {
        val target = zoom
        if (shownZoom != target) {
            shownZoom += (target - shownZoom) * 0.2f
            if (abs(target - shownZoom) < 0.004f) shownZoom = target
            onZoom(shownZoom)
        }
        digitalZoom = max(1f, shownZoom / max(cameraZoom(), 1f))
    }

    /** Zoom shown right now (for tests). */
    val currentZoom: Float get() = shownZoom

    // ---------- video ----------

    override fun startRecording(surface: Surface, width: Int, height: Int, done: (Boolean) -> Unit) {
        glView.queueEvent {
            val ok = try {
                openRecorderSurface(surface, width, height)
            } catch (e: Exception) {
                Log.w(TAG, "video surface", e)
                false
            }
            main.post { done(ok) }
        }
    }

    override fun stopRecording(done: () -> Unit) {
        glView.queueEvent {
            closeRecorderSurface()
            main.post(done)
        }
    }

    /** A window surface on the encoder's input, sharing this GL context. */
    private fun openRecorderSurface(surface: Surface, w: Int, h: Int): Boolean {
        closeRecorderSurface()
        val display = EGL14.eglGetCurrentDisplay()
        val context = EGL14.eglGetCurrentContext()
        if (display == EGL14.EGL_NO_DISPLAY || context == EGL14.EGL_NO_CONTEXT) return false
        val id = IntArray(1)
        EGL14.eglQueryContext(display, context, EGL14.EGL_CONFIG_ID, id, 0)
        val configs = arrayOfNulls<android.opengl.EGLConfig>(1)
        val num = IntArray(1)
        val attrs = intArrayOf(EGL14.EGL_CONFIG_ID, id[0], EGL14.EGL_NONE)
        if (!EGL14.eglChooseConfig(display, attrs, 0, configs, 0, 1, num, 0) || num[0] == 0) return false
        val es = EGL14.eglCreateWindowSurface(display, configs[0], surface, intArrayOf(EGL14.EGL_NONE), 0)
        if (es == null || es == EGL14.EGL_NO_SURFACE) return false
        recDisplay = display
        recSurface = es
        recW = w
        recH = h
        lastRecFrame = 0L
        return true
    }

    private fun closeRecorderSurface() {
        val es = recSurface ?: return
        recSurface = null
        try {
            EGL14.eglDestroySurface(recDisplay, es)
        } catch (_: Exception) {
        }
    }

    /** Draws this frame again into the video (about 30 times a second). */
    private fun record(ok: Boolean) {
        val es = recSurface ?: return
        val now = System.nanoTime()
        if (now - lastRecFrame < 30_000_000L) return
        lastRecFrame = now
        val display = recDisplay
        val context = EGL14.eglGetCurrentContext()
        val draw = EGL14.eglGetCurrentSurface(EGL14.EGL_DRAW)
        val read = EGL14.eglGetCurrentSurface(EGL14.EGL_READ)
        if (!EGL14.eglMakeCurrent(display, es, es, context)) {
            Log.w(TAG, "video surface lost: ${EGL14.eglGetError()}")
            closeRecorderSurface()
            return
        }
        try {
            GLES20.glViewport(0, 0, recW, recH)
            GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)
            drawBackground()
            if (ok) drawScene()
            EGLExt.eglPresentationTimeANDROID(display, es, now)
            EGL14.eglSwapBuffers(display, es)
        } catch (e: Exception) {
            Log.w(TAG, "video frame", e)
        } finally {
            EGL14.eglMakeCurrent(display, draw, read, context)
            GLES20.glViewport(0, 0, viewW, viewH)
        }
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
        val pin = try {
            newPin(world)
        } catch (_: Exception) {
            null
        }
        val s = Stroke3D(++groups, pin, color, style, radius / globalScale)
        strokes.add(s)
        active = s
        countLines()
        extend(x, y)
    }

    private fun endStroke() {
        val s = active
        fingerDown = false
        active = null
        if (s != null && fill) fillGroup(s.group)
        if (s != null && !firstStrokeDone) {
            firstStrokeDone = true
            main.post { onFirstStroke?.invoke() }
        }
    }

    private fun extend(x: Float, y: Float) {
        var s = active ?: return
        val world = pointAt(x, y, activeDepth)
        val local = toPin(s.pin, world)
        val step = s.radius * 0.45f
        if (!s.extendTo(local[0], local[1], local[2], max(step, MIN_STEP / globalScale), s.radius * 0.9f)) return
        if (s.isFull) {
            // long line: continue in a new piece that starts where this one ends
            val n = s.count - 1
            val next = Stroke3D(s.group, s.pin, s.color, s.style, s.radius, s.length)
            next.add(s.x(n), s.y(n), s.z(n))
            strokes.add(next)
            active = next
            s = next
        }
    }

    /**
     * A line that ends near its start becomes a filled 3D shape. The shape is built on a worker
     * thread; until it is ready the line shows as a tube.
     */
    private fun fillGroup(group: Int) {
        val pieces = strokes.filter { it.group == group }
        if (pieces.isEmpty()) return
        var n = 0
        for (p in pieces) n += p.count
        if (n < 8) return
        val pts = FloatArray(n * 3)
        var k = 0
        pieces.forEachIndexed { i, p ->
            // later pieces start with the last point of the one before
            for (j in (if (i == 0) 0 else 1) until p.count) {
                pts[k++] = p.x(j)
                pts[k++] = p.y(j)
                pts[k++] = p.z(j)
            }
        }
        val first = pieces[0]
        if (!modelOf(first.pin, tmpB)) return
        Matrix.invertM(tmpA, 0, tmpB, 0)
        val eye = transform(tmpA, camPos)
        val count = k / 3
        if (solidWorker.isShutdown) return
        solidWorker.execute {
            val t0 = SystemClock.uptimeMillis()
            val mesh = try {
                SolidMesh.build(pts, count, eye, first.radius, first.color, first.style)
            } catch (e: Throwable) {
                Log.w(TAG, "solid", e)
                null
            }
            Log.i(TAG, "solid from $count points: ${if (mesh == null) "open line" else "${mesh.idx.size / 3} triangles"}, ${SystemClock.uptimeMillis() - t0} ms")
            if (mesh == null) return@execute
            glView.queueEvent {
                // undone or cleared in the meantime
                if (strokes.none { it.group == group }) return@queueEvent
                strokes.removeAll { s ->
                    (s.group == group).also { if (it) tubes.release(s) }
                }
                if (active?.group == group) active = null
                solids.add(Solid3D(group, first.pin, first.style, mesh))
                countLines()
            }
        }
    }

    private fun removeGroup(group: Int) {
        var pin: Pin? = null
        val it = strokes.iterator()
        while (it.hasNext()) {
            val s = it.next()
            if (s.group != group) continue
            tubes.release(s)
            pin = pin ?: s.pin
            it.remove()
        }
        val si = solids.iterator()
        while (si.hasNext()) {
            val s = si.next()
            if (s.group != group) continue
            tubes.release(s)
            pin = pin ?: s.pin
            si.remove()
        }
        pin?.release()
        if (active?.group == group) active = null
        countLines()
    }

    private fun countLines() {
        val groups = HashSet<Int>()
        strokes.forEach { groups.add(it.group) }
        solids.forEach { groups.add(it.group) }
        lineCount = groups.size
        solidCount = solids.size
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

    /** World point -> coordinates of a line on [pin] (under the two-finger transform). */
    private fun toPin(pin: Pin?, world: FloatArray): FloatArray {
        modelOf(pin, tmpB)
        Matrix.invertM(tmpA, 0, tmpB, 0)
        return transform(tmpA, world)
    }

    /** Line coordinates -> world, for lines on [pin]; false while the pin is lost. */
    private fun modelOf(pin: Pin?, out: FloatArray): Boolean {
        if (pin != null) {
            if (!pin.matrix(tmpC)) return false
            Matrix.multiplyMM(out, 0, global, 0, tmpC, 0)
            return true
        }
        System.arraycopy(global, 0, out, 0, 16)
        return true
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
        fun check(m: FloatArray, px: Float, py: Float, pz: Float) {
            val cw = m[3] * px + m[7] * py + m[11] * pz + m[15]
            if (cw < 0.05f) return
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
        for (s in strokes) {
            if (!modelOf(s.pin, tmpB)) continue
            Matrix.multiplyMM(tmpA, 0, vp, 0, tmpB, 0)
            for (i in 0 until s.count) check(tmpA, s.x(i), s.y(i), s.z(i))
        }
        for (s in solids) {
            if (!modelOf(s.pin, tmpB)) continue
            Matrix.multiplyMM(tmpA, 0, vp, 0, tmpB, 0)
            for (i in 0 until s.count step 3) check(tmpA, s.x(i), s.y(i), s.z(i))
        }
        return depth
    }

    /** Turns the drawing around its centre (drag) and scales it (pinch). */
    private fun turnAndZoom(dxIn: Float, dy: Float, ratio: Float) {
        if (strokes.isEmpty() && solids.isEmpty()) return
        // in a mirror image, dragging right turns the drawing the way it looks
        val dx = if (mirrored) -dxIn else dxIn
        if (!drawingCenter(center)) return
        recenterStart = 0L
        val cx = center[0]
        val cy = center[1]
        val cz = center[2]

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

    /** Centre of the whole drawing in world space (lines weighted by length). False if none is placed. */
    private fun drawingCenter(out: FloatArray): Boolean {
        var cx = 0f
        var cy = 0f
        var cz = 0f
        var n = 0
        for (s in strokes) {
            if (s.count == 0 || !modelOf(s.pin, tmpB)) continue
            val c = transform(tmpB, floatArrayOf(s.sum[0] / s.count, s.sum[1] / s.count, s.sum[2] / s.count))
            cx += c[0] * s.count
            cy += c[1] * s.count
            cz += c[2] * s.count
            n += s.count
        }
        for (s in solids) {
            if (!modelOf(s.pin, tmpB)) continue
            val c = transform(tmpB, s.center)
            cx += c[0] * SOLID_WEIGHT
            cy += c[1] * SOLID_WEIGHT
            cz += c[2] * SOLID_WEIGHT
            n += SOLID_WEIGHT
        }
        if (n == 0) return false
        out[0] = cx / n
        out[1] = cy / n
        out[2] = cz / n
        return true
    }

    /** How far the drawing reaches from [c] (world space), from a sample of its points. */
    private fun drawingRadius(c: FloatArray): Float {
        var r2 = 0f
        fun reach(m: FloatArray, x: Float, y: Float, z: Float) {
            val dx = m[0] * x + m[4] * y + m[8] * z + m[12] - c[0]
            val dy = m[1] * x + m[5] * y + m[9] * z + m[13] - c[1]
            val dz = m[2] * x + m[6] * y + m[10] * z + m[14] - c[2]
            r2 = max(r2, dx * dx + dy * dy + dz * dz)
        }
        for (s in strokes) {
            if (s.count == 0 || !modelOf(s.pin, tmpB)) continue
            val step = max(1, s.count / 16)
            var i = 0
            while (i < s.count) {
                reach(tmpB, s.x(i), s.y(i), s.z(i))
                i += step
            }
            reach(tmpB, s.x(s.count - 1), s.y(s.count - 1), s.z(s.count - 1))
        }
        for (s in solids) {
            if (!modelOf(s.pin, tmpB)) continue
            val step = max(1, s.count / 24)
            var i = 0
            while (i < s.count) {
                reach(tmpB, s.x(i), s.y(i), s.z(i))
                i += step
            }
        }
        return sqrt(r2)
    }

    private fun onScreen(m: FloatArray, x: Float, y: Float, z: Float): Boolean {
        val cw = m[3] * x + m[7] * y + m[11] * z + m[15]
        if (cw < 0.02f) return false
        val cx = (m[0] * x + m[4] * y + m[8] * z + m[12]) / cw
        val cy = (m[1] * x + m[5] * y + m[9] * z + m[13]) / cw
        return abs(cx) <= 1f && abs(cy) <= 1f
    }

    /**
     * Is any of the drawing in the picture? Null when none of it has a known place (a face drawing
     * while no face is seen): then there is nothing to point at.
     */
    private fun drawingOnScreen(): Boolean? {
        var placed = false
        for (s in strokes) {
            if (s.count == 0 || !modelOf(s.pin, tmpB)) continue
            placed = true
            Matrix.multiplyMM(tmpA, 0, vp, 0, tmpB, 0)
            val step = max(1, s.count / 8)
            var i = 0
            while (i < s.count) {
                if (onScreen(tmpA, s.x(i), s.y(i), s.z(i))) return true
                i += step
            }
            val last = s.count - 1
            if (onScreen(tmpA, s.x(last), s.y(last), s.z(last))) return true
        }
        for (s in solids) {
            if (!modelOf(s.pin, tmpB)) continue
            placed = true
            Matrix.multiplyMM(tmpA, 0, vp, 0, tmpB, 0)
            if (onScreen(tmpA, s.center[0], s.center[1], s.center[2])) return true
            val step = max(1, s.count / 12)
            var i = 0
            while (i < s.count) {
                if (onScreen(tmpA, s.x(i), s.y(i), s.z(i))) return true
                i += step
            }
        }
        return if (placed) false else null
    }

    /** Tells the screen when the whole drawing has left the picture, and which way it went. */
    private fun watchOffscreen() {
        val now = SystemClock.uptimeMillis()
        if (now - lastOffscreenCheck < OFFSCREEN_CHECK_MS) return
        lastOffscreenCheck = now
        val visible = drawingOnScreen() ?: true
        if (visible) {
            hiddenSince = 0L
            setOffscreen(false, offscreenAngle)
            return
        }
        if (hiddenSince == 0L) hiddenSince = now
        if (!drawingCenter(center)) return
        // the centre in camera space, turned into a direction on the screen (x right, y down)
        val qx = viewM[0] * center[0] + viewM[4] * center[1] + viewM[8] * center[2] + viewM[12]
        val qy = viewM[1] * center[0] + viewM[5] * center[1] + viewM[9] * center[2] + viewM[13]
        var sx = projM[0] * qx * viewW
        var sy = -projM[5] * qy * viewH
        if (abs(sx) + abs(sy) < 1e-6f) {
            sx = 0f
            sy = 1f
        }
        val angle = Math.toDegrees(atan2(sy, sx).toDouble()).toFloat()
        // a quick glance away is not worth a sign
        if (now - hiddenSince >= OFFSCREEN_AFTER_MS) setOffscreen(true, angle)
    }

    private fun setOffscreen(on: Boolean, angle: Float) {
        if (on == offscreen) {
            if (!on) return
            var d = abs(angle - offscreenAngle) % 360f
            if (d > 180f) d = 360f - d
            if (d < 6f) return
        }
        offscreen = on
        offscreenAngle = angle
        isOffscreen = on
        main.post { onOffscreen?.invoke(on, angle) }
    }

    override fun recenter() = glView.queueEvent { startRecenter() }

    /** Turns the whole drawing around the camera until it is straight ahead again. */
    private fun startRecenter() {
        endStroke()
        if (!drawingCenter(center)) return
        var dx = center[0] - camPos[0]
        var dy = center[1] - camPos[1]
        var dz = center[2] - camPos[2]
        val dist = sqrt(dx * dx + dy * dy + dz * dz)
        if (dist < 1e-4f) return
        dx /= dist; dy /= dist; dz /= dist
        // camera looks along its -Z axis
        val fx = -invView[8]
        val fy = -invView[9]
        val fz = -invView[10]
        var ax = dy * fz - dz * fy
        var ay = dz * fx - dx * fz
        var az = dx * fy - dy * fx
        val sin = sqrt(ax * ax + ay * ay + az * az)
        val cos = dx * fx + dy * fy + dz * fz
        if (sin < 1e-5f) {
            // straight ahead already, or straight behind: then turn it around "up"
            ax = worldUp[0]; ay = worldUp[1]; az = worldUp[2]
        }
        recenterAxis[0] = ax; recenterAxis[1] = ay; recenterAxis[2] = az
        recenterAngle = Math.toDegrees(atan2(sin, cos).toDouble()).toFloat()
        // keep its distance, but where it can be seen well, and far enough to fit in the picture
        val near = if (front) 0.25f else 0.35f
        val far = if (front) 1.2f else 2.5f
        val halfView = kotlin.math.atan(1f / max(abs(projM[0]), abs(projM[5])))
        val fit = drawingRadius(center) * FIT_MARGIN / kotlin.math.sin(halfView)
        val target = max(dist.coerceIn(near, far), fit.coerceAtMost(if (front) FIT_MAX_FRONT else FIT_MAX))
        val shift = target - dist
        recenterShift[0] = fx * shift; recenterShift[1] = fy * shift; recenterShift[2] = fz * shift
        System.arraycopy(camPos, 0, recenterPivot, 0, 3)
        System.arraycopy(global, 0, recenterFrom, 0, 16)
        recenterStart = SystemClock.uptimeMillis()
        // it will be in view: no need to point at it any more
        hiddenSince = 0L
        setOffscreen(false, offscreenAngle)
    }

    private fun animateRecenter() {
        if (recenterStart == 0L) return
        val t = ((SystemClock.uptimeMillis() - recenterStart) / RECENTER_MS).coerceIn(0f, 1f)
        val e = 1f - (1f - t) * (1f - t) * (1f - t)
        val m = recenterStep
        Matrix.setIdentityM(m, 0)
        val p = recenterPivot
        val sh = recenterShift
        Matrix.translateM(m, 0, p[0] + sh[0] * e, p[1] + sh[1] * e, p[2] + sh[2] * e)
        if (recenterAngle > 1e-3f) Matrix.rotateM(m, 0, recenterAngle * e, recenterAxis[0], recenterAxis[1], recenterAxis[2])
        Matrix.translateM(m, 0, -p[0], -p[1], -p[2])
        Matrix.multiplyMM(global, 0, m, 0, recenterFrom, 0)
        if (t >= 1f) recenterStart = 0L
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

    override fun destroy() {
        solidWorker.shutdownNow()
        tracker?.close()
    }

    protected fun displayRotation(): Int {
        val r = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) activity.display?.rotation
        else @Suppress("DEPRECATION") activity.windowManager.defaultDisplay.rotation
        return r ?: Surface.ROTATION_0
    }

    protected companion object {
        const val TAG = "YadnegarAR"
        /** At most this often (ms) a camera picture goes to the hand finder. */
        const val HAND_EVERY_MS = 33L
        /** Wrist and knuckles: the palm. */
        private val PALM_JOINTS = intArrayOf(0, 5, 9, 13, 17)
        /** A held drawing sits this far (metres) in front of the middle of the palm. */
        const val HOLD_BEHIND = 0.02f
        /** How fast a hand glides onto the drawing (ms; about two thirds of the way in this time). */
        const val HOLD_GLIDE_MS = 80f
        /** Hand / drawing distance ratios taken as "at the drawing", and where that fades out. */
        const val HOLD_NEAR = 0.8f
        const val HOLD_NEAR_FADE = 0.62f
        const val HOLD_FAR = 1.25f
        const val HOLD_FAR_FADE = 1.5f
        const val OFFSCREEN_CHECK_MS = 150L
        const val OFFSCREEN_AFTER_MS = 400L
        const val RECENTER_MS = 450f
        /** Room around the drawing when it is brought back, and how far it may be pushed for that. */
        const val FIT_MARGIN = 1.35f
        const val FIT_MAX = 4f
        const val FIT_MAX_FRONT = 1.5f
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
        /** How much a filled shape counts, against line points, for the centre of the drawing. */
        const val SOLID_WEIGHT = 60

        fun normalize(v: FloatArray) {
            val l = sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
            if (l > 1e-6f) {
                v[0] /= l; v[1] /= l; v[2] /= l
            }
        }
    }
}

/**
 * Like GLSurfaceView's default (8-8-8-8 colour, 16-bit depth), but asks for a config that can
 * also draw into a video encoder (EGL_RECORDABLE_ANDROID) when the phone has one.
 */
private class RecordableConfigChooser : GLSurfaceView.EGLConfigChooser {
    override fun chooseConfig(egl: EGL10, display: EGLDisplay): EGLConfig {
        val base = intArrayOf(
            EGL10.EGL_RED_SIZE, 8, EGL10.EGL_GREEN_SIZE, 8, EGL10.EGL_BLUE_SIZE, 8, EGL10.EGL_ALPHA_SIZE, 8,
            EGL10.EGL_DEPTH_SIZE, 16, EGL10.EGL_RENDERABLE_TYPE, EGL_OPENGL_ES2_BIT,
        )
        for (recordable in booleanArrayOf(true, false)) {
            val attrs = base + (if (recordable) intArrayOf(EGL_RECORDABLE_ANDROID, 1) else IntArray(0)) + EGL10.EGL_NONE
            val num = IntArray(1)
            if (!egl.eglChooseConfig(display, attrs, null, 0, num) || num[0] == 0) continue
            val configs = arrayOfNulls<EGLConfig>(num[0])
            if (!egl.eglChooseConfig(display, attrs, configs, num[0], num)) continue
            val v = IntArray(1)
            fun attr(c: EGLConfig, a: Int) = if (egl.eglGetConfigAttrib(display, c, a, v)) v[0] else 0
            val exact = configs.filterNotNull().firstOrNull {
                attr(it, EGL10.EGL_RED_SIZE) == 8 && attr(it, EGL10.EGL_GREEN_SIZE) == 8 &&
                    attr(it, EGL10.EGL_BLUE_SIZE) == 8 && attr(it, EGL10.EGL_ALPHA_SIZE) == 8 &&
                    attr(it, EGL10.EGL_DEPTH_SIZE) >= 16
            }
            (exact ?: configs.firstOrNull())?.let { return it }
        }
        throw IllegalArgumentException("no EGL config")
    }

    private companion object {
        const val EGL_OPENGL_ES2_BIT = 4
        const val EGL_RECORDABLE_ANDROID = 0x3142
    }
}
