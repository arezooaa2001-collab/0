package com.yadnegar.notes.ar

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.hardware.camera2.CameraCharacteristics
import android.os.Build
import android.view.MotionEvent
import android.view.Surface
import android.view.View
import android.widget.FrameLayout
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.camera2.interop.Camera2CameraInfo
import androidx.camera.camera2.interop.ExperimentalCamera2Interop
import androidx.camera.core.CameraSelector
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.core.graphics.ColorUtils
import com.yadnegar.notes.R
import kotlin.math.atan
import kotlin.math.max
import kotlin.math.sqrt
import kotlin.math.tan

/**
 * Simple AR for phones without Google ARCore: the camera picture plus the phone's
 * rotation sensor. Lines stay where you drew them when you turn the phone around
 * (they don't follow you when you walk, which needs ARCore).
 */
class SensorEngine(private val activity: AppCompatActivity) : DoodleEngine, SensorEventListener {

    private class SStroke(val color: Int, val style: DoodleStyle, val widthPx: Float) {
        val dirs = ArrayList<FloatArray>()
    }

    private val strokes = ArrayList<SStroke>()
    private var active: SStroke? = null

    private val preview = PreviewView(activity).apply {
        implementationMode = PreviewView.ImplementationMode.COMPATIBLE
        scaleType = PreviewView.ScaleType.FILL_CENTER
    }
    private val drawLayer: Overlay = Overlay(activity)
    private val root = FrameLayout(activity).apply {
        addView(preview, FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
        addView(drawLayer, FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
    }
    override val view: View get() = root

    override var color: Int = Color.WHITE
    override var style: DoodleStyle = DoodleStyle.NORMAL
    override var size: Float = 0.35f
    override var onHint: ((Int) -> Unit)? = null

    private val sensors = activity.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    private val rotationSensor: Sensor? =
        sensors.getDefaultSensor(Sensor.TYPE_GAME_ROTATION_VECTOR)
            ?: sensors.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)

    /** device -> world rotation (row-major 3x3). Identity until the sensor reports. */
    private val rot = floatArrayOf(1f, 0f, 0f, 0f, 1f, 0f, 0f, 0f, 1f)
    private val raw = FloatArray(9)

    /** Camera field of view along the long side of the picture (radians). */
    private var fovLong = Math.toRadians(66.0).toFloat()
    private var cameraBound = false

    // ---------- engine ----------

    override fun onTouch(e: MotionEvent) {
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                val d = activity.resources.displayMetrics.density
                active = SStroke(color, style, (2f + size * 18f) * d).also { strokes.add(it) }
                addPoint(e.x, e.y)
            }
            MotionEvent.ACTION_MOVE -> {
                if (active == null) return
                for (i in 0 until e.historySize) addPoint(e.getHistoricalX(i), e.getHistoricalY(i))
                addPoint(e.x, e.y)
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL, MotionEvent.ACTION_POINTER_DOWN -> active = null
        }
        drawLayer.invalidate()
    }

    override fun undo() {
        active = null
        strokes.removeLastOrNull()
        drawLayer.invalidate()
    }

    override fun clear() {
        active = null
        strokes.clear()
        drawLayer.invalidate()
    }

    override fun capture(callback: (Bitmap?) -> Unit) {
        val cam = preview.bitmap
        if (cam == null) {
            callback(null)
            return
        }
        val out = cam.copy(Bitmap.Config.ARGB_8888, true)
        cam.recycle()
        val c = Canvas(out)
        c.scale(out.width / drawLayer.width.toFloat(), out.height / drawLayer.height.toFloat())
        drawLayer.drawStrokes(c)
        callback(out)
    }

    override fun resume() {
        rotationSensor?.let { sensors.registerListener(this, it, SensorManager.SENSOR_DELAY_GAME) }
        if (!cameraBound) bindCamera()
        onHint?.invoke(R.string.ar_hint_simple)
    }

    override fun pause() {
        sensors.unregisterListener(this)
    }

    override fun destroy() {
        sensors.unregisterListener(this)
    }

    @androidx.annotation.OptIn(ExperimentalCamera2Interop::class)
    private fun bindCamera() {
        cameraBound = true
        val future = ProcessCameraProvider.getInstance(activity)
        future.addListener({
            try {
                val provider = future.get()
                val useCase = Preview.Builder()
                    .setResolutionSelector(
                        ResolutionSelector.Builder()
                            .setAspectRatioStrategy(AspectRatioStrategy.RATIO_4_3_FALLBACK_AUTO_STRATEGY)
                            .build(),
                    )
                    .build()
                useCase.setSurfaceProvider(preview.surfaceProvider)
                provider.unbindAll()
                val camera = provider.bindToLifecycle(activity, CameraSelector.DEFAULT_BACK_CAMERA, useCase)
                // real lens field of view, so lines stay put while the phone turns
                val info = Camera2CameraInfo.from(camera.cameraInfo)
                val focal = info.getCameraCharacteristic(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS)?.firstOrNull()
                val sensor = info.getCameraCharacteristic(CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE)
                if (focal != null && sensor != null && focal > 0f) {
                    fovLong = 2f * atan(max(sensor.width, sensor.height) / (2f * focal))
                }
            } catch (_: Exception) {
                cameraBound = false
                onHint?.invoke(R.string.ar_camera_error)
            }
        }, ContextCompat.getMainExecutor(activity))
    }

    // ---------- sensor ----------

