package com.yadnegar.notes.ar

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.HandlerThread
import android.view.Surface
import androidx.annotation.VisibleForTesting
import androidx.appcompat.app.AppCompatActivity
import com.yadnegar.notes.R

/**
 * The camera picture with the 3D drawing on it, from CameraX.
 *
 * [fixedToScreen] (the usual way): the drawing stays in the frame however the phone moves or
 * shakes, like a 3D sticker on the picture; two fingers turn it to show its other sides.
 *
 * Otherwise (pinned in the room, for phones without Google ARCore): the phone's rotation sensor
 * keeps lines where you drew them when you turn the phone. Walking does not move them (that
 * needs ARCore).
 */
class SensorEngine(
    private val app: AppCompatActivity,
    front: Boolean = false,
    val fixedToScreen: Boolean = false,
) : GlDoodleEngine(app, front), SensorEventListener {

    private val feed = CameraFeed(app, front).apply {
        onError = { onHint?.invoke(R.string.ar_camera_error) }
    }
    private val sensors = app.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    /** Sensor events arrive on their own thread, away from the buttons and animations. */
    private val sensorThread = HandlerThread("ar-sensor").apply { start() }
    private val sensorHandler = Handler(sensorThread.looper)
    /** The AR screen is portrait-only, so the rotation is read once on the main thread. */
    @Volatile private var screenRotation = Surface.ROTATION_0
    private val rotationSensor: Sensor? =
        sensors.getDefaultSensor(Sensor.TYPE_GAME_ROTATION_VECTOR)
            ?: sensors.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)

    /** phone -> world rotation (row-major 3x3), world Z is up. Identity until the sensor reports. */
    private val rot = floatArrayOf(1f, 0f, 0f, 0f, 1f, 0f, 0f, 0f, 1f)
    private val raw = FloatArray(9)
    private val remapped = FloatArray(9)
    private val frameRot = FloatArray(9)
    private val lock = Any()

    /** Tests can hold the phone still at a chosen rotation. */
    @VisibleForTesting
    @Volatile
    var fixedRotation: FloatArray? = null

    /** Fixed to the screen, "world" is the camera's own space: up is the screen's up. */
    override val worldUp = if (fixedToScreen) floatArrayOf(0f, 1f, 0f) else floatArrayOf(0f, 0f, 1f)
    /** Selfie: about where your face is. */
    override val defaultDepth = if (front) 0.45f else 1f
    /** Camera zoom used for this frame. */
    private var frameCameraZoom = 1f
    @Volatile private var zoomPosted = false
    @Volatile private var latestZoom = 1f
    /** Towards the light: from above (and, fixed to the screen, a little from the left and front). */
    private val light = (if (fixedToScreen) floatArrayOf(-0.35f, 0.8f, 0.5f) else floatArrayOf(0.35f, -0.4f, 1f))
        .also { normalize(it) }

    override fun resume() {
        screenRotation = displayRotation()
        if (!fixedToScreen) {
            rotationSensor?.let { sensors.registerListener(this, it, SensorManager.SENSOR_DELAY_GAME, sensorHandler) }
        }
        feed.start()
        glView.onResume()
        onHint?.invoke(
            when {
                front -> R.string.ar_hint_front
                fixedToScreen -> R.string.ar_hint_fixed
                else -> R.string.ar_hint_simple
            },
        )
    }

    override fun pause() {
        sensors.unregisterListener(this)
        glView.onPause()
    }

    override fun destroy() {
        super.destroy()
        sensors.unregisterListener(this)
        sensorThread.quitSafely()
        feed.release()
    }

    // ---------- sensor ----------

    override fun onSensorChanged(event: SensorEvent) {
        SensorManager.getRotationMatrixFromVector(raw, event.values)
        when (screenRotation) {
            Surface.ROTATION_90 -> SensorManager.remapCoordinateSystem(raw, SensorManager.AXIS_Y, SensorManager.AXIS_MINUS_X, remapped)
            Surface.ROTATION_180 -> SensorManager.remapCoordinateSystem(raw, SensorManager.AXIS_MINUS_X, SensorManager.AXIS_MINUS_Y, remapped)
            Surface.ROTATION_270 -> SensorManager.remapCoordinateSystem(raw, SensorManager.AXIS_MINUS_Y, SensorManager.AXIS_X, remapped)
            else -> System.arraycopy(raw, 0, remapped, 0, 9)
        }
        synchronized(lock) { System.arraycopy(remapped, 0, rot, 0, 9) }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}

    // ---------- GL thread ----------

    override fun onGlCreated() = feed.createGl()

    override fun onGlSized(width: Int, height: Int) {}

    override fun beginFrame(): Boolean {
        feed.update()
        if (fixedToScreen) {
            // the drawing lives in the camera's own space: nothing the phone does moves it
            android.opengl.Matrix.setIdentityM(viewM, 0)
        } else {
            placeCamera()
        }
        feed.projection(projM, viewW, viewH, screenRotation, NEAR, FAR, frameCameraZoom)
        // the selfie picture is a mirror image, and so is the drawing
        if (front) for (c in 0..3) projM[c * 4] = -projM[c * 4]
        // wait for the real lens before placing lines, so they don't jump afterwards
        val ok = feed.ready
        ready = ok
        return ok
    }

    /** The view from the phone's rotation sensor (pinned in the room). */
    private fun placeCamera() {
        val fixed = fixedRotation
        synchronized(lock) { System.arraycopy(fixed ?: rot, 0, frameRot, 0, 9) }
        // back camera: the phone's own axes are the camera axes (x right, y up, looking along -z),
        // so the view matrix is the inverse (transpose) of the phone rotation. The front camera
        // looks out of the screen (+z) and its picture's right is the phone's left.
        android.opengl.Matrix.setIdentityM(viewM, 0)
        val sx = if (front) -1f else 1f
        for (j in 0..2) {
            viewM[j * 4] = sx * frameRot[j * 3]
            viewM[j * 4 + 1] = frameRot[j * 3 + 1]
            viewM[j * 4 + 2] = sx * frameRot[j * 3 + 2]
        }
    }

    override fun drawBackground() = feed.draw(viewW, viewH, screenRotation, digitalZoom)

    override fun cameraZoom(): Float {
        frameCameraZoom = feed.zoomRatio
        return frameCameraZoom
    }

    /** The camera follows the gliding zoom (it zooms optically where it can). */
    override fun onZoom(z: Float) {
        latestZoom = z
        if (zoomPosted) return
        zoomPosted = true
        main.post {
            zoomPosted = false
            feed.setZoom(latestZoom)
        }
    }

    /** Drawing is possible (for tests). */
    @Volatile
    var ready = false
        private set

    /** The camera picture is showing (for tests). */
    val cameraLive: Boolean get() = feed.live

    override fun keyLight(out: FloatArray) {
        System.arraycopy(light, 0, out, 0, 3)
    }

    private companion object {
        const val NEAR = 0.05f
        const val FAR = 60f
    }
}
