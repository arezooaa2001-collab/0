package com.yadnegar.notes.ar

import android.opengl.Matrix
import kotlin.math.acos
import kotlin.math.sqrt

/**
 * Where the camera looks from in the drawing's room, frame by frame, so the drawing stays put in
 * the real world like a real thing: a small shake of the hand moves it on the screen only as much
 * as the hand moved (it stays in the picture), turning the phone far away takes it out of the
 * picture, and turning back brings it back.
 *
 * Turning is measured by the phone's rotation sensor (gyroscope), which is quick and smooth and
 * works anywhere: in the dark, in a car, while the hand shakes. Moving the phone through the room
 * is measured by ARCore where the phone has it, but ARCore is not always sure: in the dark, in a
 * moving car or on a blank wall it loses the room, and now and then its idea of where the phone is
 * jumps (that made drawings fly away). So:
 *
 * - while ARCore follows the room smoothly, its view is used;
 * - when ARCore is lost, or jumps further than a hand can move the phone, or turns differently
 *   from the gyroscope, the gyroscope turns the view and the position is held;
 * - once ARCore has been steady for a few frames, it is followed again from where the view is now
 *   (not from where ARCore thinks it is), so the drawing never jumps.
 *
 * Without ARCore, the gyroscope alone turns the view.
 *
 * Lines live in "our room" (Y up, like ARCore's). [toAr] takes it to ARCore's room.
 *
 * GL thread only, except [rebase].
 */
