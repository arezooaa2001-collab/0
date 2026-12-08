package com.yadnegar.notes.ar

import android.opengl.GLES20
import android.opengl.Matrix
import com.google.ar.core.TrackingState
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer

/**
 * Draws the lines as real 3D tubes: lit and glossy for the normal and rainbow pens,
 * a bright core inside a soft glow for neon. Tubes hide each other correctly (depth test),
 * so the drawing looks solid from every side.
 */
class TubeRenderer {
    private var program = 0
    private var ibo = 0

    private var aCenter = 0
    private var aNormal = 0
    private var aColor = 0
    private var uModel = 0
    private var uView = 0
    private var uProj = 0
    private var uRadius = 0
    private var uMinK = 0
    private var uInflate = 0
    private var uMode = 0
    private var uGlow = 0
    private var uGlowPow = 0
    private var uCamPos = 0
    private var uKey = 0
    private var uUp = 0

    private val anchorM = FloatArray(16)
    private val model = FloatArray(16)

    fun create() {
        program = GlUtil.program(VS, FS)
        aCenter = GLES20.glGetAttribLocation(program, "a_Center")
        aNormal = GLES20.glGetAttribLocation(program, "a_Normal")
        aColor = GLES20.glGetAttribLocation(program, "a_Color")
        uModel = GLES20.glGetUniformLocation(program, "u_Model")
        uView = GLES20.glGetUniformLocation(program, "u_View")
        uProj = GLES20.glGetUniformLocation(program, "u_Proj")
        uRadius = GLES20.glGetUniformLocation(program, "u_Radius")
        uMinK = GLES20.glGetUniformLocation(program, "u_MinK")
        uInflate = GLES20.glGetUniformLocation(program, "u_Inflate")
        uMode = GLES20.glGetUniformLocation(program, "u_Mode")
        uGlow = GLES20.glGetUniformLocation(program, "u_Glow")
        uGlowPow = GLES20.glGetUniformLocation(program, "u_GlowPow")
        uCamPos = GLES20.glGetUniformLocation(program, "u_CamPos")
        uKey = GLES20.glGetUniformLocation(program, "u_Key")
        uUp = GLES20.glGetUniformLocation(program, "u_Up")

        // one index buffer shared by every tube: two triangles per side between neighbouring rings
        val s = Stroke3D.SIDES
        val idx = ShortArray((Stroke3D.MAX_RINGS - 1) * s * 6)
        var o = 0
        for (i in 0 until Stroke3D.MAX_RINGS - 1) {
            for (k in 0 until s) {
                val a = (i * s + k).toShort()
                val b = (i * s + (k + 1) % s).toShort()
                val c = ((i + 1) * s + k).toShort()
                val d = ((i + 1) * s + (k + 1) % s).toShort()
                idx[o++] = a; idx[o++] = b; idx[o++] = c
                idx[o++] = c; idx[o++] = b; idx[o++] = d
            }
        }
        val buf = ByteBuffer.allocateDirect(idx.size * 2).order(ByteOrder.nativeOrder()).asShortBuffer()
        buf.put(idx).position(0)
        val ids = IntArray(1)
        GLES20.glGenBuffers(1, ids, 0)
        ibo = ids[0]
        GLES20.glBindBuffer(GLES20.GL_ELEMENT_ARRAY_BUFFER, ibo)
        GLES20.glBufferData(GLES20.GL_ELEMENT_ARRAY_BUFFER, idx.size * 2, buf, GLES20.GL_STATIC_DRAW)
        GLES20.glBindBuffer(GLES20.GL_ELEMENT_ARRAY_BUFFER, 0)
    }

