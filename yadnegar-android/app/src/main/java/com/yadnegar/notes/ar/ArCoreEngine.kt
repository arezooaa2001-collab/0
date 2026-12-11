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
import com.google.ar.core.Camera
import com.google.ar.core.DepthPoint
import com.google.ar.core.Frame
import com.google.ar.core.LightEstimate
import com.google.ar.core.Plane
import com.google.ar.core.Point
import com.google.ar.core.Pose
import com.google.ar.core.Session
import com.google.ar.core.TrackingFailureReason
import com.google.ar.core.TrackingState
import com.yadnegar.notes.R

/**
 * Real AR with Google ARCore.
 *
 * Back camera: the phone tracks its position in the room and every line is pinned to a point in
 * space. Walk around a drawing and look at it from any side. New lines start on the real surface
 * under your finger (a wall, a table, an object) when ARCore can see one, so the drawing sits on
 * the world instead of floating at the phone.
 *
 * A shaking hand (or a dark room, a blank wall) can make ARCore lose track of the phone for a
 * moment. The drawing does not vanish then: the phone's gyroscope keeps turning the view from the
 * last known position, so the drawing stays where it was in the room. If ARCore cannot find the
 * drawing's place again afterwards, the drawing is pinned anew right where it is on the screen.
 *
 * Front camera ([front]): ARCore follows your face (Augmented Faces). Lines drawn while a face is
 * seen are pinned to it and move and turn with your head: draw glasses, a crown, a moustache…
 */
