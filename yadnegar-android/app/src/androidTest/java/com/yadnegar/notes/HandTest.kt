package com.yadnegar.notes

import android.graphics.BitmapFactory
import android.os.SystemClock
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.yadnegar.notes.ar.HandMath
import com.yadnegar.notes.ar.HandTracker
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs
import kotlin.math.tan

/**
 * Real hands in AR: placing a hand seen on the screen at its distance, and finding real hands in
 * real photos (Google MediaPipe's own test pictures) with the hand finder the app ships.
 */
@RunWith(AndroidJUnit4::class)
class HandTest {

    @Test
    fun handMath_placesAHandAtItsDistance_whateverSizeTheFinderGuesses() {
        val adult = HandShapes.open()
        // a lens like a phone's, its middle a little off the screen's middle
        val proj = FloatArray(16).apply {
            this[0] = 2.9f; this[5] = 1.31f; this[8] = 0.02f; this[9] = -0.03f
            this[10] = -1f; this[11] = -1f; this[14] = -0.1f
        }
        val screen = FloatArray(HandTracker.JOINTS * 2)
        val eye = FloatArray(HandTracker.JOINTS * 3)
        for (d in floatArrayOf(0.25f, 0.5f, 1f)) {
            // where an adult hand, its middle d metres away and a little to the right, is seen
            for (i in 0 until HandTracker.JOINTS) {
                val x = adult[i * 3] + 0.03f
                val y = -adult[i * 3 + 1] - 0.02f
                val dist = d + adult[i * 3 + 2]
                screen[i * 2] = proj[0] * x / dist - proj[8]
                screen[i * 2 + 1] = proj[5] * y / dist - proj[9]
            }
            // the hand finder's guess of the hand's size is often 20-30 % off: it does not matter
            for (guess in floatArrayOf(0.7f, 1f, 1.3f)) {
                val shape = FloatArray(adult.size) { adult[it] * guess }
                val depth = HandMath.place(screen, shape, proj, eye)
                assertNotNull("placed at $d (size guess $guess)", depth)
                assertEquals("distance $d (size guess $guess)", d, depth!!, d * 0.01f)
                // every joint lies exactly on its screen point
                for (i in 0 until HandTracker.JOINTS) {
                    val z = -eye[i * 3 + 2]
                    assertEquals(screen[i * 2], proj[0] * eye[i * 3] / z - proj[8], 1e-4f)
                    assertEquals(screen[i * 2 + 1], proj[5] * eye[i * 3 + 1] / z - proj[9], 1e-4f)
                }
            }
        }
    }

    @Test
    fun handFinder_findsBothHandsInARealPhoto_andPutsThemAtHandDistance() {
        val test = InstrumentationRegistry.getInstrumentation().context
        val app = InstrumentationRegistry.getInstrumentation().targetContext
        val bmp = test.assets.open("hands/right_hands.jpg").use { BitmapFactory.decodeStream(it) }
        val w = bmp.width
        val h = bmp.height
        val buf = ByteBuffer.allocateDirect(w * h * 4).order(ByteOrder.nativeOrder())
        bmp.copyPixelsToBuffer(buf)
        // the app reads pictures from the GL screen: rows from the bottom
        val row = w * 4
        val a = ByteArray(row)
        val b = ByteArray(row)
        for (y in 0 until h / 2) {
            buf.position(y * row); buf.get(a)
            buf.position((h - 1 - y) * row); buf.get(b)
            buf.position(y * row); buf.put(b)
            buf.position((h - 1 - y) * row); buf.put(a)
        }
        buf.rewind()
        // a phone-like lens: 66 degrees across the long side
        val f = (maxOf(w, h) / 2f) / tan(Math.toRadians(33.0)).toFloat()
        val proj = FloatArray(16).apply { this[0] = 2f * f / w; this[5] = 2f * f / h; this[10] = -1f; this[11] = -1f }
        val room = FloatArray(16).apply { this[0] = 1f; this[5] = 1f; this[10] = 1f; this[15] = 1f }

        val tracker = HandTracker(app)
        try {
            tracker.submit(buf, w, h, proj, room, SystemClock.uptimeMillis())
            // a phone needs a few dozen milliseconds; an emulator without hardware acceleration minutes
            val end = SystemClock.uptimeMillis() + 600_000
            while ((tracker.looked == 0 || !tracker.idle) && tracker.available && SystemClock.uptimeMillis() < end) {
                Thread.sleep(100)
            }
            assertTrue("the hand finder runs on this phone", tracker.available)
            assertEquals("looked at the photo (${tracker.lastMs} ms)", 1, tracker.looked)
            val hands = tracker.hands
            assertEquals("both hands found", 2, hands.size)
            val sides = hands.map { j ->
                // camera space = room here: the palm's middle, in front of the camera
                var x = 0f
                var z = 0f
                for (i in intArrayOf(0, 5, 9, 13, 17)) {
                    x += j[i * 3]
                    z += j[i * 3 + 2]
                }
                x /= 5f
                z /= 5f
                assertTrue("in front of the camera at hand distance (${-z} m)", -z in 0.08f..0.8f)
                x / -z
            }.sorted()
            assertTrue("one hand on each side ($sides)", sides[0] < 0f && sides[1] > 0f)
        } finally {
            tracker.close()
        }
    }
}

