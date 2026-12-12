package com.yadnegar.notes.ar

import android.graphics.SurfaceTexture
import android.hardware.camera2.CameraCharacteristics
import android.opengl.GLES11Ext
import android.opengl.GLES20
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.Surface
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.camera2.interop.Camera2CameraInfo
import androidx.camera.camera2.interop.ExperimentalCamera2Interop
import androidx.camera.core.CameraSelector
import androidx.camera.core.Preview
import androidx.camera.core.SurfaceRequest
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.core.content.ContextCompat
import kotlin.math.abs
import kotlin.math.atan
import kotlin.math.max
import kotlin.math.tan

/**
 * The back or front camera (CameraX) streamed into an OpenGL texture, drawn full screen with
 * the same crop the user sees, plus a projection matrix that matches the real lens. Used by the
 * simple AR mode so camera and 3D lines are drawn together (and photos and videos contain both).
 * The front camera is shown as a mirror image, like every selfie camera.
 */
class CameraFeed(private val activity: AppCompatActivity, private val front: Boolean = false) {

    var onError: (() -> Unit)? = null

    private val main = Handler(Looper.getMainLooper())
    private val executor = ContextCompat.getMainExecutor(activity)
    private var started = false

    // shared between threads
    @Volatile private var surfaceTexture: SurfaceTexture? = null
    @Volatile private var frameAvailable = false
    @Volatile private var bufferW = 0
    @Volatile private var bufferH = 0
    /** Field of view along the long side of the picture (radians). */
    @Volatile private var fovLong = Math.toRadians(66.0).toFloat()
    /** The real lens is known (or the camera failed and we go on without it). */
    @Volatile private var lensKnown = false
    private var glCreatedAt = 0L

    // zoom done by the camera itself (lens switch or sensor crop: sharper than cropping the picture)
    private var camera: androidx.camera.core.Camera? = null
    private var provider: ProcessCameraProvider? = null
    private var preview: Preview? = null
    private var released = false
    /** Zoom of the pictures the camera delivers now. */
    @Volatile var zoomRatio = 1f
        private set
    @Volatile private var maxZoom = 1f
    private var wantedZoom = 1f

    // GL thread
    private var texId = 0
    private var program = 0
    private var aPos = 0
    private var aTex = 0
    private var uTex = 0
    private var uSt = 0
    @Volatile private var hasFrame = false
    private val st = FloatArray(16).also { android.opengl.Matrix.setIdentityM(it, 0) }
    private val quad = GlUtil.floats(floatArrayOf(-1f, -1f, 1f, -1f, -1f, 1f, 1f, 1f))
    private val texCoords = GlUtil.floats(8)
    private val tc = FloatArray(8)

    // ---------- main thread ----------

    fun start() {
        if (started) return
        started = true
        bind()
    }

    @androidx.annotation.OptIn(ExperimentalCamera2Interop::class)
    private fun bind() {
        if (surfaceTexture == null) return // bind() runs again once the GL texture exists
        val future = ProcessCameraProvider.getInstance(activity)
        future.addListener({
            try {
                if (released) return@addListener
                val provider = future.get()
                val preview = Preview.Builder()
                    .setResolutionSelector(
                        ResolutionSelector.Builder()
                            .setAspectRatioStrategy(AspectRatioStrategy.RATIO_4_3_FALLBACK_AUTO_STRATEGY)
                            .build(),
                    )
                    .build()
                preview.setSurfaceProvider(executor) { provide(it) }
                provider.unbindAll()
                val selector = if (front) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
                val camera = provider.bindToLifecycle(activity, selector, preview)
                this.camera = camera
                this.provider = provider
                this.preview = preview
                camera.cameraInfo.zoomState.observe(activity) { z ->
                    zoomRatio = z.zoomRatio
                    maxZoom = z.maxZoomRatio
                }
                if (wantedZoom != 1f) setZoom(wantedZoom)
                // real lens field of view, so lines stay put while the phone turns
                val info = Camera2CameraInfo.from(camera.cameraInfo)
                val focal = info.getCameraCharacteristic(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS)?.firstOrNull()
                val sensor = info.getCameraCharacteristic(CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE)
                if (focal != null && sensor != null && focal > 0f) {
                    fovLong = 2f * atan(max(sensor.width, sensor.height) / (2f * focal))
                }
                Log.i(TAG, "lens fov ${Math.toDegrees(fovLong.toDouble())}")
                lensKnown = true
            } catch (e: Exception) {
                Log.w(TAG, "camera", e)
                lensKnown = true
                onError?.invoke()
            }
        }, executor)
    }

