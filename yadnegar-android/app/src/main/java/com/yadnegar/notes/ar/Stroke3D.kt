package com.yadnegar.notes.ar

import android.graphics.Color
import android.os.SystemClock
import com.google.ar.core.Anchor
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * One piece of a line drawn in the air, shown as a solid 3D tube with rounded ends.
 *
 * Points are in the coordinates of [anchor] (full ARCore mode) or of the room (simple mode).
 * Long lines are split into several pieces of the same [group] so each mesh stays small.
 */
class Stroke3D(
    val group: Int,
    val anchor: Anchor?,
    val color: Int,
    val style: DoodleStyle,
    /** Tube radius, in the drawing's own units (metres before any pinch-zoom). */
    val radius: Float,
    /** Length drawn by the earlier pieces of the same line (keeps rainbow colours continuous). */
    lengthOffset: Float = 0f,
) {
    private var pts = FloatArray(64 * 3)
    private var lens = FloatArray(64)

    var count = 0
        private set
    var length = lengthOffset
        private set
    val startedAt = SystemClock.uptimeMillis()

    /** Sum of all points, for the centre of the drawing. */
    val sum = FloatArray(3)

    // GL state, touched only on the GL thread
    var vbo = 0
    var ringCount = 0
    var dirty = true

    val isFull: Boolean get() = count >= MAX_POINTS

    fun x(i: Int) = pts[i * 3]
    fun y(i: Int) = pts[i * 3 + 1]
    fun z(i: Int) = pts[i * 3 + 2]

    fun add(x: Float, y: Float, z: Float) {
        if (count == lens.size) {
            pts = pts.copyOf(pts.size * 2)
            lens = lens.copyOf(lens.size * 2)
        }
        if (count > 0) {
            val i = (count - 1) * 3
            val dx = x - pts[i]
            val dy = y - pts[i + 1]
            val dz = z - pts[i + 2]
            length += sqrt(dx * dx + dy * dy + dz * dz)
        }
        val o = count * 3
        pts[o] = x
        pts[o + 1] = y
        pts[o + 2] = z
        lens[count] = length
        count++
        sum[0] += x
        sum[1] += y
        sum[2] += z
        dirty = true
    }

    /**
     * Adds a point if it is at least [minStep] from the last one, filling gaps longer than
     * [maxStep] so fast moves stay smooth. Returns true when something was added.
     */
    fun extendTo(x: Float, y: Float, z: Float, minStep: Float, maxStep: Float): Boolean {
        if (count == 0) {
            add(x, y, z)
            return true
        }
        val i = (count - 1) * 3
        val lx = pts[i]
        val ly = pts[i + 1]
        val lz = pts[i + 2]
        val dx = x - lx
        val dy = y - ly
        val dz = z - lz
        val d = sqrt(dx * dx + dy * dy + dz * dz)
        if (d < minStep) return false
        val steps = min((d / maxStep).toInt(), 64)
        for (k in 1..steps) {
            if (isFull) return true
            val f = k / (steps + 1f)
            add(lx + dx * f, ly + dy * f, lz + dz * f)
        }
        if (!isFull) add(x, y, z)
        return true
    }

    /**
     * Builds the tube: rings of [SIDES] vertices around every point plus a half-sphere cap at
     * each end. Each vertex is centre (3), outward normal (3) and colour (3); the shader puts it
     * at `centre + normal * radius`, so the thickness can change without rebuilding.
     */
    fun buildMesh(): FloatArray {
        val n = count
        val rings = n + 2 * CAP
        ringCount = rings
        val out = FloatArray(rings * SIDES * FLOATS)
        if (n == 0) return out

        val tan = FloatArray(n * 3)
        val nor = FloatArray(n * 3)
        val bin = FloatArray(n * 3)

        // tangents (central differences)
        var px = 1f
        var py = 0f
        var pz = 0f
        for (i in 0 until n) {
            val a = maxOf(i - 1, 0) * 3
            val c = min(i + 1, n - 1) * 3
            var tx = pts[c] - pts[a]
            var ty = pts[c + 1] - pts[a + 1]
            var tz = pts[c + 2] - pts[a + 2]
            val len = sqrt(tx * tx + ty * ty + tz * tz)
            if (len > 1e-7f) {
                tx /= len; ty /= len; tz /= len
            } else {
                tx = px; ty = py; tz = pz
            }
            tan[i * 3] = tx; tan[i * 3 + 1] = ty; tan[i * 3 + 2] = tz
            px = tx; py = ty; pz = tz
        }

        // rotation-minimising frames, so the tube does not twist
        for (i in 0 until n) {
            val o = i * 3
            val tx = tan[o]
            val ty = tan[o + 1]
            val tz = tan[o + 2]
            var nx: Float
            var ny: Float
            var nz: Float
            if (i == 0) {
                // any direction perpendicular to the first tangent
                if (abs(tx) < 0.9f) { nx = 1f; ny = 0f; nz = 0f } else { nx = 0f; ny = 1f; nz = 0f }
            } else {
                nx = nor[o - 3]; ny = nor[o - 2]; nz = nor[o - 1]
            }
            var dot = nx * tx + ny * ty + nz * tz
            nx -= tx * dot; ny -= ty * dot; nz -= tz * dot
            var len = sqrt(nx * nx + ny * ny + nz * nz)
            if (len < 1e-4f) {
                if (abs(tx) < 0.9f) { nx = 1f; ny = 0f; nz = 0f } else { nx = 0f; ny = 1f; nz = 0f }
                dot = nx * tx + ny * ty + nz * tz
                nx -= tx * dot; ny -= ty * dot; nz -= tz * dot
                len = sqrt(nx * nx + ny * ny + nz * nz)
            }
            nx /= len; ny /= len; nz /= len
            nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz
            // binormal = tangent x normal
            bin[o] = ty * nz - tz * ny
            bin[o + 1] = tz * nx - tx * nz
            bin[o + 2] = tx * ny - ty * nx
        }

        val baseR = Color.red(color) / 255f
        val baseG = Color.green(color) / 255f
        val baseB = Color.blue(color) / 255f
        val hsv = floatArrayOf(0f, 0.85f, 1f)
        var w = 0

        fun ring(i: Int, axial: Float, radial: Float) {
            val o = i * 3
            var cr = baseR
            var cg = baseG
            var cb = baseB
            if (style == DoodleStyle.RAINBOW) {
                hsv[0] = (lens[i] / (radius * RAINBOW_RADII) * 360f) % 360f
                val rc = Color.HSVToColor(hsv)
                cr = Color.red(rc) / 255f
                cg = Color.green(rc) / 255f
                cb = Color.blue(rc) / 255f
            }
            for (k in 0 until SIDES) {
                val ca = COS[k] * radial
                val sa = SIN[k] * radial
                out[w++] = pts[o]
                out[w++] = pts[o + 1]
                out[w++] = pts[o + 2]
                out[w++] = nor[o] * ca + bin[o] * sa + tan[o] * axial
                out[w++] = nor[o + 1] * ca + bin[o + 1] * sa + tan[o + 1] * axial
                out[w++] = nor[o + 2] * ca + bin[o + 2] * sa + tan[o + 2] * axial
                out[w++] = cr
                out[w++] = cg
                out[w++] = cb
            }
        }

        // start cap: from the tip (radius 0) to almost full width
        for (j in 0 until CAP) {
            val phi = j * (PI / 2) / CAP
            ring(0, -cos(phi).toFloat(), sin(phi).toFloat())
        }
        for (i in 0 until n) ring(i, 0f, 1f)
        // end cap: back down to the tip
        for (j in CAP - 1 downTo 0) {
            val phi = j * (PI / 2) / CAP
            ring(n - 1, cos(phi).toFloat(), sin(phi).toFloat())
        }
        return out
    }

    fun releaseAnchor() {
        try {
            anchor?.detach()
        } catch (_: Exception) {
        }
    }

    companion object {
        const val SIDES = 12
        const val CAP = 4
        const val FLOATS = 9
        const val MAX_POINTS = 600
        const val MAX_RINGS = MAX_POINTS + 2 * CAP

        /** One full turn of the rainbow every this many radii of length. */
        private const val RAINBOW_RADII = 70f

        private val COS = FloatArray(SIDES) { cos(2 * PI * it / SIDES).toFloat() }
        private val SIN = FloatArray(SIDES) { sin(2 * PI * it / SIDES).toFloat() }
    }
}
