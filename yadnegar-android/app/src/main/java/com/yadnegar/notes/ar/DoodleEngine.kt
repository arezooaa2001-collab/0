package com.yadnegar.notes.ar

import android.graphics.Bitmap
import android.view.MotionEvent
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
    /** Receives a string resource with a hint for the user (called on the main thread). */
    var onHint: ((Int) -> Unit)?
    /** Called once, on the main thread, when the first line is finished. */
    var onFirstStroke: (() -> Unit)?

    fun onTouch(e: MotionEvent)
    fun undo()
    fun clear()
    /** Takes a picture of camera + drawing. Callback runs on the main thread. */
    fun capture(callback: (Bitmap?) -> Unit)
    fun resume()
    fun pause()
    fun destroy()
}
