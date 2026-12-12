package com.yadnegar.notes.ar

import android.opengl.GLES20
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * The GL side of hands (GL thread only):
 *
 * - [capture] draws the camera picture small into an offscreen picture and reads it back, for the
 *   hand finder ([HandTracker]).
 * - [drawDepth] puts an invisible hand into the depth buffer: a rounded tube for every finger bone,
 *   the palm, the wrist and the start of the forearm. Nothing of it is seen (the real hand is in the
 *   camera picture), but every part of the drawing behind it is hidden — a hand can go behind a
 *   line, in front of it, or close around it and hold it.
 * - [drawShown] paints that hand see-through (for tests and for looking at how well it fits).
 */
class HandOccluder {

    private var program = 0
    private var aPos = 0
    private var uVp = 0
    private var uColor = 0

    // the small picture for the hand finder
    private var fbo = 0
    private var fboTex = 0
    var shotW = 0
        private set
    var shotH = 0
        private set
    private var shot: ByteBuffer? = null

    // the invisible hands of this frame
    private var data = FloatArray(16 * 1024)
    private var count = 0
    private var buffer: FloatBuffer = alloc(data.size)

    /** Triangles of the hands built by [build]. */
    val triangles: Int get() = count / 9

    fun create() {
        program = GlUtil.program(VS, FS)
        aPos = GLES20.glGetAttribLocation(program, "a_Pos")
        uVp = GLES20.glGetUniformLocation(program, "u_Vp")
        uColor = GLES20.glGetUniformLocation(program, "u_Color")
        // a new GL context: the old offscreen picture is gone
        fbo = 0
        fboTex = 0
        shotW = 0
        shotH = 0
    }

    // ---------- the picture for the hand finder ----------