    /**
     * @param global extra transform of the whole drawing (two-finger turn / zoom)
     * @param scale size factor contained in [global]
     * @param minK smallest radius per metre of distance, so far lines never vanish
     */
    fun draw(
        strokes: List<Stroke3D>,
        global: FloatArray,
        scale: Float,
        view: FloatArray,
        proj: FloatArray,
        camPos: FloatArray,
        key: FloatArray,
        up: FloatArray,
        minK: Float,
    ) {
        if (strokes.isEmpty()) return
        GLES20.glEnable(GLES20.GL_DEPTH_TEST)
        GLES20.glDepthFunc(GLES20.GL_LEQUAL)
        GLES20.glDepthMask(true)
        GLES20.glEnable(GLES20.GL_CULL_FACE)
        GLES20.glCullFace(GLES20.GL_BACK)
        GLES20.glDisable(GLES20.GL_BLEND)

        GLES20.glUseProgram(program)
        GLES20.glUniformMatrix4fv(uView, 1, false, view, 0)
        GLES20.glUniformMatrix4fv(uProj, 1, false, proj, 0)
        GLES20.glUniform3f(uCamPos, camPos[0], camPos[1], camPos[2])
        GLES20.glUniform3f(uKey, key[0], key[1], key[2])
        GLES20.glUniform3f(uUp, up[0], up[1], up[2])
        GLES20.glUniform1f(uMinK, minK)
        GLES20.glBindBuffer(GLES20.GL_ELEMENT_ARRAY_BUFFER, ibo)
        GLES20.glEnableVertexAttribArray(aCenter)
        GLES20.glEnableVertexAttribArray(aNormal)
        GLES20.glEnableVertexAttribArray(aColor)

        // solid tubes (and the white-hot core of neon lines)
        var anyNeon = false
        for (s in strokes) {
            if (!prepare(s, global, scale)) continue
            val neon = s.style == DoodleStyle.NEON
            anyNeon = anyNeon || neon
            GLES20.glUniform1f(uMode, if (neon) 1f else 0f)
            GLES20.glUniform1f(uInflate, 1f)
            drawElements(s)
        }

        // neon glow: two soft shells around the core, added on top of the picture
        if (anyNeon) {
            GLES20.glDepthMask(false)
            GLES20.glEnable(GLES20.GL_BLEND)
            GLES20.glBlendFuncSeparate(GLES20.GL_ONE, GLES20.GL_ONE, GLES20.GL_ZERO, GLES20.GL_ONE)
            GLES20.glUniform1f(uMode, 2f)
            for (s in strokes) {
                if (s.style != DoodleStyle.NEON || !prepare(s, global, scale)) continue
                GLES20.glUniform1f(uInflate, 2.1f)
                GLES20.glUniform1f(uGlow, 0.55f)
                GLES20.glUniform1f(uGlowPow, 1.4f)
                drawElements(s)
                GLES20.glUniform1f(uInflate, 3.7f)
                GLES20.glUniform1f(uGlow, 0.22f)
                GLES20.glUniform1f(uGlowPow, 2.2f)
                drawElements(s)
            }
        }

        GLES20.glDisableVertexAttribArray(aCenter)
        GLES20.glDisableVertexAttribArray(aNormal)
        GLES20.glDisableVertexAttribArray(aColor)
        GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
        GLES20.glBindBuffer(GLES20.GL_ELEMENT_ARRAY_BUFFER, 0)
        GLES20.glDepthMask(true)
        GLES20.glDisable(GLES20.GL_BLEND)
        GLES20.glDisable(GLES20.GL_CULL_FACE)
        GLES20.glDisable(GLES20.GL_DEPTH_TEST)
    }

