package com.yadnegar.notes.ar

import android.graphics.Color
import android.os.SystemClock
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * A closed line (a circle, a heart, a star…) turned into a real 3D object: the outline is
 * filled and puffed up like a balloon, round at the edges and full in the middle, with a front
 * and a back, so it looks solid from every side.
 *
 * Drawn by [TubeRenderer] with the same lighting as the tubes. Vertices are in the coordinates
 * of [pin] (or of the room when there is none), like the line it came from.
 */
class Solid3D(
    val group: Int,
    val pin: Pin?,
    val style: DoodleStyle,
    mesh: SolidMesh.Mesh,
) {
    val verts = mesh.verts
    val idx = mesh.idx
    val center = mesh.center
    val normal = mesh.normal
    /** Thickness scale of the shape (metres before any pinch-zoom). */
    val size = mesh.size
    val count = verts.size / Stroke3D.FLOATS
    private val born = SystemClock.uptimeMillis()

    // GL state, touched only on the GL thread
    var vbo = 0
    var ibo = 0

    fun x(i: Int) = verts[i * Stroke3D.FLOATS]
    fun y(i: Int) = verts[i * Stroke3D.FLOATS + 1]
    fun z(i: Int) = verts[i * Stroke3D.FLOATS + 2]

    /** 0..1 while the shape puffs up after the finger is lifted. */
    val growth: Float
        get() {
            val t = min(1f, (SystemClock.uptimeMillis() - born) / 280f)
            return 1f - (1f - t) * (1f - t) * (1f - t)
        }
}

/** Builds the mesh of a [Solid3D] from the points of a closed line. */
object SolidMesh {

    class Mesh(
        /** centre (3), normal (3), colour (3) per vertex, like the tubes */
        val verts: FloatArray,
        val idx: ShortArray,
        val center: FloatArray,
        val normal: FloatArray,
        val size: Float,
    )

