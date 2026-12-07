package com.yadnegar.notes.ar

import android.graphics.Color
import android.opengl.GLES20
import com.google.ar.core.Anchor
import kotlin.math.min
import kotlin.math.sqrt

/**
 * One line drawn in the air. Points are stored relative to an ARCore [Anchor],
 * so the line stays glued to the same spot in the room while you walk around it.
 */
class ArStroke(
    val anchor: Anchor,
    val color: Int,
    val style: DoodleStyle,
    /** Half of the line thickness, in metres. */
    val halfWidth: Float,
) {
    val points = ArrayList<FloatArray>()
    private val lengths = ArrayList<Float>()

    var vbo = 0
    var vertexCount = 0
    var dirty = true

    fun add(p: FloatArray) {
        val prev = points.lastOrNull()
        lengths.add(if (prev == null) 0f else lengths.last() + dist(prev, p))
        points.add(p)
        dirty = true
    }

    fun last(): FloatArray? = points.lastOrNull()

    /** Builds the ribbon: 2 vertices per point, 12 floats per vertex. */
    fun vertices(): FloatArray {
        val n = points.size
        val out = FloatArray(n * 2 * FLOATS)
        val r = Color.red(color) / 255f
        val g = Color.green(color) / 255f
        val b = Color.blue(color) / 255f
        val hsv = FloatArray(3)
        var o = 0
        for (i in 0 until n) {
            val p = points[i]
            val a = points[maxOf(i - 1, 0)]
            val c = points[min(i + 1, n - 1)]
            var tx = c[0] - a[0]
            var ty = c[1] - a[1]
            var tz = c[2] - a[2]
            val len = sqrt(tx * tx + ty * ty + tz * tz)
            if (len > 1e-6f) {
                tx /= len; ty /= len; tz /= len
            } else {
                tx = 1f; ty = 0f; tz = 0f
            }
            // gentle taper at both ends of the line
            val taper = min(1f, min((i + 1) / 4f, (n - i) / 4f))
            val w = 0.35f + 0.65f * taper

            var cr = r
            var cg = g
            var cb = b
            if (style == DoodleStyle.RAINBOW) {
                hsv[0] = (lengths[i] * 900f) % 360f
                hsv[1] = 0.85f
                hsv[2] = 1f
                val rc = Color.HSVToColor(hsv)
                cr = Color.red(rc) / 255f
                cg = Color.green(rc) / 255f
                cb = Color.blue(rc) / 255f
            }
            for (side in SIDES) {
                out[o++] = p[0]; out[o++] = p[1]; out[o++] = p[2]
                out[o++] = tx; out[o++] = ty; out[o++] = tz
                out[o++] = side
                out[o++] = w
                out[o++] = cr; out[o++] = cg; out[o++] = cb; out[o++] = 1f
            }
        }
        return out
    }

    fun release() {
        try {
            anchor.detach()
        } catch (_: Exception) {
        }
        if (vbo != 0) {
            GLES20.glDeleteBuffers(1, intArrayOf(vbo), 0)
            vbo = 0
        }
    }

    companion object {
        const val FLOATS = 12
        private val SIDES = floatArrayOf(-1f, 1f)

        fun dist(a: FloatArray, b: FloatArray): Float {
            val dx = a[0] - b[0]
            val dy = a[1] - b[1]
            val dz = a[2] - b[2]
            return sqrt(dx * dx + dy * dy + dz * dz)
        }
    }
}
