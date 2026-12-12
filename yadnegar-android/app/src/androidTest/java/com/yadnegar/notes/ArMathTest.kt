package com.yadnegar.notes

import android.opengl.Matrix
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.yadnegar.notes.ar.SteadyView
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin

/**
 * The sums that keep an AR drawing in its place in the room: a small shake moves it only as much
 * as the phone moved, and ARCore's jumps and lost moments never move it.
 */
@RunWith(AndroidJUnit4::class)
class ArMathTest {

    /** Phone (row-major 3x3, phone -> world, Z up) held upright, turned [yaw] degrees left, tilted [pitch] up. */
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

    /**
     * ARCore's view of a back camera on a phone turned like [sensor] (the rotation sensor's
     * reading), standing at [x], [y], [z] in ARCore's room. ARCore's room is Y up and turned
     * [roomYaw] degrees from the sensor's idea of north.
     */
    private fun arView(sensor: FloatArray, x: Float, y: Float, z: Float, roomYaw: Float = 40f): FloatArray {
        // sensor world (Z up) -> Y up: (x, y, z) -> (x, z, -y), then turned about up
        val q = floatArrayOf(1f, 0f, 0f, 0f, 0f, 1f, 0f, -1f, 0f)
        val a = Math.toRadians(roomYaw.toDouble())
        val yaw = floatArrayOf(
            cos(a).toFloat(), 0f, sin(a).toFloat(),
            0f, 1f, 0f,
            -sin(a).toFloat(), 0f, cos(a).toFloat(),
        )
        val r = mul(yaw, mul(q, sensor)) // phone -> ARCore's room
        val pose = FloatArray(16)
        Matrix.setIdentityM(pose, 0)
        for (row in 0..2) for (c in 0..2) pose[c * 4 + row] = r[row * 3 + c]
        pose[12] = x; pose[13] = y; pose[14] = z
        val v = FloatArray(16)
        Matrix.invertM(v, 0, pose, 0)
        return v
    }

    /** Where world point [w] is seen by the camera of [s]. */
    private fun seen(s: SteadyView, w: FloatArray) = apply(s.view, w[0], w[1], w[2])

    /** The world point [d] metres straight ahead of the camera of [s] right now. */
    private fun ahead(s: SteadyView, d: Float = 1f): FloatArray {
        val inv = FloatArray(16)
        Matrix.invertM(inv, 0, s.view, 0)
        return apply(inv, 0f, 0f, -d)
    }

    private fun assertNear(what: String, want: FloatArray, got: FloatArray, tol: Float = 1e-3f) {
        for (i in 0..2) assertEquals("$what [$i]: ${got.toList()}", want[i], got[i], tol)
    }

    private fun dist(a: FloatArray, b: FloatArray): Float {
        val x = a[0] - b[0]
        val y = a[1] - b[1]
        val z = a[2] - b[2]
        return kotlin.math.sqrt(x * x + y * y + z * z)
    }

    private val frameNs = 33_333_333L

    @Test
    fun gyroTurn_phoneTurnedLeft_thingsAheadMoveRight() {
        val out = FloatArray(16)
        SteadyView.gyroTurn(phone(37f, 12f), phone(37f, 12f), out)
        for (i in 0 until 16) assertEquals(if (i % 5 == 0) 1f else 0f, out[i], 1e-5f)
        SteadyView.gyroTurn(phone(0f), phone(30f), out)
        assertNear("turned left", floatArrayOf(0.5f, 0f, -0.8660f), apply(out, 0f, 0f, -1f), 1e-4f)
        SteadyView.gyroTurn(phone(0f), phone(0f, 20f), out)
        assertNear("tilted up", floatArrayOf(0f, -0.3420f, -0.9397f), apply(out, 0f, 0f, -1f), 1e-4f)
    }