class SteadyView(
    /** phone axes -> camera axes (rotation, column-major 4x4): [BACK_AXES] or [FRONT_AXES]. */
    private val camFromPhone: FloatArray,
    /** The phone has a rotation sensor; without one the view starts straight ahead and stays. */
    private val hasGyro: Boolean = true,
) {
    /** our room -> camera, for the frame given to the last [update]. */
    val view = FloatArray(16)

    /** our room -> ARCore's room: ARCore's view times this is [view] while following ARCore. */
    val toAr = FloatArray(16).also { Matrix.setIdentityM(it, 0) }

    /** ARCore's view is followed right now (else the gyroscope's estimate is shown). */
    var following = false
        private set

    private var known = false

    // the gyroscope: the view at a reference moment, and the sensor's reading then
    private val refView = FloatArray(16)
    private val refGyro = FloatArray(9)
    private var hasRef = false
    /** Sensor reading of the frame last shown (to start from when ARCore stops being followed). */
    private val shownGyro = FloatArray(9)
    private var hasShownGyro = false

    // ARCore's previous frame, to tell real moves from jumps
    private val prevAr = FloatArray(16)
    private val prevArGyro = FloatArray(9)
    private var prevArHasGyro = false
    private var prevArTime = 0L
    private var hasPrevAr = false
    private var prevArSteady = false
    private val prevStep = FloatArray(3)
    private var prevStepDt = 0f
    private var hasPrevStep = false
    /** ARCore frames in a row that looked like real moves. */
    private var steadyFrames = 0

    @Volatile private var rebasePending = false

    // scratch (GL thread)
    private val a = FloatArray(16)
    private val b = FloatArray(16)
    private val c = FloatArray(16)
    private val d = FloatArray(16)
    private val t1 = FloatArray(16)
    private val t2 = FloatArray(16)
    private val pa = FloatArray(3)
    private val pb = FloatArray(3)

    /**
     * The phone's sensors were off for a while (the app was in the background): the rotation
     * sensor may count from a new direction now, and ARCore may have lost the room. Continue from
     * the view shown last, without a jump. Any thread.
     */
    fun rebase() {
        rebasePending = true
    }

    /**
     * Next frame. [gyro]: phone -> world rotation from the rotation sensor (row-major 3x3, world
     * Z up), null while it has not reported. [arView]: ARCore's view (its room -> camera, column
     * major 4x4) when ARCore tracks the phone, else null. [timeNs]: the camera picture's time.
     * Fills [view]; false while nothing tells where the camera looks yet.
     */
    fun update(gyro: FloatArray?, arView: FloatArray?, timeNs: Long): Boolean {
        if (rebasePending) {
            rebasePending = false
            following = false
            hasRef = false
            hasShownGyro = false
            hasPrevAr = false
            hasPrevStep = false
            steadyFrames = 0
        }

        // did ARCore see a real move since its last frame?
        var arSteady = false
        if (arView != null) {
            if (hasPrevAr && timeNs == prevArTime) {
                // the same camera picture again (the screen draws faster than the camera)
                arSteady = prevArSteady
            } else {
                if (hasPrevAr) {
                    arSteady = realMove(prevAr, arView, if (prevArHasGyro) prevArGyro else null, gyro, timeNs - prevArTime)
                }
                System.arraycopy(arView, 0, prevAr, 0, 16)
                prevArHasGyro = gyro != null
                if (gyro != null) System.arraycopy(gyro, 0, prevArGyro, 0, 9)
                prevArTime = timeNs
                hasPrevAr = true
                prevArSteady = arSteady
                steadyFrames = if (arSteady) steadyFrames + 1 else 0
            }
        } else {
            hasPrevAr = false
            hasPrevStep = false
            steadyFrames = 0
        }

        if (following) {
            if (arView != null && arSteady) {
                Matrix.multiplyMM(view, 0, arView, 0, toAr, 0)
                rememberShown(gyro)
                return true
            }
            // ARCore lost the room or jumped: the gyroscope goes on from the view shown last
            following = false
            if (hasShownGyro) {
                System.arraycopy(view, 0, refView, 0, 16)
                System.arraycopy(shownGyro, 0, refGyro, 0, 9)
                hasRef = true
            } else {
                hasRef = false
            }
        }

        if (!known) {
            when {
                gyro != null -> {
                    levelStart(gyro)
                    known = true
                }
                !hasGyro -> {
                    Matrix.setIdentityM(view, 0)
                    known = true
                }
                arView != null && steadyFrames >= STEADY_FRAMES -> {
                    // the sensor is slow to start: ARCore knows already
                    System.arraycopy(arView, 0, view, 0, 16)
                    Matrix.setIdentityM(toAr, 0)
                    following = true
                    known = true
                    rememberShown(null)
                    return true
                }
                else -> return false
            }
        } else if (gyro != null) {
            if (!hasRef) {
                System.arraycopy(view, 0, refView, 0, 16)
                System.arraycopy(gyro, 0, refGyro, 0, 9)
                hasRef = true
            }
            turnFrom(refGyro, gyro, a)
            Matrix.multiplyMM(view, 0, a, 0, refView, 0)
        }
        rememberShown(gyro)

        // ARCore is sure again: follow it from the view shown now
        if (arView != null && steadyFrames >= STEADY_FRAMES) {
            if (Matrix.invertM(b, 0, arView, 0)) {
                Matrix.multiplyMM(toAr, 0, b, 0, view, 0)
                following = true
            }
        }
        return true
    }

    private fun rememberShown(gyro: FloatArray?) {
        hasShownGyro = gyro != null
        if (gyro != null) System.arraycopy(gyro, 0, shownGyro, 0, 9)
    }

    /** First view: level with the floor, looking where the phone looks (the sensor's world is Z up). */
    private fun levelStart(gyro: FloatArray) {
        // our room (Y up) -> sensor world (Z up): (x, y, z) -> (x, -z, y)
        // view = camFromPhone * gyro^T * that
        Matrix.setIdentityM(a, 0)
        for (r in 0..2) {
            // phone coordinate r of our room's axes: row r of gyro^T is column r of gyro
            val gx = gyro[r] // sensor x
            val gy = gyro[3 + r] // sensor y
            val gz = gyro[6 + r] // sensor z
            a[r] = gx // our x -> sensor x
            a[4 + r] = gz // our y -> sensor z
            a[8 + r] = -gy // our z -> sensor -y
        }
        Matrix.multiplyMM(view, 0, camFromPhone, 0, a, 0)
        System.arraycopy(view, 0, refView, 0, 16)
        System.arraycopy(gyro, 0, refGyro, 0, 9)
        hasRef = true
    }

    /** How the camera turned from sensor reading [then] to [now]: camera then -> camera now. */
    private fun turnFrom(then: FloatArray, now: FloatArray, out: FloatArray) {
        gyroTurn(then, now, t1)
        // phone axes -> camera axes on both sides: K * D * K^T
        Matrix.multiplyMM(t2, 0, camFromPhone, 0, t1, 0)
        Matrix.transposeM(t1, 0, camFromPhone, 0)
        Matrix.multiplyMM(out, 0, t2, 0, t1, 0)
    }

    /**
     * Could the phone have moved from ARCore view [v0] to [v1] in [dtNs]? Not if it went faster
     * than a hand moves a phone, changed speed in a jolt, or turned differently from what the
     * gyroscope felt.
     */
    private fun realMove(v0: FloatArray, v1: FloatArray, g0: FloatArray?, g1: FloatArray?, dtNs: Long): Boolean {
        val dt = (dtNs / 1e9f).coerceIn(0.005f, 0.5f)
        cameraPosition(v0, pa)
        cameraPosition(v1, pb)
        val sx = pb[0] - pa[0]
        val sy = pb[1] - pa[1]
        val sz = pb[2] - pa[2]
        var ok = sqrt(sx * sx + sy * sy + sz * sz) <= MAX_SPEED * dt + STEP_SLACK
        if (ok && hasPrevStep) {
            val k = dt / prevStepDt
            val jx = sx - prevStep[0] * k
            val jy = sy - prevStep[1] * k
            val jz = sz - prevStep[2] * k
            ok = sqrt(jx * jx + jy * jy + jz * jz) <= JOLT_SLACK + MAX_ACCEL * dt * dt
        }
        if (ok && g0 != null && g1 != null) {
            // the turn ARCore saw (camera then -> camera now = R1 * R0^T) and the one the
            // gyroscope felt; what is left of the first after undoing the second
            turnBetween(v1, v0, c)
            turnFrom(g0, g1, a)
            Matrix.transposeM(b, 0, a, 0)
            Matrix.multiplyMM(d, 0, b, 0, c, 0)
            ok = angleOf(d) <= TURN_SLACK_DEG + TURN_SHARE * maxOf(angleOf(a), angleOf(c))
        }
        if (ok) {
            prevStep[0] = sx
            prevStep[1] = sy
            prevStep[2] = sz
            prevStepDt = dt
            hasPrevStep = true
        } else {
            hasPrevStep = false
        }
        return ok
    }

    /** Rotation part of [v1] * [v0]^T (views: camera 0 -> camera 1) into [out]. */
    private fun turnBetween(v1: FloatArray, v0: FloatArray, out: FloatArray) {
        Matrix.setIdentityM(out, 0)
        for (col in 0..2) for (row in 0..2) {
            var s = 0f
            // (v0^T)[k][col] = v0[col][k], at column-major index k * 4 + col
            for (k in 0..2) s += v1[k * 4 + row] * v0[k * 4 + col]
            out[col * 4 + row] = s
        }
    }

    companion object {
        /** Back camera: its axes are the phone's (x right, y up, looking out of the back along -z). */
        val BACK_AXES = FloatArray(16).also { Matrix.setIdentityM(it, 0) }
        /** Selfie camera: looks out of the screen, so its right is the phone's left. */
        val FRONT_AXES = FloatArray(16).also {
            Matrix.setIdentityM(it, 0)
            it[0] = -1f
            it[10] = -1f
        }

        /** ARCore frames in a row that must look like real moves before ARCore is followed again. */
        const val STEADY_FRAMES = 6
        /** Faster than this (metres a second) a phone in the hand does not move: a jump. */
        const val MAX_SPEED = 2.5f
        const val STEP_SLACK = 0.015f
        /** Sudden change of speed allowed between frames (metres), and acceleration (m/s²). */
        const val JOLT_SLACK = 0.02f
        const val MAX_ACCEL = 20f
        /** ARCore's turn may differ this much from the gyroscope's (degrees, plus a share of it). */
        const val TURN_SLACK_DEG = 4f
        const val TURN_SHARE = 0.35f

        /**
         * How the phone turned between two rotation sensor readings (phone -> world, row-major
         * 3x3), as a matrix (column-major 4x4) that takes phone coordinates then to phone
         * coordinates now: D = now^T * then.
         */
        fun gyroTurn(then: FloatArray, now: FloatArray, out: FloatArray) {
            Matrix.setIdentityM(out, 0)
            for (r in 0..2) for (c in 0..2) {
                var v = 0f
                for (k in 0..2) v += now[k * 3 + r] * then[k * 3 + c]
                out[c * 4 + r] = v
            }
        }

        /** Where a view matrix's camera is: -R^T * t. */
        fun cameraPosition(v: FloatArray, out: FloatArray) {
            for (i in 0..2) out[i] = -(v[i * 4] * v[12] + v[i * 4 + 1] * v[13] + v[i * 4 + 2] * v[14])
        }

        /** Angle (degrees) of the rotation part of a column-major 4x4 matrix. */
        fun angleOf(m: FloatArray): Float {
            val c = ((m[0] + m[5] + m[10] - 1f) / 2f).coerceIn(-1f, 1f)
            return Math.toDegrees(acos(c).toDouble()).toFloat()
        }
    }
}
