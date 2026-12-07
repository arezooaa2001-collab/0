package com.yadnegar.notes.ar

import android.opengl.GLES20
import android.opengl.Matrix
import com.google.ar.core.TrackingState

/**
 * Renders strokes as soft, camera-facing ribbons with real-world thickness
 * (lines look thinner as you step away, like a real object).
 */
class LineRenderer {
    private var program = 0
    private var aPos = 0
    private var aTan = 0
    private var aSide = 0
    private var aWidth = 0
    private var aColor = 0
    private var uModelView = 0
    private var uProj = 0
    private var uHalfWidth = 0
    private var uStyle = 0

    private val model = FloatArray(16)
    private val modelView = FloatArray(16)

    fun create() {
        program = GlUtil.program(VS, FS)
        aPos = GLES20.glGetAttribLocation(program, "a_Pos")
        aTan = GLES20.glGetAttribLocation(program, "a_Tan")
        aSide = GLES20.glGetAttribLocation(program, "a_Side")
        aWidth = GLES20.glGetAttribLocation(program, "a_Width")
        aColor = GLES20.glGetAttribLocation(program, "a_Color")
        uModelView = GLES20.glGetUniformLocation(program, "u_ModelView")
        uProj = GLES20.glGetUniformLocation(program, "u_Proj")
        uHalfWidth = GLES20.glGetUniformLocation(program, "u_HalfWidth")
        uStyle = GLES20.glGetUniformLocation(program, "u_Style")
    }

    fun draw(strokes: List<ArStroke>, view: FloatArray, proj: FloatArray) {
        if (strokes.isEmpty()) return
        GLES20.glDisable(GLES20.GL_DEPTH_TEST)
        GLES20.glDisable(GLES20.GL_CULL_FACE)
        GLES20.glDepthMask(false)
        GLES20.glEnable(GLES20.GL_BLEND)
        GLES20.glUseProgram(program)
        GLES20.glUniformMatrix4fv(uProj, 1, false, proj, 0)

        val stride = ArStroke.FLOATS * 4
        for (s in strokes) {
            if (s.points.size < 2) continue
            if (s.anchor.trackingState != TrackingState.TRACKING) continue
            upload(s)

            s.anchor.pose.toMatrix(model, 0)
            Matrix.multiplyMM(modelView, 0, view, 0, model, 0)
            GLES20.glUniformMatrix4fv(uModelView, 1, false, modelView, 0)

            val neon = s.style == DoodleStyle.NEON
            GLES20.glUniform1f(uHalfWidth, if (neon) s.halfWidth * 2.6f else s.halfWidth)
            GLES20.glUniform1f(uStyle, if (neon) 1f else 0f)
            if (neon) {
                // additive glow, but keep the picture fully opaque for photos
                GLES20.glBlendFuncSeparate(GLES20.GL_SRC_ALPHA, GLES20.GL_ONE, GLES20.GL_ZERO, GLES20.GL_ONE)
            } else {
                GLES20.glBlendFuncSeparate(
                    GLES20.GL_SRC_ALPHA, GLES20.GL_ONE_MINUS_SRC_ALPHA,
                    GLES20.GL_ONE, GLES20.GL_ONE_MINUS_SRC_ALPHA,
                )
            }

            GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, s.vbo)
            GLES20.glVertexAttribPointer(aPos, 3, GLES20.GL_FLOAT, false, stride, 0)
            GLES20.glVertexAttribPointer(aTan, 3, GLES20.GL_FLOAT, false, stride, 3 * 4)
            GLES20.glVertexAttribPointer(aSide, 1, GLES20.GL_FLOAT, false, stride, 6 * 4)
            GLES20.glVertexAttribPointer(aWidth, 1, GLES20.GL_FLOAT, false, stride, 7 * 4)
            GLES20.glVertexAttribPointer(aColor, 4, GLES20.GL_FLOAT, false, stride, 8 * 4)
            GLES20.glEnableVertexAttribArray(aPos)
            GLES20.glEnableVertexAttribArray(aTan)
            GLES20.glEnableVertexAttribArray(aSide)
            GLES20.glEnableVertexAttribArray(aWidth)
            GLES20.glEnableVertexAttribArray(aColor)
            GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, s.vertexCount)
        }
        GLES20.glDisableVertexAttribArray(aPos)
        GLES20.glDisableVertexAttribArray(aTan)
        GLES20.glDisableVertexAttribArray(aSide)
        GLES20.glDisableVertexAttribArray(aWidth)
        GLES20.glDisableVertexAttribArray(aColor)
        GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
        GLES20.glDisable(GLES20.GL_BLEND)
        GLES20.glDepthMask(true)
    }

    private fun upload(s: ArStroke) {
        if (!s.dirty && s.vbo != 0) return
        if (s.vbo == 0) {
            val ids = IntArray(1)
            GLES20.glGenBuffers(1, ids, 0)
            s.vbo = ids[0]
        }
        val data = s.vertices()
        val buf = GlUtil.floats(data)
        GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, s.vbo)
        GLES20.glBufferData(GLES20.GL_ARRAY_BUFFER, data.size * 4, buf, GLES20.GL_DYNAMIC_DRAW)
        s.vertexCount = data.size / ArStroke.FLOATS
        s.dirty = false
    }

    private companion object {
        const val VS = """
            uniform mat4 u_ModelView;
            uniform mat4 u_Proj;
            uniform float u_HalfWidth;
            attribute vec3 a_Pos;
            attribute vec3 a_Tan;
            attribute float a_Side;
            attribute float a_Width;
            attribute vec4 a_Color;
            varying float v_Side;
            varying vec4 v_Color;
            void main() {
                vec4 p = u_ModelView * vec4(a_Pos, 1.0);
                vec3 t = (u_ModelView * vec4(a_Tan, 0.0)).xyz;
                vec3 eye = normalize(p.xyz);
                vec3 n = cross(t, eye);
                float len = length(n);
                n = len > 0.00001 ? n / len : vec3(0.0, 1.0, 0.0);
                p.xyz += n * a_Side * u_HalfWidth * a_Width;
                gl_Position = u_Proj * p;
                v_Side = a_Side;
                v_Color = a_Color;
            }
        """
        const val FS = """
            precision mediump float;
            uniform float u_Style;
            varying float v_Side;
            varying vec4 v_Color;
            void main() {
                float d = abs(v_Side);
                if (u_Style > 0.5) {
                    float core = 1.0 - smoothstep(0.16, 0.34, d);
                    float glow = (1.0 - d) * (1.0 - d);
                    vec3 c = mix(v_Color.rgb, vec3(1.0), core * 0.85);
                    gl_FragColor = vec4(c, clamp(core + glow * 0.95, 0.0, 1.0));
                } else {
                    float a = 1.0 - smoothstep(0.72, 1.0, d);
                    gl_FragColor = vec4(v_Color.rgb, v_Color.a * a);
                }
            }
        """
    }
}