    /**
     * Draws the camera picture (by [drawBackground], over the whole viewport) at most [SHOT_MAX]
     * pixels long into an offscreen picture and reads it: rows from the bottom, RGBA. The size
     * keeps the screen's shape, so a point in it is the same point on the screen.
     */
    fun capture(viewW: Int, viewH: Int, drawBackground: () -> Unit): ByteBuffer? {
        val s = min(1f, SHOT_MAX / max(viewW, viewH).toFloat())
        val w = max(16, (viewW * s).roundToInt())
        val h = max(16, (viewH * s).roundToInt())
        if (fbo == 0 || w != shotW || h != shotH) makeTarget(w, h)
        if (fbo == 0) return null
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fbo)
        GLES20.glViewport(0, 0, w, h)
        try {
            drawBackground()
            val buf = shot ?: return null
            buf.rewind()
            GLES20.glReadPixels(0, 0, w, h, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, buf)
            buf.rewind()
            return buf
        } finally {
            GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
            GLES20.glViewport(0, 0, viewW, viewH)
        }
    }

    private fun makeTarget(w: Int, h: Int) {
        if (fbo != 0) {
            GLES20.glDeleteFramebuffers(1, intArrayOf(fbo), 0)
            GLES20.glDeleteTextures(1, intArrayOf(fboTex), 0)
            fbo = 0
        }
        val t = IntArray(1)
        GLES20.glGenTextures(1, t, 0)
        fboTex = t[0]
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, fboTex)
        GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, w, h, 0, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, null)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, 0)
        GLES20.glGenFramebuffers(1, t, 0)
        fbo = t[0]
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fbo)
        GLES20.glFramebufferTexture2D(GLES20.GL_FRAMEBUFFER, GLES20.GL_COLOR_ATTACHMENT0, GLES20.GL_TEXTURE_2D, fboTex, 0)
        val ok = GLES20.glCheckFramebufferStatus(GLES20.GL_FRAMEBUFFER) == GLES20.GL_FRAMEBUFFER_COMPLETE
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
        if (!ok) {
            GLES20.glDeleteFramebuffers(1, intArrayOf(fbo), 0)
            GLES20.glDeleteTextures(1, intArrayOf(fboTex), 0)
            fbo = 0
            return
        }
        shotW = w
        shotH = h
        shot = ByteBuffer.allocateDirect(w * h * 4).order(ByteOrder.nativeOrder())
    }

    // ---------- the invisible hand ----------

    /** Builds the hands ([HandTracker.JOINTS] joints each, room space) seen from [cam]. */
    fun build(hands: List<FloatArray>, cam: FloatArray) {
        count = 0
        for (h in hands) if (h.size >= HandTracker.JOINTS * 3) addHand(h, cam)
    }

    /** Writes the hands into the depth buffer only. Draw them before the lines. */
    fun drawDepth(vp: FloatArray) {
        if (count == 0) return
        GLES20.glColorMask(false, false, false, false)
        GLES20.glEnable(GLES20.GL_DEPTH_TEST)
        GLES20.glDepthFunc(GLES20.GL_LEQUAL)
        GLES20.glDepthMask(true)
        GLES20.glDisable(GLES20.GL_CULL_FACE)
        GLES20.glDisable(GLES20.GL_BLEND)
        drawTriangles(vp, 0f, 0f, 0f, 0f)
        GLES20.glColorMask(true, true, true, true)
        GLES20.glDisable(GLES20.GL_DEPTH_TEST)
    }

    /** Paints the hands see-through on top (to look at the fit). */
    fun drawShown(vp: FloatArray) {
        if (count == 0) return
        GLES20.glDisable(GLES20.GL_DEPTH_TEST)
        GLES20.glDisable(GLES20.GL_CULL_FACE)
        GLES20.glEnable(GLES20.GL_BLEND)
        GLES20.glBlendFunc(GLES20.GL_SRC_ALPHA, GLES20.GL_ONE_MINUS_SRC_ALPHA)
        GLES20.glDepthMask(false)
        drawTriangles(vp, 1f, 0.25f, 0.85f, 0.28f)
        GLES20.glDepthMask(true)
        GLES20.glDisable(GLES20.GL_BLEND)
    }

    private fun drawTriangles(vp: FloatArray, r: Float, g: Float, b: Float, a: Float) {
        if (buffer.capacity() < count) buffer = alloc(data.size)
        buffer.position(0)
        buffer.put(data, 0, count).position(0)
        GLES20.glUseProgram(program)
        GLES20.glUniformMatrix4fv(uVp, 1, false, vp, 0)
        GLES20.glUniform4f(uColor, r, g, b, a)
        GLES20.glVertexAttribPointer(aPos, 3, GLES20.GL_FLOAT, false, 0, buffer)
        GLES20.glEnableVertexAttribArray(aPos)
        GLES20.glDrawArrays(GLES20.GL_TRIANGLES, 0, count / 3)
        GLES20.glDisableVertexAttribArray(aPos)
    }

    private val a = FloatArray(3)
    private val b = FloatArray(3)
    private val c = FloatArray(3)

    private fun addHand(j: FloatArray, cam: FloatArray) {
        fun joint(i: Int, out: FloatArray) {
            out[0] = j[i * 3]; out[1] = j[i * 3 + 1]; out[2] = j[i * 3 + 2]
        }
        // joints: a ball each (a fingertip's ball sits a little back, inside the tip)
        for (i in 0 until HandTracker.JOINTS) {
            joint(i, a)
            val r = RADII[i] * FIT
            if (i in TIPS) {
                joint(i - 1, b)
                val dx = b[0] - a[0]; val dy = b[1] - a[1]; val dz = b[2] - a[2]
                val len = sqrt(dx * dx + dy * dy + dz * dz)
                if (len > 1e-5f) {
                    val k = min(0.6f * r / len, 0.5f)
                    a[0] += dx * k; a[1] += dy * k; a[2] += dz * k
                }
            }
            ball(a, r)
        }
        // finger bones and the edge of the palm
        for (k in BONES.indices step 2) {
            val i = BONES[k]
            val e = BONES[k + 1]
            joint(i, a)
            joint(e, b)
            cone(a, RADII[i] * FIT, b, RADII[e] * FIT)
        }
        // the palm: a plate through its joints, a little towards the camera (the skin, not the bones)
        val cx = PALM.sumOf { j[it * 3].toDouble() }.toFloat() / PALM.size
        val cy = PALM.sumOf { j[it * 3 + 1].toDouble() }.toFloat() / PALM.size
        val cz = PALM.sumOf { j[it * 3 + 2].toDouble() }.toFloat() / PALM.size
        c[0] = cx; c[1] = cy; c[2] = cz
        towards(c, cam, PALM_SKIN)
        for (k in PALM.indices) {
            joint(PALM[k], a)
            joint(PALM[(k + 1) % PALM.size], b)
            towards(a, cam, PALM_SKIN)
            towards(b, cam, PALM_SKIN)
            triangle(c, a, b)
        }
        // the start of the forearm, on the other side of the wrist from the fingers
        joint(0, a)
        joint(9, b)
        var dx = a[0] - b[0]; var dy = a[1] - b[1]; var dz = a[2] - b[2]
        val len = sqrt(dx * dx + dy * dy + dz * dz)
        if (len > 1e-4f) {
            dx /= len; dy /= len; dz /= len
            b[0] = a[0] + dx * FOREARM; b[1] = a[1] + dy * FOREARM; b[2] = a[2] + dz * FOREARM
            cone(a, RADII[0] * FIT, b, FOREARM_RADIUS * FIT)
            ball(b, FOREARM_RADIUS * FIT)
        }
    }

    /** Moves [p] [by] metres towards [cam]. */
    private fun towards(p: FloatArray, cam: FloatArray, by: Float) {
        val dx = cam[0] - p[0]; val dy = cam[1] - p[1]; val dz = cam[2] - p[2]
        val len = sqrt(dx * dx + dy * dy + dz * dz)
        if (len < 1e-5f) return
        val k = min(by / len, 0.5f)
        p[0] += dx * k; p[1] += dy * k; p[2] += dz * k
    }

    private fun ensure(more: Int) {
        if (count + more <= data.size) return
        data = data.copyOf(max(data.size * 2, count + more))
    }

    private fun triangle(p: FloatArray, q: FloatArray, r: FloatArray) {
        ensure(9)
        val d = data
        var o = count
        d[o++] = p[0]; d[o++] = p[1]; d[o++] = p[2]
        d[o++] = q[0]; d[o++] = q[1]; d[o++] = q[2]
        d[o++] = r[0]; d[o++] = r[1]; d[o++] = r[2]
        count = o
    }

    private fun ball(p: FloatArray, r: Float) {
        ensure(SPHERE.size)
        val d = data
        var o = count
        var i = 0
        while (i < SPHERE.size) {
            d[o++] = p[0] + SPHERE[i] * r
            d[o++] = p[1] + SPHERE[i + 1] * r
            d[o++] = p[2] + SPHERE[i + 2] * r
            i += 3
        }
        count = o
    }

    private val u = FloatArray(3)
    private val v = FloatArray(3)

    /** A tube from [p] (radius [rp]) to [q] (radius [rq]). */
    private fun cone(p: FloatArray, rp: Float, q: FloatArray, rq: Float) {
        var ax = q[0] - p[0]; var ay = q[1] - p[1]; var az = q[2] - p[2]
        val len = sqrt(ax * ax + ay * ay + az * az)
        if (len < 1e-5f) return
        ax /= len; ay /= len; az /= len
        // u ⟂ axis, v = axis × u
        if (kotlin.math.abs(ax) < 0.9f) {
            u[0] = 0f; u[1] = az; u[2] = -ay // axis × x̂
        } else {
            u[0] = -az; u[1] = 0f; u[2] = ax // axis × ŷ
        }
        val ul = sqrt(u[0] * u[0] + u[1] * u[1] + u[2] * u[2])
        u[0] /= ul; u[1] /= ul; u[2] /= ul
        v[0] = ay * u[2] - az * u[1]
        v[1] = az * u[0] - ax * u[2]
        v[2] = ax * u[1] - ay * u[0]
        ensure(SIDES * 18)
        val d = data
        var o = count
        for (s in 0 until SIDES) {
            val c0 = RING_COS[s]; val s0 = RING_SIN[s]
            val c1 = RING_COS[s + 1]; val s1 = RING_SIN[s + 1]
            val n0x = u[0] * c0 + v[0] * s0; val n0y = u[1] * c0 + v[1] * s0; val n0z = u[2] * c0 + v[2] * s0
            val n1x = u[0] * c1 + v[0] * s1; val n1y = u[1] * c1 + v[1] * s1; val n1z = u[2] * c1 + v[2] * s1
            // p0, q0, q1 and p0, q1, p1
            d[o++] = p[0] + n0x * rp; d[o++] = p[1] + n0y * rp; d[o++] = p[2] + n0z * rp
            d[o++] = q[0] + n0x * rq; d[o++] = q[1] + n0y * rq; d[o++] = q[2] + n0z * rq
            d[o++] = q[0] + n1x * rq; d[o++] = q[1] + n1y * rq; d[o++] = q[2] + n1z * rq
            d[o++] = p[0] + n0x * rp; d[o++] = p[1] + n0y * rp; d[o++] = p[2] + n0z * rp
            d[o++] = q[0] + n1x * rq; d[o++] = q[1] + n1y * rq; d[o++] = q[2] + n1z * rq
            d[o++] = p[0] + n1x * rp; d[o++] = p[1] + n1y * rp; d[o++] = p[2] + n1z * rp
        }
        count = o
    }

    companion object {
        /** Longest side of the picture given to the hand finder (pixels). */
        const val SHOT_MAX = 640f

        /** Radius of the finger at every joint (metres, an average adult hand). */
        val RADII = floatArrayOf(
            0.021f, // wrist
            0.0125f, 0.0115f, 0.0105f, 0.0095f, // thumb
            0.0105f, 0.0095f, 0.0088f, 0.0080f, // index
            0.0108f, 0.0098f, 0.0090f, 0.0082f, // middle
            0.0102f, 0.0092f, 0.0085f, 0.0078f, // ring
            0.0092f, 0.0083f, 0.0077f, 0.0070f, // little finger
        )
        /** A little thinner than the real finger: better to show a sliver of line on the finger's
         *  edge than to cut a hole in the line next to it. */
        const val FIT = 0.9f
        private val TIPS = setOf(4, 8, 12, 16, 20)
        private val BONES = intArrayOf(
            1, 2, 2, 3, 3, 4, // thumb
            5, 6, 6, 7, 7, 8, // index
            9, 10, 10, 11, 11, 12, // middle
            13, 14, 14, 15, 15, 16, // ring
            17, 18, 18, 19, 19, 20, // little finger
            0, 1, 1, 5, 0, 5, 5, 9, 9, 13, 13, 17, 0, 17, // edge of the palm
        )
        /** Around the palm: wrist, base of the thumb, knuckles. */
        private val PALM = intArrayOf(0, 1, 5, 9, 13, 17)
        private const val PALM_SKIN = 0.008f
        private const val FOREARM = 0.22f
        private const val FOREARM_RADIUS = 0.03f

        private const val SIDES = 10
        private val RING_COS = FloatArray(SIDES + 1) { cos(2.0 * PI * it / SIDES).toFloat() }
        private val RING_SIN = FloatArray(SIDES + 1) { sin(2.0 * PI * it / SIDES).toFloat() }

        /** A unit ball as triangles (x, y, z per corner). */
        private val SPHERE: FloatArray = run {
            val lat = 5
            val lon = 8
            val out = ArrayList<Float>()
            fun at(i: Int, k: Int): FloatArray {
                val t = PI * i / lat
                val f = 2.0 * PI * k / lon
                return floatArrayOf((sin(t) * cos(f)).toFloat(), cos(t).toFloat(), (sin(t) * sin(f)).toFloat())
            }
            for (i in 0 until lat) for (k in 0 until lon) {
                val p00 = at(i, k); val p01 = at(i, k + 1); val p10 = at(i + 1, k); val p11 = at(i + 1, k + 1)
                if (i > 0) { out.addAll(p00.toList()); out.addAll(p10.toList()); out.addAll(p01.toList()) }
                if (i < lat - 1) { out.addAll(p01.toList()); out.addAll(p10.toList()); out.addAll(p11.toList()) }
            }
            out.toFloatArray()
        }

        private fun alloc(n: Int): FloatBuffer =
            ByteBuffer.allocateDirect(n * 4).order(ByteOrder.nativeOrder()).asFloatBuffer()

        private const val VS = """
            uniform mat4 u_Vp;
            attribute vec3 a_Pos;
            void main() {
                gl_Position = u_Vp * vec4(a_Pos, 1.0);
            }
        """
        private const val FS = """
            precision mediump float;
            uniform vec4 u_Color;
            void main() {
                gl_FragColor = u_Color;
            }
        """
    }
}
