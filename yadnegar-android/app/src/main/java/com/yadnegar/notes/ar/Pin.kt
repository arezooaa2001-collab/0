package com.yadnegar.notes.ar

import android.opengl.Matrix
import com.google.ar.core.AugmentedFace
import com.google.ar.core.TrackingState

/**
 * Something a line is fixed to other than the room: a face (front camera with ARCore), which the
 * line then follows. Lines without a pin stay where they were drawn in the room.
 */
interface Pin {
    /** The pin's position is followed right now. */
    val tracking: Boolean

    /** pin -> world transform (column-major 4x4); false if its place has never been seen. */
    fun matrix(out: FloatArray): Boolean

    fun release()
}

/**
 * Lines drawn on and around a face move and turn with the head. If the face is lost for a moment
 * (a quick turn, a shaking hand), they wait in the room where the face was instead of vanishing.
 * [fromAr]: ARCore's room -> the drawing's room, kept up to date by the engine.
 */
class FacePin(private val face: AugmentedFace, private val fromAr: FloatArray) : Pin {
    private val last = FloatArray(16)
    private val pose = FloatArray(16)
    private var known = false

    override val tracking: Boolean get() = face.trackingState == TrackingState.TRACKING

    override fun matrix(out: FloatArray): Boolean {
        if (tracking) {
            face.centerPose.toMatrix(pose, 0)
            Matrix.multiplyMM(last, 0, fromAr, 0, pose, 0)
            known = true
        }
        if (!known) return false
        System.arraycopy(last, 0, out, 0, 16)
        return true
    }

    override fun release() {}
}
