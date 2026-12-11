package com.yadnegar.notes.ar

import com.google.ar.core.Anchor
import com.google.ar.core.AugmentedFace
import com.google.ar.core.TrackingState

/**
 * What a drawing is fixed to, so it stays in place while the phone moves: a point in the room
 * (an ARCore anchor, back camera) or a face (front camera), which the drawing then follows.
 * Lines without a pin stay where they are in the sensor-tracked room.
 */
interface Pin {
    /** The pin's position is known right now (otherwise its lines are hidden). */
    val tracking: Boolean

    /** pin -> world transform (column-major 4x4). */
    fun matrix(out: FloatArray)

    fun release()
}

class AnchorPin(private val anchor: Anchor) : Pin {
    override val tracking: Boolean get() = anchor.trackingState == TrackingState.TRACKING
    override fun matrix(out: FloatArray) = anchor.pose.toMatrix(out, 0)
    override fun release() {
        try {
            anchor.detach()
        } catch (_: Exception) {
        }
    }
}

/** Lines drawn on and around a face move and turn with the head. */
class FacePin(private val face: AugmentedFace) : Pin {
    override val tracking: Boolean get() = face.trackingState == TrackingState.TRACKING
    override fun matrix(out: FloatArray) = face.centerPose.toMatrix(out, 0)
    override fun release() {}
}