    /** Uploads the mesh if needed and sets the per-line uniforms. False if the line can't be shown. */
    private fun prepare(s: Stroke3D, global: FloatArray, scale: Float): Boolean {
        if (s.count == 0) return false
        val anchor = s.anchor
        if (anchor != null) {
            if (anchor.trackingState != TrackingState.TRACKING) return false
            anchor.pose.toMatrix(anchorM, 0)
            Matrix.multiplyMM(model, 0, global, 0, anchorM, 0)
        } else {
            System.arraycopy(global, 0, model, 0, 16)
        }
        upload(s)
        GLES20.glUniformMatrix4fv(uModel, 1, false, model, 0)
        GLES20.glUniform1f(uRadius, s.radius * scale)
        val stride = Stroke3D.FLOATS * 4
        GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, s.vbo)
        GLES20.glVertexAttribPointer(aCenter, 3, GLES20.GL_FLOAT, false, stride, 0)
        GLES20.glVertexAttribPointer(aNormal, 3, GLES20.GL_FLOAT, false, stride, 3 * 4)
        GLES20.glVertexAttribPointer(aColor, 3, GLES20.GL_FLOAT, false, stride, 6 * 4)
        return true
    }

    private fun drawElements(s: Stroke3D) {
        val n = (s.ringCount - 1) * Stroke3D.SIDES * 6
        if (n > 0) GLES20.glDrawElements(GLES20.GL_TRIANGLES, n, GLES20.GL_UNSIGNED_SHORT, 0)
    }

    private fun upload(s: Stroke3D) {
        if (!s.dirty && s.vbo != 0) return
        if (s.vbo == 0) {
            val ids = IntArray(1)
            GLES20.glGenBuffers(1, ids, 0)
            s.vbo = ids[0]
        }
        val data = s.buildMesh()
        var buf = scratch
        if (buf == null || buf.capacity() < data.size) {
            buf = GlUtil.floats(maxOf(data.size, 16 * 1024))
            scratch = buf
        }
        buf.clear()
        buf.put(data).position(0)
        GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, s.vbo)
        GLES20.glBufferData(GLES20.GL_ARRAY_BUFFER, data.size * 4, buf, GLES20.GL_DYNAMIC_DRAW)
        s.dirty = false
    }

    /** Reused upload buffer (the line being drawn is re-sent every frame). */
    private var scratch: FloatBuffer? = null

    fun release(s: Stroke3D) {
        if (s.vbo != 0) {
            GLES20.glDeleteBuffers(1, intArrayOf(s.vbo), 0)
            s.vbo = 0
        }
    }

    private companion object {
        const val VS = """
            uniform mat4 u_Model;
            uniform mat4 u_View;
            uniform mat4 u_Proj;
            uniform float u_Radius;
            uniform float u_MinK;
            uniform float u_Inflate;
            attribute vec3 a_Center;
            attribute vec3 a_Normal;
            attribute vec3 a_Color;
            varying vec3 v_N;
            varying vec3 v_W;
            varying vec3 v_Color;
            void main() {
                vec4 c = u_Model * vec4(a_Center, 1.0);
                vec3 n = normalize((u_Model * vec4(a_Normal, 0.0)).xyz);
                float depth = max(-(u_View * c).z, 0.001);
                float r = max(u_Radius, u_MinK * depth) * u_Inflate;
                vec3 w = c.xyz + n * r;
                v_N = n;
                v_W = w;
                v_Color = a_Color;
                gl_Position = u_Proj * (u_View * vec4(w, 1.0));
            }
        """

        const val FS = """
            #ifdef GL_FRAGMENT_PRECISION_HIGH
            precision highp float;
            #else
            precision mediump float;
            #endif
            uniform float u_Mode;
            uniform float u_Glow;
            uniform float u_GlowPow;
            uniform vec3 u_CamPos;
            uniform vec3 u_Key;
            uniform vec3 u_Up;
            varying vec3 v_N;
            varying vec3 v_W;
            varying vec3 v_Color;
            void main() {
                vec3 N = normalize(v_N);
                vec3 V = normalize(u_CamPos - v_W);
                float facing = clamp(dot(N, V), 0.0, 1.0);
                if (u_Mode > 1.5) {
                    // glow shell: strongest in front of the core, fading to the edge
                    float g = pow(facing, u_GlowPow) * u_Glow;
                    gl_FragColor = vec4(v_Color * g, 0.0);
                    return;
                }
                if (u_Mode > 0.5) {
                    // neon core: lit from inside, white-hot in the middle
                    vec3 core = mix(v_Color, vec3(1.0), 0.35 + 0.6 * facing * facing);
                    gl_FragColor = vec4(core, 1.0);
                    return;
                }
                // glossy paint: sky/ground ambient, a key light from above, a soft fill from
                // the viewer, a sharp highlight and a rim light that shows the round shape
                vec3 albedo = v_Color * v_Color;
                float hemi = dot(N, u_Up) * 0.5 + 0.5;
                vec3 ambient = mix(vec3(0.10, 0.10, 0.11), vec3(0.38, 0.40, 0.44), hemi);
                float diff = max(dot(N, u_Key), 0.0);
                vec3 H = normalize(u_Key + V);
                float spec = pow(max(dot(N, H), 0.0), 70.0) * 0.75;
                float sheen = pow(facing, 14.0) * 0.12;
                float rim = pow(1.0 - facing, 3.0) * 0.30;
                vec3 lit = albedo * (ambient + diff * 0.95 + facing * 0.28)
                    + vec3(spec + sheen) + rim * (albedo * 0.7 + 0.06);
                lit = lit * 1.3 / (1.0 + lit * 0.3);
                gl_FragColor = vec4(sqrt(lit), 1.0);
            }
        """
    }
}