/** Hand shapes for tests, in the hand finder's axes (x right, y down, z away, metres, around the middle). */
object HandShapes {
    /** An open adult hand, palm to the camera, fingers up. */
    fun open(): FloatArray = adult(
        floatArrayOf(
            0f, 0.05f, 0.01f,
            -0.025f, 0.035f, 0.005f, -0.045f, 0.012f, -0.002f, -0.06f, -0.008f, -0.008f, -0.07f, -0.028f, -0.012f,
            -0.022f, -0.035f, 0f, -0.026f, -0.075f, -0.003f, -0.028f, -0.099f, -0.004f, -0.03f, -0.119f, -0.004f,
            -0.002f, -0.038f, 0f, -0.002f, -0.082f, -0.003f, -0.002f, -0.11f, -0.004f, -0.002f, -0.133f, -0.004f,
            0.017f, -0.034f, 0f, 0.02f, -0.075f, -0.003f, 0.022f, -0.101f, -0.004f, 0.024f, -0.122f, -0.004f,
            0.033f, -0.027f, 0.002f, 0.04f, -0.058f, 0f, 0.044f, -0.077f, -0.001f, 0.047f, -0.096f, -0.001f,
        ),
    )

    /** A hand reaching to hold something: fingers bent towards the camera. */
    fun cupped(): FloatArray = adult(
        floatArrayOf(
            0f, 0.05f, 0.01f,
            -0.028f, 0.035f, 0f, -0.048f, 0.015f, -0.015f, -0.058f, -0.002f, -0.03f, -0.062f, -0.015f, -0.045f,
            -0.022f, -0.035f, 0f, -0.026f, -0.068f, -0.022f, -0.027f, -0.08f, -0.045f, -0.027f, -0.083f, -0.062f,
            -0.002f, -0.038f, 0f, -0.002f, -0.074f, -0.024f, -0.002f, -0.087f, -0.049f, -0.002f, -0.09f, -0.068f,
            0.017f, -0.034f, 0f, 0.02f, -0.068f, -0.022f, 0.021f, -0.08f, -0.045f, 0.022f, -0.083f, -0.062f,
            0.033f, -0.027f, 0.002f, 0.04f, -0.054f, -0.018f, 0.043f, -0.064f, -0.036f, 0.044f, -0.067f, -0.05f,
        ),
    )

    /** Moved to its middle and scaled to an average adult hand. */
    private fun adult(s: FloatArray): FloatArray {
        val n = s.size / 3
        for (c in 0..2) {
            var m = 0f
            for (i in 0 until n) m += s[i * 3 + c]
            m /= n
            for (i in 0 until n) s[i * 3 + c] -= m
        }
        val k = HandMath.adultScale(s)!!.toFloat()
        for (i in s.indices) s[i] *= k
        assertTrue(abs(HandMath.adultScale(s)!! - 1.0) < 1e-3)
        return s
    }
}
