package com.yadnegar.notes.ar

import android.app.Activity
import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.opengl.Matrix
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import com.google.ar.core.AugmentedFace
import com.google.ar.core.DepthPoint
import com.google.ar.core.Frame
import com.google.ar.core.LightEstimate
import com.google.ar.core.Plane
import com.google.ar.core.Pose
import com.google.ar.core.Session
import com.google.ar.core.TrackingState
import com.yadnegar.notes.R

/**
 * Real AR with Google ARCore.
 *
 * Back camera: the phone follows its position in the room, so a drawing stays where it was drawn
 * like a real thing: walk around it and look at it from any side. New lines start on the real
 * surface under your finger (a wall, a table) when ARCore sees one.
 *
 * ARCore is not always sure where the phone is (a shaking hand, a dark room, a moving car, a blank
 * wall); then [SteadyView] keeps the view turning with the phone's gyroscope and never lets the
 * drawing jump. Drawing goes on all the time.
 *
 * Front camera ([front]): ARCore follows your face (Augmented Faces). Lines drawn on and around
 * a face move and turn with the head (glasses, a crown, a moustache…); other lines stay in the
 * room like with the back camera, turned by the gyroscope.
 */
class ArCoreEngine(
    activity: Activity,
    private val session: Session,
    front: Boolean = false,
) : GlDoodleEngine(activity, front), SensorEventListener {

    // ---------- rotation sensor (gyroscope) ----------
    private val sensors = activity.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    private val rotationSensor: Sensor? =
        sensors.getDefaultSensor(Sensor.TYPE_GAME_ROTATION_VECTOR)
            ?: sensors.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)
    private var sensorThread: HandlerThread? = null
    /** phone -> world rotation from the sensor (row-major 3x3). */
    private val gyro = FloatArray(9)
    private val gyroLock = Any()
    @Volatile private var gyroLive = false

    // GL thread
    private val steady = SteadyView(
        if (front) SteadyView.FRONT_AXES else SteadyView.BACK_AXES,
        hasGyro = rotationSensor != null,
    )
    private val nowGyro = FloatArray(9)
    /** ARCore's own view this frame (its room -> camera). */
    private val arView = FloatArray(16)
    /** ARCore's room -> our room (faces are found in ARCore's room). */
    private val fromAr = FloatArray(16).also { Matrix.setIdentityM(it, 0) }
    private val tmp = FloatArray(16)
    private val faceAt = FloatArray(16)
    private var hintSince = 0L
    private var wantedHint = 0

    /** ARCore's own view is followed right now (for tests and hints). */
    val following: Boolean get() = steady.following

    private val background = BackgroundRenderer()
    private var frame: Frame? = null
    private var face: AugmentedFace? = null
    private var lastHint = 0
    /** Towards the room's main light, in ARCore's room. */
    private val light = floatArrayOf(0.3f, 1f, 0.45f).also { normalize(it) }

    override val worldUp = floatArrayOf(0f, 1f, 0f)
    override val defaultDepth = if (front) 0.45f else 0.75f

    /** A face is being followed (front camera, for tests and hints). */
    @Volatile var faceFound = false
        private set

    override fun resume() {
        session.resume()
        // the sensor may count from a new direction after a pause: go on from the view shown
        steady.rebase()
        rotationSensor?.let {
            val t = sensorThread ?: HandlerThread("ar-gyro").apply { start() }.also { th -> sensorThread = th }
            sensors.registerListener(this, it, SensorManager.SENSOR_DELAY_GAME, Handler(t.looper))
        }
        glView.onResume()
    }

    override fun pause() {
        sensors.unregisterListener(this)
        gyroLive = false
        glView.onPause()
        session.pause()
    }

    override fun destroy() {
        super.destroy()
        sensors.unregisterListener(this)
        sensorThread?.quitSafely()
        session.close()
    }

    override fun onSensorChanged(event: SensorEvent) {
        synchronized(gyroLock) { SensorManager.getRotationMatrixFromVector(gyro, event.values) }
        gyroLive = true
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}

    // ---------- GL thread ----------

    override fun onGlCreated() {
        background.create()
        session.setCameraTextureName(background.textureId)
    }

    override fun onGlSized(width: Int, height: Int) {
        session.setDisplayGeometry(displayRotation(), width, height)
    }

    override fun beginFrame(): Boolean {
        val f = try {
            session.update()
        } catch (_: Exception) {
            frame = null
            return false
        }
        frame = f
        val camera = f.camera
        if (camera.trackingState == TrackingState.STOPPED) return false
        // the lens does not change when tracking is lost
        camera.getProjectionMatrix(projM, 0, NEAR, FAR)
        camera.getViewMatrix(arView, 0)
        val g = if (gyroLive) {
            synchronized(gyroLock) { System.arraycopy(gyro, 0, nowGyro, 0, 9) }
            nowGyro
        } else {
            null
        }
        if (front) {
            // the selfie camera does not move through ARCore's room (faces do): turning comes
            // from the gyroscope alone
            face = session.getAllTrackables(AugmentedFace::class.java)
                .firstOrNull { it.trackingState == TrackingState.TRACKING }
            faceFound = face != null
            if (!steady.update(g, null, f.timestamp)) return false
            hint(if (face != null) R.string.ar_hint_face else R.string.ar_hint_front)
        } else {
            val tracking = camera.trackingState == TrackingState.TRACKING
            if (!steady.update(g, if (tracking) arView else null, f.timestamp)) return false
            if (steady.following) updateLight(f)
            hint(if (steady.following) R.string.ar_hint_draw else R.string.ar_hint_simple)
        }
        System.arraycopy(steady.view, 0, viewM, 0, 16)
        // ARCore's room -> ours: view^-1 * arView (shows ARCore's things where ARCore sees them);
        // kept as it was while ARCore is unsure where the phone is
        if (front || steady.following) {
            if (Matrix.invertM(tmp, 0, viewM, 0)) Matrix.multiplyMM(fromAr, 0, tmp, 0, arView, 0)
        }
        return true
    }

    override fun drawBackground() {
        frame?.let { background.draw(it, digitalZoom) }
    }

    override fun keyLight(out: FloatArray) {
        // a direction: only the turn between the two rooms applies
        for (i in 0..2) out[i] = fromAr[i] * light[0] + fromAr[4 + i] * light[1] + fromAr[8 + i] * light[2]
        normalize(out)
    }

    /** Follows the room's main light (window, lamp) slowly, but always a little from above. */
    private fun updateLight(f: Frame) {
        try {
            val est = f.lightEstimate
            if (est.state != LightEstimate.State.VALID) return
            val d = est.environmentalHdrMainLightDirection
            val target = floatArrayOf(d[0], maxOf(d[1], 0.35f), d[2])
            normalize(target)
            for (i in 0..2) light[i] += (target[i] - light[i]) * 0.05f
            normalize(light)
        } catch (_: Exception) {
            // light estimation is off on this phone: keep the default light
        }
    }

    override fun surfaceDepth(x: Float, y: Float): Float? {
        if (front) {
            // on the face: just in front of the tip of the nose
            val fc = face ?: return null
            val p = try {
                fc.getRegionPose(AugmentedFace.RegionType.NOSE_TIP)
            } catch (_: Exception) {
                fc.centerPose
            }
            return eyeDepth(p) + 0.01f
        }
        // only when ARCore is sure where the phone is: a guess would put the line anywhere
        if (!steady.following) return null
        val f = frame ?: return null
        // the camera picture is cropped by the zoom: find the same spot in the full picture
        val z = digitalZoom
        val hx = viewW / 2f + (x - viewW / 2f) / z
        val hy = viewH / 2f + (y - viewH / 2f) / z
        val hits = try {
            f.hitTest(hx, hy)
        } catch (_: Exception) {
            return null
        }
        for (h in hits) {
            // real surfaces only: single feature points are too unsure in the dark
            val ok = when (val t = h.trackable) {
                is Plane -> t.trackingState == TrackingState.TRACKING && t.isPoseInPolygon(h.hitPose)
                is DepthPoint -> t.trackingState == TrackingState.TRACKING
                else -> false
            }
            if (!ok) continue
            return eyeDepth(h.hitPose)
        }
        return null
    }

    /** Distance along the camera's view direction of a pose in ARCore's room. */
    private fun eyeDepth(p: Pose): Float =
        -(arView[2] * p.tx() + arView[6] * p.ty() + arView[10] * p.tz() + arView[14])

    /** Lines started on or near a face go with it; all others stay in the room. */
    override fun newPin(world: FloatArray): Pin? {
        if (!front) return null
        val fc = face ?: return null
        fc.centerPose.toMatrix(faceAt, 0)
        Matrix.multiplyMM(tmp, 0, fromAr, 0, faceAt, 0)
        val dx = world[0] - tmp[12]
        val dy = world[1] - tmp[13]
        val dz = world[2] - tmp[14]
        if (dx * dx + dy * dy + dz * dz > FACE_REACH * FACE_REACH) return null
        return FacePin(fc, fromAr)
    }

    /** Shows [res] once it has been wanted for a moment (no flicker while ARCore comes and goes). */
    private fun hint(res: Int) {
        val now = SystemClock.uptimeMillis()
        if (res != wantedHint) {
            wantedHint = res
            hintSince = now
        }
        if (res != lastHint && (lastHint == 0 || now - hintSince >= HINT_AFTER_MS)) {
            lastHint = res
            main.post { onHint?.invoke(res) }
        }
    }

    private companion object {
        const val NEAR = 0.05f
        const val FAR = 60f
        /** Lines started this close to a face (metres) go with it. */
        const val FACE_REACH = 0.3f
        const val HINT_AFTER_MS = 1000L
    }
}