    @Test
    fun gyroOnly_startsLevel_andTheDrawingStaysInTheRoom() {
        val s = SteadyView(SteadyView.BACK_AXES)
        assertFalse("nothing known before the sensor reports", s.update(null, null, 0L))
        assertTrue(s.update(phone(25f), null, 0L))
        // up on the screen is up in the room, and straight ahead is level
        val inv = FloatArray(16)
        Matrix.invertM(inv, 0, s.view, 0)
        val up = apply(inv, 0f, 1f, 0f)
        val origin = apply(inv, 0f, 0f, 0f)
        assertNear("screen up is room up", floatArrayOf(0f, 1f, 0f), floatArrayOf(up[0] - origin[0], up[1] - origin[1], up[2] - origin[2]))
        val w = ahead(s)
        assertEquals("level", 0f, w[1], 1e-4f)

        // a small shake: the drawing moves just as little
        s.update(phone(25.3f, -0.2f), null, 0L)
        val shaken = seen(s, w)
        assertTrue("moved a little: ${shaken.toList()}", abs(shaken[0]) < 0.01f && abs(shaken[1]) < 0.01f)
        // turned far to the left: the drawing is off to the right, out of the picture
        s.update(phone(25f + 60f), null, 0L)
        assertNear("60 degrees to the right", floatArrayOf(0.8660f, 0f, -0.5f), seen(s, w))
        // and back again: exactly where it was
        s.update(phone(25f), null, 0L)
        assertNear("back in place", floatArrayOf(0f, 0f, -1f), seen(s, w))
    }

    @Test
    fun gyroOnly_selfieCamera() {
        val s = SteadyView(SteadyView.FRONT_AXES)
        s.update(phone(0f), null, 0L)
        val w = ahead(s)
        // the selfie camera looks out of the screen: towards the south when the phone looks north
        assertEquals(0f, w[1], 1e-4f)
        s.update(phone(30f), null, 0L)
        // turned left, the selfie camera turned to its own left: things ahead move right
        assertNear("selfie camera turned", floatArrayOf(0.5f, 0f, -0.8660f), seen(s, w))
    }

    @Test
    fun gyroOnly_sensorRestartedFromAnotherDirection_noJump() {
        val s = SteadyView(SteadyView.BACK_AXES)
        s.update(phone(10f), null, 0L)
        val w = ahead(s)
        s.update(phone(14f), null, 0L)
        val before = seen(s, w)
        // the app was in the background; the sensor now counts from another direction
        s.rebase()
        s.update(phone(14f + 50f, 3f), null, 0L)
        assertNear("no jump", before, seen(s, w))
        // turning from there is followed as usual
        s.update(phone(14f + 50f + 26f, 3f), null, 0L)
        assertNear("turned 30 degrees", floatArrayOf(0.5f, 0f, -0.8660f), seen(s, w), 2e-2f)
    }

    @Test
    fun arCore_isFollowed_butItsJumpsNeverMoveTheDrawing() {
        val s = SteadyView(SteadyView.BACK_AXES)
        val g = phone(0f)
        var t = 0L
        var x = 0f
        // the camera's right in ARCore's room (turned 40 degrees from the sensor's)
        val rx = cos(Math.toRadians(40.0)).toFloat()
        val rz = -sin(Math.toRadians(40.0)).toFloat()
        fun frame(jump: Float = 0f) {
            t += frameNs
            x += 0.01f // the phone moves 1 cm a frame to the right (0.3 m/s)
            s.update(g, arView(g, (x + jump) * rx, 1.4f, (x + jump) * rz), t)
        }
        frame()
        assertFalse("not sure about ARCore after one frame", s.following)
        repeat(SteadyView.STEADY_FRAMES + 2) { frame() }
        assertTrue("ARCore followed", s.following)
        val w = ahead(s)
        val a = seen(s, w)
        repeat(5) { frame() }
        val b = seen(s, w)
        // the camera moved 5 cm right: the point 5 cm more to the left
        assertNear("walking is followed", floatArrayOf(a[0] - 0.05f, a[1], a[2]), b)

        // ARCore jumps 40 cm and goes on from there
        var last = b
        frame(jump = 0.4f)
        assertFalse("the jump is not followed", s.following)
        assertTrue("the drawing did not jump", dist(last, seen(s, w)) < 0.005f)
        last = seen(s, w)
        repeat(SteadyView.STEADY_FRAMES + 6) {
            frame(jump = 0.4f)
            val now = seen(s, w)
            assertTrue("never jumps: ${now.toList()} after ${last.toList()}", dist(last, now) < 0.015f)
            last = now
        }
        assertTrue("ARCore is followed again once it is steady", s.following)
        val c = seen(s, w)
        repeat(5) { frame(jump = 0.4f) }
        assertNear("walking is followed again", floatArrayOf(c[0] - 0.05f, c[1], c[2]), seen(s, w))
    }

