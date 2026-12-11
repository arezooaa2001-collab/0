package com.yadnegar.notes.ar

import android.app.Activity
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
 * Front camera ([front]): ARCore follows your face (Augmented Faces). Lines drawn while a face is
 * seen are pinned to it and move and turn with your head: draw glasses, a crown, a moustache…
 */
class ArCoreEngine(
    activity: Activity,
    private val session: Session,
    front: Boolean = false,
) : GlDoodleEngine(activity, front) {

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
        glView.onResume()
    }

    override fun pause() {
        glView.onPause()
        session.pause()
    }

    override fun destroy() {
        super.destroy()
        session.close()
    }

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
            if (camera.trackingState != TrackingState.TRACKING) return false
            updateLight(f)
        }
        camera.getProjectionMatrix(projM, 0, NEAR, FAR)
        camera.getViewMatrix(viewM, 0)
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
        hint(
            if (camera.trackingState == TrackingState.TRACKING) R.string.ar_hint_draw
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

    private companion object {
        const val NEAR = 0.05f
        const val FAR = 60f
    }
}