    /**
     * @param pts line points (x, y, z), [n] of them
     * @param eye camera position in the same coordinates: the shape is built facing it
     * @param radius the line's radius
     * @return null when the line is not a closed, roughly flat outline
     */
    fun build(pts: FloatArray, n: Int, eye: FloatArray, radius: Float, color: Int, style: DoodleStyle): Mesh? {
        if (n < 8) return null
        // centre and plane
        var cx = 0.0
        var cy = 0.0
        var cz = 0.0
        for (i in 0 until n) {
            cx += pts[i * 3]
            cy += pts[i * 3 + 1]
            cz += pts[i * 3 + 2]
        }
        cx /= n; cy /= n; cz /= n
        val nv = norm(doubleArrayOf(eye[0] - cx, eye[1] - cy, eye[2] - cz)) ?: return null
        val helper = if (abs(nv[1]) < 0.9) doubleArrayOf(0.0, 1.0, 0.0) else doubleArrayOf(1.0, 0.0, 0.0)
        // U = helper x N, V = N x U  (so U x V = N)
        val uv = norm(cross(helper, nv)) ?: return null
        val vv = cross(nv, uv)

        val xs = DoubleArray(n)
        val ys = DoubleArray(n)
        var off = 0.0
        var minX = Double.MAX_VALUE
        var maxX = -Double.MAX_VALUE
        var minY = Double.MAX_VALUE
        var maxY = -Double.MAX_VALUE
        for (i in 0 until n) {
            val dx = pts[i * 3] - cx
            val dy = pts[i * 3 + 1] - cy
            val dz = pts[i * 3 + 2] - cz
            xs[i] = dx * uv[0] + dy * uv[1] + dz * uv[2]
            ys[i] = dx * vv[0] + dy * vv[1] + dz * vv[2]
            off = max(off, abs(dx * nv[0] + dy * nv[1] + dz * nv[2]))
            minX = min(minX, xs[i]); maxX = max(maxX, xs[i])
            minY = min(minY, ys[i]); maxY = max(maxY, ys[i])
        }
        val diag = len2(maxX - minX, maxY - minY)
        if (diag < radius * 4) return null
        if (off > diag * 0.35) return null // a line drawn in depth, not a flat outline

        // is it closed? the end comes back near the start, and the loop encloses real area
        var length = 0.0
        for (i in 1 until n) length += len2(xs[i] - xs[i - 1], ys[i] - ys[i - 1])
        val gap = len2(xs[n - 1] - xs[0], ys[n - 1] - ys[0])
        if (gap > max(diag * 0.22, radius * 3.0)) return null
        // a circle is 2.2 times its bounding diagonal; a line drawn out and back is 2 (and has no area)
        if (length < diag * 1.8) return null
        var area = 0.0
        for (i in 0 until n) {
            val j = (i + 1) % n
            area += xs[i] * ys[j] - xs[j] * ys[i]
        }
        if (abs(area / 2) < diag * diag * 0.06) return null

        // outline: evenly spaced points (closing the small gap)
        val total = length + gap
        val m = (total / (diag / 40)).roundToInt().coerceIn(24, 120)
        val bx = DoubleArray(m)
        val by = DoubleArray(m)
        run {
            fun segLen(k: Int) = if (k < n - 1) len2(xs[k + 1] - xs[k], ys[k + 1] - ys[k]) else gap
            var seg = 0
            var segStart = 0.0
            for (q in 0 until m) {
                val t = q.toDouble() / m * total
                while (seg < n && segStart + segLen(seg) < t) {
                    segStart += segLen(seg)
                    seg++
                }
                val a = seg % n
                val b = (seg + 1) % n
                val l = segLen(seg).takeIf { it > 0 } ?: 1.0
                val f = ((t - segStart) / l).coerceIn(0.0, 1.0)
                bx[q] = xs[a] + (xs[b] - xs[a]) * f
                by[q] = ys[a] + (ys[b] - ys[a]) * f
            }
        }
        // counter-clockwise outline, so the front faces the camera
        var a2 = 0.0
        for (i in 0 until m) {
            val j = (i + 1) % m
            a2 += bx[i] * by[j] - bx[j] * by[i]
        }
        if (a2 < 0) {
            bx.reverse()
            by.reverse()
        }

        fun inside(x: Double, y: Double): Boolean {
            var c = false
            var j = m - 1
            for (i in 0 until m) {
                if ((by[i] > y) != (by[j] > y) && x < (bx[j] - bx[i]) * (y - by[i]) / (by[j] - by[i]) + bx[i]) c = !c
                j = i
            }
            return c
        }

        /** distance from (x, y) to the outline */
        fun edge(x: Double, y: Double): Double {
            var best = Double.MAX_VALUE
            var j = m - 1
            for (i in 0 until m) {
                val ex = bx[i] - bx[j]
                val ey = by[i] - by[j]
                val l2 = max(ex * ex + ey * ey, 1e-12)
                val t = (((x - bx[j]) * ex + (y - by[j]) * ey) / l2).coerceIn(0.0, 1.0)
                val dx = x - (bx[j] + ex * t)
                val dy = y - (by[j] + ey * t)
                val d2 = dx * dx + dy * dy
                if (d2 < best) best = d2
                j = i
            }
            return sqrt(best)
        }

        // inner points on a triangular lattice
        val h = total / m * 1.05
        val px = ArrayList<Double>(m * 8)
        val py = ArrayList<Double>(m * 8)
        val dist = ArrayList<Double>(m * 8)
        for (i in 0 until m) {
            px.add(bx[i]); py.add(by[i]); dist.add(0.0)
        }
        var row = 0
        var y = minY - h
        lattice@ while (y <= maxY + h) {
            var x = minX - h + if (row % 2 == 1) h / 2 else 0.0
            while (x <= maxX + h) {
                // a tiny wobble keeps the triangulation free of exact ties
                val jx = x + h * 0.003 * sin(row * 12.9898 + x * 78.233)
                val jy = y + h * 0.003 * cos(row * 4.1414 + x * 9.151)
                x += h
                if (!inside(jx, jy)) continue
                val d = edge(jx, jy)
                if (d < h * 0.45) continue
                px.add(jx); py.add(jy); dist.add(d)
                if (px.size > MAX_POINTS) break@lattice
            }
            y += h * 0.866
            row++
        }
        val p = px.size
        val pxa = px.toDoubleArray()
        val pya = py.toDoubleArray()
        val tris = delaunay(pxa, pya).filter { t ->
            inside((pxa[t[0]] + pxa[t[1]] + pxa[t[2]]) / 3, (pya[t[0]] + pya[t[1]] + pya[t[2]]) / 3)
        }
        if (tris.isEmpty()) return null

        // height: round like a balloon at the edge, gentle over the middle
        var dMax = radius.toDouble()
        for (d in dist) dMax = max(dMax, d)
        val height = DoubleArray(p)
        for (i in m until p) {
            val d = min(dist[i], dMax)
            height[i] = 0.9 * sqrt(max(0.0, 2 * dMax * d - d * d))
        }
        // smooth the creases over the middle line of long shapes
        // (every inner edge lies in two triangles, so summing over triangles weighs each
        // neighbour twice: the same average as over the neighbours themselves)
        val sum = DoubleArray(p)
        val cnt = IntArray(p)
        val next = DoubleArray(p)
        repeat(4) {
            sum.fill(0.0)
            cnt.fill(0)
            for (t in tris) {
                val a = t[0]; val b = t[1]; val c = t[2]
                sum[a] += height[b] + height[c]; cnt[a] += 2
                sum[b] += height[a] + height[c]; cnt[b] += 2
                sum[c] += height[a] + height[b]; cnt[c] += 2
            }
            height.copyInto(next)
            for (i in m until p) {
                if (cnt[i] > 0) next[i] = height[i] * 0.5 + sum[i] / cnt[i] * 0.5
            }
            next.copyInto(height)
        }

        // vertices: outline (shared by front and back), front inner, back inner
        val inner = p - m
        val count = m + inner * 2
        if (count > 65000) return null
        val pos = DoubleArray(count * 3)
        fun put(k: Int, x: Double, y: Double, z: Double) {
            pos[k * 3] = cx + uv[0] * x + vv[0] * y + nv[0] * z
            pos[k * 3 + 1] = cy + uv[1] * x + vv[1] * y + nv[1] * z
            pos[k * 3 + 2] = cz + uv[2] * x + vv[2] * y + nv[2] * z
        }
        for (i in 0 until m) put(i, pxa[i], pya[i], 0.0)
        for (i in m until p) {
            put(i, pxa[i], pya[i], height[i])
            put(i + inner, pxa[i], pya[i], -height[i])
        }
        fun back(i: Int) = if (i < m) i else i + inner
        val idx = ShortArray(tris.size * 6)
        var o = 0
        for (t in tris) {
            // each triangle counter-clockwise in the plane
            val a = t[0]
            var b = t[1]
            var c = t[2]
            if ((pxa[b] - pxa[a]) * (pya[c] - pya[a]) - (pya[b] - pya[a]) * (pxa[c] - pxa[a]) < 0) {
                val tmp = b; b = c; c = tmp
            }
            idx[o++] = a.toShort(); idx[o++] = b.toShort(); idx[o++] = c.toShort()
            idx[o++] = back(a).toShort(); idx[o++] = back(c).toShort(); idx[o++] = back(b).toShort()
        }

        // smooth normals from the faces around each vertex
        val nor = DoubleArray(count * 3)
        var k = 0
        while (k < idx.size) {
            val ia = (idx[k].toInt() and 0xFFFF) * 3
            val ib = (idx[k + 1].toInt() and 0xFFFF) * 3
            val ic = (idx[k + 2].toInt() and 0xFFFF) * 3
            val ux = pos[ib] - pos[ia]; val uy = pos[ib + 1] - pos[ia + 1]; val uz = pos[ib + 2] - pos[ia + 2]
            val vx = pos[ic] - pos[ia]; val vy = pos[ic + 1] - pos[ia + 1]; val vz = pos[ic + 2] - pos[ia + 2]
            val fx = uy * vz - uz * vy
            val fy = uz * vx - ux * vz
            val fz = ux * vy - uy * vx
            nor[ia] += fx; nor[ia + 1] += fy; nor[ia + 2] += fz
            nor[ib] += fx; nor[ib + 1] += fy; nor[ib + 2] += fz
            nor[ic] += fx; nor[ic + 1] += fy; nor[ic + 2] += fz
            k += 3
        }
        val f = Stroke3D.FLOATS
        val verts = FloatArray(count * f)
        val baseR = Color.red(color) / 255f
        val baseG = Color.green(color) / 255f
        val baseB = Color.blue(color) / 255f
        val hsv = floatArrayOf(0f, 0.85f, 1f)
        for (q in 0 until count) {
            val l = sqrt(nor[q * 3] * nor[q * 3] + nor[q * 3 + 1] * nor[q * 3 + 1] + nor[q * 3 + 2] * nor[q * 3 + 2])
                .takeIf { it > 0 } ?: 1.0
            var r = baseR
            var g = baseG
            var bl = baseB
            if (style == DoodleStyle.RAINBOW) {
                val i = if (q < p) q else q - inner
                val hue = atan2(pya[i], pxa[i]) * 180 / PI + 180 + dist[i] / dMax * 120
                hsv[0] = (hue % 360).toFloat()
                val rc = Color.HSVToColor(hsv)
                r = Color.red(rc) / 255f
                g = Color.green(rc) / 255f
                bl = Color.blue(rc) / 255f
            }
            val w = q * f
            verts[w] = pos[q * 3].toFloat()
            verts[w + 1] = pos[q * 3 + 1].toFloat()
            verts[w + 2] = pos[q * 3 + 2].toFloat()
            verts[w + 3] = (nor[q * 3] / l).toFloat()
            verts[w + 4] = (nor[q * 3 + 1] / l).toFloat()
            verts[w + 5] = (nor[q * 3 + 2] / l).toFloat()
            verts[w + 6] = r
            verts[w + 7] = g
            verts[w + 8] = bl
        }
        return Mesh(
            verts, idx,
            floatArrayOf(cx.toFloat(), cy.toFloat(), cz.toFloat()),
            floatArrayOf(nv[0].toFloat(), nv[1].toFloat(), nv[2].toFloat()),
            dMax.toFloat(),
        )
    }

