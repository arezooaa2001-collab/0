package com.yadnegar.notes.ar

import android.graphics.Bitmap
import android.view.MotionEvent
import android.view.Surface
import android.view.View

enum class DoodleStyle { NORMAL, NEON, RAINBOW }

/** On-screen thickness of a new line for the size slider value (0..1), in dp. */
fun penDiameterDp(size: Float) = 5f + size * 31f

/** What the AR screen needs from a drawing engine (full ARCore or the simple sensor mode). */
interface DoodleEngine {
    val view: View
    var color: Int
    var style: DoodleStyle
    /** 0..1 from the size slider. */
    var size: Float
    /** A line that ends where it started becomes a filled 3D shape. */
    var fill: Boolean
    /** Wanted zoom (1 = none); the picture glides there like a camera lens. */
    var zoom: Float
    /** Front (selfie) camera. */
    val front: Boolean
    /** Receives a string resource with a hint for the user (called on the main thread). */
    var onHint: ((Int) -> Unit)?
    /** Called once, on the main thread, when the first line is finished. */
    var onFirstStroke: (() -> Unit)?
    /**
     * The whole drawing went out of the picture (true) or came back (false), on the main thread.
     * The angle (degrees, 0 = right, 90 = down) says which way it is from the middle of the screen.
     */
    var onOffscreen: ((Boolean, Float) -> Unit)?

    fun onTouch(e: MotionEvent)
    /** Brings the drawing back in front of the camera (it glides there) and keeps it there. */
    fun recenter()
    fun undo()
    fun clear()
    /** Takes a picture of camera + drawing. Callback runs on the main thread. */
    fun capture(callback: (Bitmap?) -> Unit)

    /**
     * Starts drawing every frame into [surface] too (a video encoder), [width] x [height].
     * [done] runs on the main thread with false if that is not possible.
     */
    fun startRecording(surface: Surface, width: Int, height: Int, done: (Boolean) -> Unit)

    /** Stops drawing into the video; [done] runs on the main thread once the surface is free. */
    fun stopRecording(done: () -> Unit)

    fun resume()
    fun pause()
    fun destroy()
}
