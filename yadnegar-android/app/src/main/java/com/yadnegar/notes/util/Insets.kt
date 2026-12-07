package com.yadnegar.notes.util

import android.view.View
import android.view.ViewGroup
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.updateLayoutParams
import androidx.core.view.updatePadding
import com.yadnegar.notes.R

/** Bar / keyboard sizes handed to a screen so it can lay itself out edge-to-edge. */
data class Bars(val left: Int, val top: Int, val right: Int, val bottom: Int, val ime: Int)

/**
 * Calls [block] whenever the system bars or keyboard change size.
 * The insets are consumed here, so children do not apply them twice.
 */
fun View.onBars(block: (Bars) -> Unit) {
    ViewCompat.setOnApplyWindowInsetsListener(this) { _, insets ->
        val b = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
        val ime = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
        block(Bars(b.left, b.top, b.right, b.bottom, ime))
        WindowInsetsCompat.CONSUMED
    }
    if (isAttachedToWindow) ViewCompat.requestApplyInsets(this)
}

/** Remembers the padding from XML so insets are added to it, not stacked. */
fun View.basePadding(): IntArray {
    val tag = getTag(R.id.tag_base_padding)
    if (tag is IntArray) return tag
    val p = intArrayOf(paddingLeft, paddingTop, paddingRight, paddingBottom)
    setTag(R.id.tag_base_padding, p)
    return p
}

fun View.padWith(left: Int = 0, top: Int = 0, right: Int = 0, bottom: Int = 0) {
    val p = basePadding()
    updatePadding(p[0] + left, p[1] + top, p[2] + right, p[3] + bottom)
}

fun View.marginBottom(px: Int) {
    updateLayoutParams<ViewGroup.MarginLayoutParams> { bottomMargin = px }
}
