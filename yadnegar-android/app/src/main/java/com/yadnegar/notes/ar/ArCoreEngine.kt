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
import android.view.MotionEvent
import android.view.Surface
import android.view.View
import com.google.ar.core.Camera
import com.google.ar.core.Pose
import com.google.ar.core.Session
import com.google.ar.core.TrackingFailureReason
import com.google.ar.core.TrackingState
import com.yadnegar.notes.R
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.ConcurrentLinkedQueue
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10
import kotlin.math.max
import kotlin.math.sqrt

/**
 * Real AR with Google ARCore: the phone tracks its position in the room, and every line
 * you draw is pinned to a point in space – walk around it and look at it from any side.
 */
class ArCoreEngine(
    private val activity: Activity,
    private val session: Session,
) : DoodleEngine, GLSurfaceView.Renderer {

    private val glView = GLSurfaceView(activity).apply {
        preserveEGLContextOnPause = true
        setEGLContextClientVersion(2)
        setEGLConfigChooser(8, 8, 8, 8, 16, 0)
        setRenderer(this@ArCoreEngine)
        renderMode = GLSurfaceView.RENDERMODE_CONTINUOUSLY
        setWillNotDraw(false)
    }
    override val view: View get() = glView

    @Volatile override var color: Int = Color.WHITE
    @Volatile override var style: DoodleStyle = DoodleStyle.NORMAL
    @Volatile override var size: Float = 0.35f
    override var onHint: ((Int) -> Unit)? = null

    private val main = Handler(Looper.getMainLooper())
    private val background = BackgroundRenderer()
    private val lines = LineRenderer()

    // touched only on the GL thread
    private val strokes = ArrayList<ArStroke>()
    private var active: ArStroke? = null
    private var smoothX = 0f
    private var smoothY = 0f
    private var viewW = 1
    private var viewH = 1
    private val viewM = FloatArray(16)
    private val projM = FloatArray(16)
    private val vp = FloatArray(16)
    private val invVp = FloatArray(16)
    private var lastHint = 0

    private val touches = ConcurrentLinkedQueue<FloatArray>()
    @Volatile private var captureCallback: ((Bitmap?) -> Unit)? = null

    // ---------- UI thread ----------

    override fun onTouch(e: MotionEvent) {
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> touches.add(floatArrayOf(DOWN, e.x, e.y))
            MotionEvent.ACTION_MOVE -> {
                for (i in 0 until e.historySize) touches.add(floatArrayOf(MOVE, e.getHistoricalX(i), e.getHistoricalY(i)))
                touches.add(floatArrayOf(MOVE, e.x, e.y))
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL, MotionEvent.ACTION_POINTER_DOWN ->
                touches.add(floatArrayOf(UP, e.x, e.y))
        }
    }

    override fun undo() = glView.queueEvent {
        active = null
        strokes.removeLastOrNull()?.release()
    }

    override fun clear() = glView.queueEvent {
        active = null
        strokes.forEach { it.release() }
        strokes.clear()
    }

    override fun capture(callback: (Bitmap?) -> Unit) {
        captureCallback = callback
    }

    override fun resume() {
        session.resume()
        glView.onResume()
    }

    override fun pause() {
        glView.onPause()
        session.pause()
    }

    override fun destroy() {
        session.close()
    }

    // ---------- GL thread ----------

    override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
        GLES20.glClearColor(0f, 0f, 0f, 1f)
        background.create()
        lines.create()
        strokes.forEach {
            it.vbo = 0
            it.dirty = true
        }
        session.setCameraTextureName(background.textureId)
    }

    override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
        GLES20.glViewport(0, 0, width, height)
        viewW = max(width, 1)
        viewH = max(height, 1)
        session.setDisplayGeometry(displayRotation(), width, height)
    }

    override fun onDrawFrame(gl: GL10?) {
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)
        val frame = try {
            session.update()
        } catch (_: Exception) {
            return
        }
        val camera = frame.camera
        background.draw(frame)

        val tracking = camera.trackingState == TrackingState.TRACKING
        hint(camera)
        if (tracking) {
            camera.getProjectionMatrix(projM, 0, 0.03f, 100f)
            camera.getViewMatrix(viewM, 0)
            Matrix.multiplyMM(vp, 0, projM, 0, viewM, 0)
            Matrix.invertM(invVp, 0, vp, 0)
            handleTouches(camera)
            lines.draw(strokes, viewM, projM)
        } else {
            touches.clear()
            active = null
        }

        captureCallback?.let { cb ->
            captureCallback = null
            val bmp = readPixels()
            main.post { cb(bmp) }
        }
    }

    private fun hint(camera: Camera) {
        val res = if (camera.trackingState == TrackingState.TRACKING) R.string.ar_hint_draw
        else when (camera.trackingFailureReason) {
            TrackingFailureReason.INSUFFICIENT_LIGHT -> R.string.ar_hint_light
            TrackingFailureReason.EXCESSIVE_MOTION -> R.string.ar_hint_motion
            TrackingFailureReason.INSUFFICIENT_FEATURES -> R.string.ar_hint_features
            else -> R.string.ar_hint_scanning
        }
        if (res != lastHint) {
            lastHint = res
            main.post { onHint?.invoke(res) }
        }
    }

    private fun handleTouches(camera: Camera) {
        while (true) {
            val t = touches.poll() ?: break
            when (t[0]) {
                DOWN -> {
                    smoothX = t[1]
                    smoothY = t[2]
                    val p = screenToWorld(camera, t[1], t[2])
                    active = try {
                        val anchor = session.createAnchor(Pose.makeTranslation(p[0], p[1], p[2]))
                        // 2 mm .. 22 mm thick lines
                        val half = (0.001f + size * 0.01f)
                        ArStroke(anchor, color, style, half).also {
                            it.add(floatArrayOf(0f, 0f, 0f))
                            strokes.add(it)
                        }
                    } catch (_: Exception) {
                        null
                    }
                }
                MOVE -> {
                    val s = active ?: continue
                    // light smoothing of the finger path
                    smoothX += (t[1] - smoothX) * 0.55f
                    smoothY += (t[2] - smoothY) * 0.55f
                    val world = screenToWorld(camera, smoothX, smoothY)
                    val local = s.anchor.pose.inverse().transformPoint(world)
                    val last = s.last() ?: continue
                    val d = ArStroke.dist(last, local)
                    if (d < MIN_STEP) continue
                    // fill gaps on fast moves so the ribbon stays smooth
                    val steps = (d / MAX_STEP).toInt()
                    for (k in 1..steps) {
                        val f = k / (steps + 1f)
                        s.add(floatArrayOf(
                            last[0] + (local[0] - last[0]) * f,
                            last[1] + (local[1] - last[1]) * f,
                            last[2] + (local[2] - last[2]) * f,
                        ))
                    }
                    s.add(local)
                }
                UP -> active = null
            }
        }
    }

    /** Point in the room that sits [DRAW_DISTANCE] metres behind the touched pixel. */
    private fun screenToWorld(camera: Camera, x: Float, y: Float): FloatArray {
        val nx = 2f * x / viewW - 1f
        val ny = 1f - 2f * y / viewH
        val near = unproject(nx, ny, -1f)
        val far = unproject(nx, ny, 1f)
        var dx = far[0] - near[0]
        var dy = far[1] - near[1]
        var dz = far[2] - near[2]
        val len = sqrt(dx * dx + dy * dy + dz * dz)
        dx /= len; dy /= len; dz /= len
        val pose = camera.displayOrientedPose
        return floatArrayOf(
            pose.tx() + dx * DRAW_DISTANCE,
            pose.ty() + dy * DRAW_DISTANCE,
            pose.tz() + dz * DRAW_DISTANCE,
        )
    }

    private val tmpIn = FloatArray(4)
    private val tmpOut = FloatArray(4)
    private fun unproject(x: Float, y: Float, z: Float): FloatArray {
        tmpIn[0] = x; tmpIn[1] = y; tmpIn[2] = z; tmpIn[3] = 1f
        Matrix.multiplyMV(tmpOut, 0, invVp, 0, tmpIn, 0)
        val w = if (tmpOut[3] != 0f) tmpOut[3] else 1f
        return floatArrayOf(tmpOut[0] / w, tmpOut[1] / w, tmpOut[2] / w)
    }

    private fun readPixels(): Bitmap? = try {
        val buf = ByteBuffer.allocateDirect(viewW * viewH * 4).order(ByteOrder.nativeOrder())
        GLES20.glReadPixels(0, 0, viewW, viewH, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, buf)
        buf.rewind()
        val raw = Bitmap.createBitmap(viewW, viewH, Bitmap.Config.ARGB_8888)
        raw.copyPixelsFromBuffer(buf)
        val flip = android.graphics.Matrix().apply { preScale(1f, -1f) }
        Bitmap.createBitmap(raw, 0, 0, viewW, viewH, flip, false).also { raw.recycle() }
    } catch (_: Throwable) {
        null
    }

    private fun displayRotation(): Int {
        val r = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) activity.display?.rotation
        else @Suppress("DEPRECATION") activity.windowManager.defaultDisplay.rotation
        return r ?: Surface.ROTATION_0
    }

    private companion object {
        const val DOWN = 0f
        const val MOVE = 1f
        const val UP = 2f
        /** How far in front of the phone the lines are drawn (metres). */
        const val DRAW_DISTANCE = 0.45f
        const val MIN_STEP = 0.0025f
        const val MAX_STEP = 0.008f
    }
}
