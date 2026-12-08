package com.yadnegar.notes.ar

import android.app.Activity
import com.google.ar.core.Anchor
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
 * Real AR with Google ARCore: the phone tracks its position in the room and every line is
 * pinned to a point in space. Walk around a drawing and look at it from any side.
 * New lines start on the real surface under your finger (a wall, a table, an object) when
 * ARCore can see one, so the drawing sits on the world instead of floating at the phone.
 */
class ArCoreEngine(
    activity: Activity,
    private val session: Session,
) : GlDoodleEngine(activity) {

    private val background = BackgroundRenderer()
    private var frame: Frame? = null
    private var lastHint = 0
    private val light = floatArrayOf(0.3f, 1f, 0.45f).also { normalize(it) }

    override val worldUp = floatArrayOf(0f, 1f, 0f)
    override val defaultDepth = 0.75f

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
        background.draw(f)
        val camera = f.camera
        hint(camera)
        if (camera.trackingState != TrackingState.TRACKING) return false
        camera.getProjectionMatrix(projM, 0, NEAR, FAR)
        camera.getViewMatrix(viewM, 0)
        updateLight(f)
        return true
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
        val f = frame ?: return null
        val hits = try {
            f.hitTest(x, y)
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
            val p = h.hitPose
            // distance along the camera's view direction
            val eyeZ = viewM[2] * p.tx() + viewM[6] * p.ty() + viewM[10] * p.tz() + viewM[14]
            return -eyeZ
        }
        return null
    }

    override fun newAnchor(x: Float, y: Float, z: Float): Anchor =
        session.createAnchor(Pose.makeTranslation(x, y, z))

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

    private companion object {
        const val NEAR = 0.05f
        const val FAR = 60f
    }
}