    private fun provide(request: SurfaceRequest) {
        val tex = surfaceTexture
        if (tex == null) {
            request.willNotProvideSurface()
            return
        }
        val res = request.resolution
        tex.setDefaultBufferSize(res.width, res.height)
        bufferW = res.width
        bufferH = res.height
        val surface = Surface(tex)
        Log.i(TAG, "camera picture ${res.width}x${res.height}")
        request.provideSurface(surface, executor) {
            Log.i(TAG, "camera surface done: ${it.resultCode}")
            surface.release()
        }
    }

    /** Asks the camera for zoom [ratio] (as far as it can; the rest is done by cropping). Main thread. */
    fun setZoom(ratio: Float) {
        wantedZoom = ratio
        val c = camera ?: return
        val r = ratio.coerceIn(1f, maxOf(1f, maxZoom))
        if (r == zoomRatio) return
        try {
            c.cameraControl.setZoomRatio(r)
        } catch (e: Exception) {
            Log.w(TAG, "zoom", e)
        }
    }

    /** Stops this camera picture (another engine, or the screen closes). Main thread. */
    fun release() {
        released = true
        // the camera stops sending pictures before the surface they go to is gone
        try {
            preview?.let { provider?.unbind(it) }
        } catch (e: Exception) {
            Log.w(TAG, "unbind", e)
        }
        preview = null
        provider = null
        camera = null
        surfaceTexture?.release()
        surfaceTexture = null
    }

    // ---------- GL thread ----------

