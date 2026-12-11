package com.yadnegar.notes

import androidx.test.ext.junit.runners.AndroidJUnit4
import com.google.ar.core.Pose
import com.yadnegar.notes.ar.ArCoreEngine
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import kotlin.math.cos
import kotlin.math.sin

/** The sums behind keeping an ARCore drawing in place while the phone shakes. */
@RunWith(AndroidJUnit4::class)
class ArMathTest {

    /** Phone (row-major 3x3, phone -> world) held upright, turned [yaw] degrees left, tilted [pitch] up. */
    private fun phone(yaw: Float, pitch: Float = 0f): FloatArray {
        val base = floatArrayOf(1f, 0f, 0f, 0f, 0f, -1f, 0f, 1f, 0f)
        val p = Math.toRadians(pitch.toDouble())
        val tilt = floatArrayOf(
            1f, 0f, 0f,
            0f, cos(p).toFloat(), -sin(p).toFloat(),
            0f, sin(p).toFloat(), cos(p).toFloat(),
        )
        val y = Math.toRadians(yaw.toDouble())
        val turn = floatArrayOf(
            cos(y).toFloat(), -sin(y).toFloat(), 0f,
            sin(y).toFloat(), cos(y).toFloat(), 0f,
            0f, 0f, 1f,
        )
        return mul(turn, mul(base, tilt))
    }

    private fun mul(a: FloatArray, b: FloatArray) = FloatArray(9) { i ->
        val r = i / 3
        val c = i % 3
        a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]
    }

    private fun apply(m: FloatArray, x: Float, y: Float, z: Float) = floatArrayOf(
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14],
    )

    @Test
    fun gyroTurn_noTurnIsNoChange() {
        val out = FloatArray(16)
        val s = phone(37f, 12f)
        ArCoreEngine.gyroTurn(s, s, out)
        for (i in 0 until 16) assertEquals(if (i % 5 == 0) 1f else 0f, out[i], 1e-5f)
    }

    @Test
    fun gyroTurn_phoneTurnedLeft_thingsAheadMoveRight() {
        val out = FloatArray(16)
        ArCoreEngine.gyroTurn(phone(0f), phone(30f), out)
        // straight ahead before (camera looks along -Z)...
        val p = apply(out, 0f, 0f, -1f)
        // ...is 30 degrees to the right now
        assertEquals(0.5f, p[0], 1e-4f)
        assertEquals(0f, p[1], 1e-4f)
        assertEquals(-0.8660f, p[2], 1e-4f)
        // tilting the phone up moves things ahead down
        ArCoreEngine.gyroTurn(phone(0f), phone(0f, 20f), out)
        val q = apply(out, 0f, 0f, -1f)
        assertEquals(0f, q[0], 1e-4f)
        assertEquals(-0.3420f, q[1], 1e-4f)
        assertEquals(-0.9397f, q[2], 1e-4f)
    }

    @Test
    fun poseOf_keepsTheWholeTransform() {
        val angles = listOf(0f, 35f, 120f, 179f, 181f, 270f, 359f)
        for (yaw in angles) for (pitch in listOf(-80f, -20f, 0f, 45f, 89f)) {
            // a camera-to-world style matrix with a translation, column-major
            val r = phone(yaw, pitch)
            val m = FloatArray(16)
            for (row in 0..2) for (c in 0..2) m[c * 4 + row] = r[row * 3 + c]
            m[12] = 0.3f; m[13] = -1.2f; m[14] = 2.5f; m[15] = 1f
            val back = FloatArray(16)
            ArCoreEngine.poseOf(m).toMatrix(back, 0)
            for (i in 0 until 16) assertEquals("yaw $yaw pitch $pitch [$i]", m[i], back[i], 1e-4f)
        }
        // and the quaternion matches ARCore's own for the same pose
        val pose = Pose(floatArrayOf(1f, 2f, 3f), floatArrayOf(0.1825742f, 0.3651484f, 0.5477226f, 0.7302967f))
        val m = FloatArray(16)
        pose.toMatrix(m, 0)
        val q = ArCoreEngine.quaternionOf(m)
        val want = floatArrayOf(pose.qx(), pose.qy(), pose.qz(), pose.qw())
        val sign = if (q[3] * want[3] < 0f) -1f else 1f
        for (i in 0..3) assertEquals(want[i], q[i] * sign, 1e-5f)
    }
}