    /**
     * Bowyer–Watson Delaunay triangulation; returns triangles as vertex index triples.
     * Points are added from left to right, so a triangle whose circle lies wholly to the left
     * of the new point can never change again and is set aside: only a narrow band of
     * triangles is searched for each point.
     */
    fun delaunay(xs: DoubleArray, ys: DoubleArray): List<IntArray> {
        val n = xs.size
        if (n < 3) return emptyList()
        var minX = Double.MAX_VALUE
        var minY = Double.MAX_VALUE
        var maxX = -Double.MAX_VALUE
        var maxY = -Double.MAX_VALUE
        for (i in 0 until n) {
            minX = min(minX, xs[i]); maxX = max(maxX, xs[i])
            minY = min(minY, ys[i]); maxY = max(maxY, ys[i])
        }
        val d = (max(maxX - minX, maxY - minY) * 20).takeIf { it > 0 } ?: 1.0
        val mx = (minX + maxX) / 2
        val my = (minY + maxY) / 2
        val x = xs.copyOf(n + 3)
        val y = ys.copyOf(n + 3)
        x[n] = mx - d; y[n] = my - d
        x[n + 1] = mx; y[n + 1] = my + d
        x[n + 2] = mx + d; y[n + 2] = my - d

        // open triangles, structure of arrays: corners, circle centre, radius², right edge of the circle
        var cap = 64
        var ta = IntArray(cap)
        var tb = IntArray(cap)
        var tc = IntArray(cap)
        var tux = DoubleArray(cap)
        var tuy = DoubleArray(cap)
        var tr2 = DoubleArray(cap)
        var tright = DoubleArray(cap)
        var open = 0
        val done = ArrayList<IntArray>(n * 2)

        fun add(a: Int, b: Int, c: Int) {
            if (open == cap) {
                cap *= 2
                ta = ta.copyOf(cap); tb = tb.copyOf(cap); tc = tc.copyOf(cap)
                tux = tux.copyOf(cap); tuy = tuy.copyOf(cap); tr2 = tr2.copyOf(cap); tright = tright.copyOf(cap)
            }
            val ax = x[a]; val ay = y[a]
            val bx = x[b]; val by = y[b]
            val cx = x[c]; val cy = y[c]
            val dd = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by))
            ta[open] = a; tb[open] = b; tc[open] = c
            if (abs(dd) < 1e-18) {
                tux[open] = 0.0; tuy[open] = 0.0
                tr2[open] = Double.MAX_VALUE; tright[open] = Double.MAX_VALUE
            } else {
                val a2 = ax * ax + ay * ay
                val b2 = bx * bx + by * by
                val c2 = cx * cx + cy * cy
                val ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / dd
                val uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / dd
                val r2 = (ax - ux) * (ax - ux) + (ay - uy) * (ay - uy)
                tux[open] = ux; tuy[open] = uy; tr2[open] = r2
                tright[open] = ux + sqrt(r2)
            }
            open++
        }

        // edges of the hole a new point makes (an edge shared by two removed triangles goes)
        var ecap = 32
        var ea = IntArray(ecap)
        var eb = IntArray(ecap)
        var edges = 0
        fun edge(p: Int, q: Int) {
            for (k in 0 until edges) {
                if (ea[k] == q && eb[k] == p || ea[k] == p && eb[k] == q) {
                    edges--
                    ea[k] = ea[edges]; eb[k] = eb[edges]
                    return
                }
            }
            if (edges == ecap) {
                ecap *= 2
                ea = ea.copyOf(ecap); eb = eb.copyOf(ecap)
            }
            ea[edges] = p; eb[edges] = q
            edges++
        }

        add(n, n + 1, n + 2)
        val order = (0 until n).sortedBy { xs[it] }
        for (i in order) {
            val px = x[i]
            val py = y[i]
            edges = 0
            var w = 0
            for (t in 0 until open) {
                val a = ta[t]; val b = tb[t]; val c = tc[t]
                if (tright[t] < px) {
                    // left behind for good
                    done.add(intArrayOf(a, b, c))
                    continue
                }
                val dx = px - tux[t]
                val dy = py - tuy[t]
                if (dx * dx + dy * dy < tr2[t]) {
                    edge(a, b); edge(b, c); edge(c, a)
                    continue
                }
                if (w != t) {
                    ta[w] = a; tb[w] = b; tc[w] = c
                    tux[w] = tux[t]; tuy[w] = tuy[t]; tr2[w] = tr2[t]; tright[w] = tright[t]
                }
                w++
            }
            open = w
            for (k in 0 until edges) add(ea[k], eb[k], i)
        }
        for (t in 0 until open) done.add(intArrayOf(ta[t], tb[t], tc[t]))
        return done.filter { it[0] < n && it[1] < n && it[2] < n }
    }

    /** Length of (x, y); much faster than Math.hypot. */
    private fun len2(x: Double, y: Double) = sqrt(x * x + y * y)

    private fun cross(a: DoubleArray, b: DoubleArray) = doubleArrayOf(
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )

    private fun norm(v: DoubleArray): DoubleArray? {
        val l = sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
        if (l < 1e-12) return null
        return doubleArrayOf(v[0] / l, v[1] / l, v[2] / l)
    }

    private const val MAX_POINTS = 1400
}