    override fun onSensorChanged(event: SensorEvent) {
        SensorManager.getRotationMatrixFromVector(raw, event.values)
        val rotation = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) activity.display?.rotation
        else @Suppress("DEPRECATION") activity.windowManager.defaultDisplay.rotation
        when (rotation) {
            Surface.ROTATION_90 -> SensorManager.remapCoordinateSystem(raw, SensorManager.AXIS_Y, SensorManager.AXIS_MINUS_X, rot)
            Surface.ROTATION_180 -> SensorManager.remapCoordinateSystem(raw, SensorManager.AXIS_MINUS_X, SensorManager.AXIS_MINUS_Y, rot)
            Surface.ROTATION_270 -> SensorManager.remapCoordinateSystem(raw, SensorManager.AXIS_MINUS_Y, SensorManager.AXIS_X, rot)
            else -> System.arraycopy(raw, 0, rot, 0, 9)
        }
        drawLayer.invalidate()
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}

    // ---------- geometry ----------

    /** Focal length in screen pixels for a 4:3 camera picture filling the screen. */
    private fun focalPx(w: Int, h: Int): Float {
        val long = max(w, h).toFloat()
        val short = minOf(w, h).toFloat()
        val shownLong = max(long, short * 4f / 3f)
        return (shownLong / 2f) / tan(fovLong / 2f)
    }

    private fun addPoint(x: Float, y: Float) {
        val s = active ?: return
        val w = drawLayer.width
        val h = drawLayer.height
        if (w == 0) return
        val f = focalPx(w, h)
        // ray in phone coordinates (x right, y up, camera looks along -z)
        var dx = (x - w / 2f) / f
        var dy = -(y - h / 2f) / f
        var dz = -1f
        val len = sqrt(dx * dx + dy * dy + dz * dz)
        dx /= len; dy /= len; dz /= len
        val world = floatArrayOf(
            rot[0] * dx + rot[1] * dy + rot[2] * dz,
            rot[3] * dx + rot[4] * dy + rot[5] * dz,
            rot[6] * dx + rot[7] * dy + rot[8] * dz,
        )
        val last = s.dirs.lastOrNull()
        if (last != null) {
            val ddx = last[0] - world[0]
            val ddy = last[1] - world[1]
            val ddz = last[2] - world[2]
            if (ddx * ddx + ddy * ddy + ddz * ddz < 0.0000015f) return
        }
        s.dirs.add(world)
    }

    /** World direction -> screen point, or false when it is behind the phone. */
    private fun project(d: FloatArray, w: Int, h: Int, f: Float, out: FloatArray): Boolean {
        // world -> phone: transpose of rot
        val px = rot[0] * d[0] + rot[3] * d[1] + rot[6] * d[2]
        val py = rot[1] * d[0] + rot[4] * d[1] + rot[7] * d[2]
        val pz = rot[2] * d[0] + rot[5] * d[1] + rot[8] * d[2]
        if (pz > -0.15f) return false
        out[0] = w / 2f + f * px / -pz
        out[1] = h / 2f - f * py / -pz
        return true
    }

    @SuppressLint("ViewConstructor")
    private inner class Overlay(context: Context) : View(context) {
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeCap = Paint.Cap.ROUND
            strokeJoin = Paint.Join.ROUND
        }
        private val path = Path()
        private val pt = FloatArray(2)
        private val hsv = FloatArray(3)

        override fun onDraw(canvas: Canvas) = drawStrokes(canvas)

        fun drawStrokes(canvas: Canvas) {
            val w = width
            val h = height
            if (w == 0) return
            val f = focalPx(w, h)
            for (s in strokes) {
                if (s.style == DoodleStyle.RAINBOW) {
                    drawRainbow(canvas, s, w, h, f)
                    continue
                }
                path.reset()
                var open = false
                for (d in s.dirs) {
                    if (!project(d, w, h, f, pt)) {
                        open = false
                        continue
                    }
                    if (!open) {
                        path.moveTo(pt[0], pt[1])
                        path.lineTo(pt[0] + 0.1f, pt[1])
                        open = true
                    } else path.lineTo(pt[0], pt[1])
                }
                if (s.style == DoodleStyle.NEON) {
                    paint.color = ColorUtils.setAlphaComponent(s.color, 60)
                    paint.strokeWidth = s.widthPx * 3.2f
                    canvas.drawPath(path, paint)
                    paint.color = ColorUtils.setAlphaComponent(s.color, 150)
                    paint.strokeWidth = s.widthPx * 1.9f
                    canvas.drawPath(path, paint)
                    paint.color = ColorUtils.blendARGB(s.color, Color.WHITE, 0.85f)
                    paint.strokeWidth = s.widthPx * 0.7f
                    canvas.drawPath(path, paint)
                } else {
                    paint.color = s.color
                    paint.strokeWidth = s.widthPx
                    canvas.drawPath(path, paint)
                }
            }
        }

        private fun drawRainbow(canvas: Canvas, s: SStroke, w: Int, h: Int, f: Float) {
            paint.strokeWidth = s.widthPx
            var hasPrev = false
            var px = 0f
            var py = 0f
            s.dirs.forEachIndexed { i, d ->
                if (!project(d, w, h, f, pt)) {
                    hasPrev = false
                    return@forEachIndexed
                }
                hsv[0] = (i * 6f) % 360f
                hsv[1] = 0.85f
                hsv[2] = 1f
                paint.color = Color.HSVToColor(hsv)
                if (hasPrev) canvas.drawLine(px, py, pt[0], pt[1], paint)
                else canvas.drawPoint(pt[0], pt[1], paint)
                px = pt[0]
                py = pt[1]
                hasPrev = true
            }
        }
    }
}