    fun createGl() {
        val t = IntArray(1)
        GLES20.glGenTextures(1, t, 0)
        texId = t[0]
        val target = GLES11Ext.GL_TEXTURE_EXTERNAL_OES
        GLES20.glBindTexture(target, texId)
        GLES20.glTexParameteri(target, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glTexParameteri(target, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glTexParameteri(target, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(target, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
        program = GlUtil.program(VS, FS)
        aPos = GLES20.glGetAttribLocation(program, "a_Position")
        aTex = GLES20.glGetAttribLocation(program, "a_TexCoord")
        uTex = GLES20.glGetUniformLocation(program, "u_Texture")
        uSt = GLES20.glGetUniformLocation(program, "u_St")

        val old = surfaceTexture
        surfaceTexture = SurfaceTexture(texId).apply {
            setOnFrameAvailableListener { frameAvailable = true }
        }
        hasFrame = false
        glCreatedAt = android.os.SystemClock.uptimeMillis()
        main.post {
            old?.release()
            if (started) bind()
        }
    }

    /**
     * True once lines can be placed: the lens and the picture size are known, so the
     * projection will not change any more. Gives up waiting after a few seconds.
     */
    val ready: Boolean
        get() = live || glCreatedAt > 0 && android.os.SystemClock.uptimeMillis() - glCreatedAt > 8000

    /** The camera picture is on screen and the lens is known. */
    val live: Boolean get() = lensKnown && hasFrame

    /** Latches the newest camera picture. */
    fun update() {
        if (!frameAvailable) return
        frameAvailable = false
        try {
            surfaceTexture?.updateTexImage()
            surfaceTexture?.getTransformMatrix(st)
            if (!hasFrame) Log.i(TAG, "first camera frame, transform ${st.joinToString()}")
            hasFrame = true
        } catch (e: Exception) {
            Log.w(TAG, "camera frame", e)
        }
    }

    /**
     * Size of the picture as it appears upright on the screen, and how much of it is visible:
     * returns [displayW, displayH, scale] where scale = screen pixels per picture pixel.
     */
    private fun layout(w: Int, h: Int, rotation: Int): FloatArray {
        var bw = bufferW.toFloat()
        var bh = bufferH.toFloat()
        if (bw <= 0f || bh <= 0f) {
            bw = 4f
            bh = 3f
        }
        // the camera already rotates its picture to the phone's natural orientation;
        // the texture transform tells whether that swapped width and height
        val swapped = abs(st[0]) < abs(st[4])
        var iw = if (swapped) bh else bw
        var ih = if (swapped) bw else bh
        if (!hasFrame) {
            // until the first frame: assume a portrait 3:4 picture
            iw = minOf(bw, bh)
            ih = max(bw, bh)
        }
        if (rotation == Surface.ROTATION_90 || rotation == Surface.ROTATION_270) {
            val tmp = iw
            iw = ih
            ih = tmp
        }
        val scale = max(w / iw, h / ih)
        return floatArrayOf(iw, ih, scale)
    }

    /** Projection matching the lens (at camera zoom [cameraZoom]) and the crop shown on screen. */
    fun projection(out: FloatArray, w: Int, h: Int, rotation: Int, near: Float, far: Float, cameraZoom: Float = 1f) {
        val (iw, ih, scale) = layout(w, h, rotation)
        val fImage = (max(iw, ih) / 2f) / tan(fovLong / 2f)
        val f = fImage * scale * cameraZoom
        java.util.Arrays.fill(out, 0f)
        out[0] = 2f * f / w
        out[5] = 2f * f / h
        out[10] = -(far + near) / (far - near)
        out[11] = -1f
        out[14] = -2f * far * near / (far - near)
    }

    /**
     * Draws the picture over the whole viewport; [zoom] crops into its middle. The front camera's
     * picture is shown as a mirror image.
     */
    fun draw(w: Int, h: Int, rotation: Int, zoom: Float = 1f) {
        if (!hasFrame) return
        val (iw, ih, scale) = layout(w, h, rotation)
        val fx = w / (iw * scale) / zoom
        val fy = h / (ih * scale) / zoom
        // SurfaceTexture transforms normally flip the rows (det < 0); a camera that already
        // delivers a mirror image (most front cameras) cancels that out
        val alreadyMirrored = st[0] * st[5] - st[1] * st[4] > 0f
        val flip = front && !alreadyMirrored
        // screen corners (GL order: bottom-left, bottom-right, top-left, top-right)
        val corners = floatArrayOf(0f, 0f, 1f, 0f, 0f, 1f, 1f, 1f)
        for (i in 0 until 4) {
            val cx = if (flip) 1f - corners[i * 2] else corners[i * 2]
            val sx = 0.5f + (cx - 0.5f) * fx
            val sy = 0.5f + (corners[i * 2 + 1] - 0.5f) * fy
            // screen orientation -> phone's natural orientation
            val (u, v) = when (rotation) {
                Surface.ROTATION_90 -> sy to 1f - sx
                Surface.ROTATION_180 -> 1f - sx to 1f - sy
                Surface.ROTATION_270 -> 1f - sy to sx
                else -> sx to sy
            }
            tc[i * 2] = u
            tc[i * 2 + 1] = v
        }
        texCoords.position(0)
        texCoords.put(tc).position(0)

        GLES20.glDisable(GLES20.GL_DEPTH_TEST)
        GLES20.glDepthMask(false)
        GLES20.glDisable(GLES20.GL_BLEND)
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, texId)
        GLES20.glUseProgram(program)
        GLES20.glUniform1i(uTex, 0)
        GLES20.glUniformMatrix4fv(uSt, 1, false, st, 0)
        quad.position(0)
        GLES20.glVertexAttribPointer(aPos, 2, GLES20.GL_FLOAT, false, 0, quad)
        GLES20.glVertexAttribPointer(aTex, 2, GLES20.GL_FLOAT, false, 0, texCoords)
        GLES20.glEnableVertexAttribArray(aPos)
        GLES20.glEnableVertexAttribArray(aTex)
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
        GLES20.glDisableVertexAttribArray(aPos)
        GLES20.glDisableVertexAttribArray(aTex)
        GLES20.glDepthMask(true)
    }

    private companion object {
        const val TAG = "YadnegarCam"
        const val VS = """
            attribute vec4 a_Position;
            attribute vec2 a_TexCoord;
            uniform mat4 u_St;
            varying vec2 v_TexCoord;
            void main() {
                gl_Position = a_Position;
                v_TexCoord = (u_St * vec4(a_TexCoord, 0.0, 1.0)).xy;
            }
        """
        const val FS = """
            #extension GL_OES_EGL_image_external : require
            precision mediump float;
            varying vec2 v_TexCoord;
            uniform samplerExternalOES u_Texture;
            void main() {
                gl_FragColor = vec4(texture2D(u_Texture, v_TexCoord).rgb, 1.0);
            }
        """
    }
}