    @Test
    fun arCore_lost_theGyroscopeTurnsTheView_andNothingJumpsWhenItIsBack() {
        val s = SteadyView(SteadyView.BACK_AXES)
        var t = 0L
        repeat(SteadyView.STEADY_FRAMES + 3) {
            t += frameNs
            s.update(phone(0f), arView(phone(0f), 0f, 1.4f, 0f), t)
        }
        assertTrue(s.following)
        val w = ahead(s)
        // lost (dark, a shake): the phone turns 30 degrees left meanwhile
        for (i in 1..10) {
            t += frameNs
            s.update(phone(i * 3f), null, t)
        }
        assertFalse(s.following)
        assertNear("turning still followed", floatArrayOf(0.5f, 0f, -0.8660f), seen(s, w))
        // ARCore finds the room again, but thinks the phone is 25 cm further and at another height
        val before = seen(s, w)
        var last = before
        repeat(SteadyView.STEADY_FRAMES + 4) {
            t += frameNs
            s.update(phone(30f), arView(phone(30f), 0.25f, 1.1f, 0f), t)
            val now = seen(s, w)
            assertTrue("no jump", dist(last, now) < 1e-3f)
            last = now
        }
        assertTrue("followed again", s.following)
        assertNear("the drawing is where it was", before, seen(s, w))
    }

    @Test
    fun arCore_turningOtherwiseThanThePhone_isNotFollowed() {
        val s = SteadyView(SteadyView.BACK_AXES)
        var t = 0L
        repeat(SteadyView.STEADY_FRAMES + 3) {
            t += frameNs
            s.update(phone(0f), arView(phone(0f), 0f, 1.4f, 0f), t)
        }
        val w = ahead(s)
        // ARCore suddenly sees a 25 degree turn the gyroscope did not feel
        t += frameNs
        s.update(phone(0f), arView(phone(25f), 0f, 1.4f, 0f), t)
        assertFalse(s.following)
        assertNear("not turned", floatArrayOf(0f, 0f, -1f), seen(s, w))
        // a real turn (both agree) is followed, a quick one too
        repeat(SteadyView.STEADY_FRAMES + 2) {
            t += frameNs
            s.update(phone(0f), arView(phone(25f), 0f, 1.4f, 0f), t)
        }
        assertTrue(s.following)
        val a = seen(s, w)
        for (i in 1..6) {
            t += frameNs
            s.update(phone(i * 5f), arView(phone(25f + i * 5f), 0f, 1.4f, 0f), t)
            assertTrue("quick turn followed ($i)", s.following)
        }
        // 30 degrees more to the left: the point turned 30 degrees to the right
        val c = cos(Math.toRadians(30.0)).toFloat()
        val sn = sin(Math.toRadians(30.0)).toFloat()
        assertNear("turned", floatArrayOf(a[0] * c - a[2] * sn, a[1], a[0] * sn + a[2] * c), seen(s, w))
    }

    @Test
    fun arCore_samePictureTwice_andAShakingHand_stayFollowed() {
        val s = SteadyView(SteadyView.BACK_AXES)
        var t = 0L
        repeat(SteadyView.STEADY_FRAMES + 3) {
            t += frameNs
            s.update(phone(0f), arView(phone(0f), 0f, 1.4f, 0f), t)
        }
        assertTrue(s.following)
        for (i in 0 until 60) {
            // the screen sometimes draws before the camera has a new picture
            if (i % 3 != 2) t += frameNs
            // a hand: a few millimetres and a few tenths of a degree, back and forth
            val yaw = if (i % 2 == 0) 0.4f else -0.3f
            val pitch = if (i % 3 == 0) 0.3f else -0.2f
            val dx = if (i % 2 == 0) 0.003f else -0.002f
            s.update(phone(yaw, pitch), arView(phone(yaw, pitch), dx, 1.4f, 0.001f * (i % 4)), t)
            assertTrue("a shaking hand is a real move ($i)", s.following)
        }
    }
}