class ArCoreEngine(
    activity: Activity,
    private val session: Session,
    front: Boolean = false,
) : GlDoodleEngine(activity, front), SensorEventListener {

    // ---------- gyroscope, for the moments ARCore loses track ----------
    private val sensors = activity.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    private val rotationSensor: Sensor? = if (front) null else
        sensors.getDefaultSensor(Sensor.TYPE_GAME_ROTATION_VECTOR)
            ?: sensors.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)
    private var sensorThread: HandlerThread? = null
    /** phone -> world rotation from the sensor (row-major 3x3). */
    private val gyro = FloatArray(9)
    private val gyroLock = Any()
    @Volatile private var gyroLive = false

    // GL thread
    /** The last view ARCore was sure of, and the sensor's rotation at that moment. */
    private val goodView = FloatArray(16)
    private val goodGyro = FloatArray(9)
    private var haveGood = false
    private var goodHasGyro = false
    private val nowGyro = FloatArray(9)
    private val arView = FloatArray(16)
    private val turn = FloatArray(16)
    /** When tracking was lost (0: it is not), and when it came back while the drawing had not. */
    private var lostAt = 0L
    private var backAt = 0L

    private var trackedOnce = false
    private var notTrackedSince = 0L

    /** The view is estimated with the gyroscope right now (for tests and hints). */
    @Volatile var estimating = false
        private set

    private val background = BackgroundRenderer()
    private var frame: Frame? = null
    private var face: AugmentedFace? = null
    private var lastHint = 0
    private val light = floatArrayOf(0.3f, 1f, 0.45f).also { normalize(it) }

    override val worldUp = floatArrayOf(0f, 1f, 0f)
    override val defaultDepth = if (front) 0.45f else 0.75f

    /** A face is being followed (front camera, for tests and hints). */
    @Volatile var faceFound = false
        private set

    override fun resume() {
        session.resume()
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
        if (front) {
            // the selfie camera does not move through the room; faces do
            face = session.getAllTrackables(AugmentedFace::class.java)
                .firstOrNull { it.trackingState == TrackingState.TRACKING }
            faceFound = face != null
            hint(if (face != null) R.string.ar_hint_face else R.string.ar_hint_no_face)
            if (camera.trackingState == TrackingState.STOPPED) return false
        } else {
            hint(camera)
            return backCamera(camera, f)
        }
        camera.getProjectionMatrix(projM, 0, NEAR, FAR)
        camera.getViewMatrix(viewM, 0)
        return true
    }

    /** Back camera: ARCore's view when it is sure, otherwise the gyroscope's estimate. */
    private fun backCamera(camera: Camera, f: Frame): Boolean {
        if (camera.trackingState == TrackingState.STOPPED) return false
        // the lens does not change when tracking is lost
        camera.getProjectionMatrix(projM, 0, NEAR, FAR)
        val now = SystemClock.uptimeMillis()
        if (camera.trackingState == TrackingState.TRACKING) {
            camera.getViewMatrix(arView, 0)
            updateLight(f)
            if (lostAt != 0L && !pinsTracking()) {
                // the phone is found again, the drawing's place in the room not (yet)
                if (backAt == 0L) backAt = now
                if (now - backAt < FIND_AGAIN_MS) return estimate()
                // not found: pin it anew exactly where it shows now
                estimate()
                keepLostPinsInPlace(viewM, arView) { pin, place ->
                    (pin as? AnchorPin)?.moveTo(session.createAnchor(poseOf(place)), place)
                }
            }
            lostAt = 0L
            backAt = 0L
            estimating = false
            canStartLines = true
            System.arraycopy(arView, 0, viewM, 0, 16)
            System.arraycopy(arView, 0, goodView, 0, 16)
            goodHasGyro = gyroLive
            if (goodHasGyro) synchronized(gyroLock) { System.arraycopy(gyro, 0, goodGyro, 0, 9) }
            haveGood = true
            return true
        }
        // lost for now (shaking, too dark, a blank wall): keep the drawing where it was
        if (lostAt == 0L) lostAt = now
        backAt = 0L
        return estimate()
    }

    /**
     * The view from the last sure position, turned by how much the phone has turned since then
     * (gyroscope). Walking is not followed meanwhile, but turning is, so the drawing stays put.
     */
    private fun estimate(): Boolean {
        if (!haveGood) return false
        estimating = true
        canStartLines = false
        if (goodHasGyro && gyroLive) {
            synchronized(gyroLock) { System.arraycopy(gyro, 0, nowGyro, 0, 9) }
            gyroTurn(goodGyro, nowGyro, turn)
            Matrix.multiplyMM(viewM, 0, turn, 0, goodView, 0)
        } else {
            System.arraycopy(goodView, 0, viewM, 0, 16)
        }
        return true
    }

    override fun drawBackground() {
        frame?.let { background.draw(it, digitalZoom) }
    }

    override fun keyLight(out: FloatArray) {
        System.arraycopy(light, 0, out, 0, 3)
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
            val ok = when (val t = h.trackable) {
                is Plane -> t.trackingState == TrackingState.TRACKING && t.isPoseInPolygon(h.hitPose)
                is DepthPoint -> t.trackingState == TrackingState.TRACKING
                is Point -> t.trackingState == TrackingState.TRACKING
                else -> false
            }
            if (!ok) continue
            return eyeDepth(h.hitPose)
        }
        return null
    }

    /** Distance along the camera's view direction. */
    private fun eyeDepth(p: Pose): Float =
        -(viewM[2] * p.tx() + viewM[6] * p.ty() + viewM[10] * p.tz() + viewM[14])

    override fun newPin(x: Float, y: Float, z: Float): Pin? =
        if (front) face?.let { FacePin(it) }
        else AnchorPin(session.createAnchor(Pose.makeTranslation(x, y, z)))

    private fun hint(camera: Camera) {
        val now = SystemClock.uptimeMillis()
        if (camera.trackingState == TrackingState.TRACKING) {
            trackedOnce = true
            notTrackedSince = 0L
        } else if (notTrackedSince == 0L) {
            notTrackedSince = now
        }
        // the room cannot be followed here (dark, moving car, blank wall): offer the steady way
        val stuck = notTrackedSince != 0L && now - notTrackedSince > if (trackedOnce) STUCK_MS else STUCK_FIRST_MS
        hint(
            if (camera.trackingState == TrackingState.TRACKING) R.string.ar_hint_draw
            else if (stuck) R.string.ar_hint_try_fixed
            else when (camera.trackingFailureReason) {
                TrackingFailureReason.INSUFFICIENT_LIGHT -> R.string.ar_hint_light
                TrackingFailureReason.EXCESSIVE_MOTION -> R.string.ar_hint_motion
                TrackingFailureReason.INSUFFICIENT_FEATURES -> R.string.ar_hint_features
                else -> R.string.ar_hint_scanning
            },
        )
    }

    private fun hint(res: Int) {
        if (res != lastHint) {
            lastHint = res
            main.post { onHint?.invoke(res) }
        }
    }

    companion object {
        private const val NEAR = 0.05f
        private const val FAR = 60f
        /** How long to wait for ARCore to find the drawing's old place before pinning it anew. */
        private const val FIND_AGAIN_MS = 1200L
        /** After this long without following the room, the hint suggests "fixed in the frame". */
        private const val STUCK_MS = 3000L
        private const val STUCK_FIRST_MS = 8000L

        /**
         * How the camera has turned between two sensor readings (phone -> world, row-major 3x3),
         * as a matrix (column-major 4x4) that takes camera coordinates then to camera coordinates
         * now: D = now^T * then. The phone's axes are the camera's in a portrait screen.
         */
        fun gyroTurn(then: FloatArray, now: FloatArray, out: FloatArray) {
            Matrix.setIdentityM(out, 0)
            for (r in 0..2) for (c in 0..2) {
                var v = 0f
                for (k in 0..2) v += now[k * 3 + r] * then[k * 3 + c]
                out[c * 4 + r] = v
            }
        }

        /** An ARCore pose from a rigid transform (column-major 4x4). */
        fun poseOf(m: FloatArray): Pose {
            val q = quaternionOf(m)
            return Pose(floatArrayOf(m[12], m[13], m[14]), q)
        }

        /** Rotation part of a column-major 4x4 matrix as a quaternion (x, y, z, w). */
        fun quaternionOf(m: FloatArray): FloatArray {
            val r00 = m[0]; val r01 = m[4]; val r02 = m[8]
            val r10 = m[1]; val r11 = m[5]; val r12 = m[9]
            val r20 = m[2]; val r21 = m[6]; val r22 = m[10]
            val tr = r00 + r11 + r22
            val q = FloatArray(4)
            if (tr > 0f) {
                val s = kotlin.math.sqrt(tr + 1f) * 2f
                q[3] = 0.25f * s
                q[0] = (r21 - r12) / s
                q[1] = (r02 - r20) / s
                q[2] = (r10 - r01) / s
            } else if (r00 > r11 && r00 > r22) {
                val s = kotlin.math.sqrt(1f + r00 - r11 - r22) * 2f
                q[3] = (r21 - r12) / s
                q[0] = 0.25f * s
                q[1] = (r01 + r10) / s
                q[2] = (r02 + r20) / s
            } else if (r11 > r22) {
                val s = kotlin.math.sqrt(1f + r11 - r00 - r22) * 2f
                q[3] = (r02 - r20) / s
                q[0] = (r01 + r10) / s
                q[1] = 0.25f * s
                q[2] = (r12 + r21) / s
            } else {
                val s = kotlin.math.sqrt(1f + r22 - r00 - r11) * 2f
                q[3] = (r10 - r01) / s
                q[0] = (r02 + r20) / s
                q[1] = (r12 + r21) / s
                q[2] = 0.25f * s
            }
            val l = kotlin.math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3])
            for (i in 0..3) q[i] /= l
            return q
        }
    }
}
