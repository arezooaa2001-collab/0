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
    /** The pin's position is followed right now. */
    val tracking: Boolean

    /**
     * pin -> world transform (column-major 4x4). While tracking is lost a room pin gives the last
     * place it was seen, so its drawing stays on the screen; false if the place is not known.
     */
    fun matrix(out: FloatArray): Boolean

    fun release()
}

class AnchorPin(anchor: Anchor) : Pin {
    var anchor: Anchor = anchor
        private set
    private val last = FloatArray(16)
    private var known = false

    override val tracking: Boolean get() = anchor.trackingState == TrackingState.TRACKING

    override fun matrix(out: FloatArray): Boolean {
        if (tracking) {
            anchor.pose.toMatrix(last, 0)
            known = true
        }
        if (!known) return false
        System.arraycopy(last, 0, out, 0, 16)
        return true
    }

    /** ARCore could not find the old place again: the drawing is fixed to [replacement] now. */
    fun moveTo(replacement: Anchor, place: FloatArray) {
        try {
            anchor.detach()
        } catch (_: Exception) {
        }
        anchor = replacement
        System.arraycopy(place, 0, last, 0, 16)
        known = true
    }

    override fun release() {
        try {
            anchor.detach()
        } catch (_: Exception) {
        }
    }
}

/** Lines drawn on and around a face move and turn with the head (and hide while it is away). */
class FacePin(private val face: AugmentedFace) : Pin {
    override val tracking: Boolean get() = face.trackingState == TrackingState.TRACKING

    override fun matrix(out: FloatArray): Boolean {
        if (!tracking) return false
        face.centerPose.toMatrix(out, 0)
        return true
    }

    override fun release() {}
}
