package com.yadnegar.notes.util

import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.view.View
import android.widget.LinearLayout
import androidx.core.graphics.ColorUtils
import kotlin.math.roundToInt

/** A row of round color swatches with a ring around the selected one. */
object ColorDots {

    val DRAW_COLORS = intArrayOf(
        0xFF1C1B1F.toInt(), 0xFFFFFFFF.toInt(), 0xFF8E8E93.toInt(), 0xFFF44336.toInt(),
        0xFFFF9800.toInt(), 0xFFFFEB3B.toInt(), 0xFF8BC34A.toInt(), 0xFF4CAF50.toInt(),
        0xFF009688.toInt(), 0xFF00BCD4.toInt(), 0xFF2196F3.toInt(), 0xFF3F51B5.toInt(),
        0xFF9C27B0.toInt(), 0xFFE91E63.toInt(), 0xFF795548.toInt(),
    )

    val AR_COLORS = intArrayOf(
        0xFFFFFFFF.toInt(), 0xFFFFEB3B.toInt(), 0xFFFF9800.toInt(), 0xFFFF3B30.toInt(),
        0xFFFF2D95.toInt(), 0xFFAF52DE.toInt(), 0xFF5856D6.toInt(), 0xFF0A84FF.toInt(),
        0xFF32D7F0.toInt(), 0xFF34C759.toInt(), 0xFF1C1B1F.toInt(),
    )

    fun populate(
        row: LinearLayout,
        colors: IntArray,
        selected: Int,
        ringColor: Int,
        sizeDp: Int = 36,
        onPick: (Int) -> Unit,
    ) {
        row.removeAllViews()
        val d = row.resources.displayMetrics.density
        val size = (sizeDp * d).roundToInt()
        colors.forEach { c ->
            val v = View(row.context)
            v.layoutParams = LinearLayout.LayoutParams(size, size).apply {
                marginStart = (4 * d).roundToInt()
                marginEnd = (4 * d).roundToInt()
            }
            v.tag = c
            v.isClickable = true
            v.contentDescription = String.format("#%06X", c and 0xFFFFFF)
            v.setOnClickListener {
                select(row, c, ringColor)
                onPick(c)
            }
            row.addView(v)
        }
        select(row, selected, ringColor)
    }

    fun select(row: LinearLayout, color: Int, ringColor: Int) {
        val d = row.resources.displayMetrics.density
        for (i in 0 until row.childCount) {
            val v = row.getChildAt(i)
            val c = v.tag as? Int ?: continue
            v.background = dot(c, c == color, ringColor, d)
        }
    }

    private fun dot(color: Int, selected: Boolean, ringColor: Int, d: Float): LayerDrawable {
        val ring = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(Color.TRANSPARENT)
            if (selected) setStroke((2.5f * d).roundToInt(), ringColor)
        }
        val light = ColorUtils.calculateLuminance(color) > 0.8
        val fill = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(color)
            setStroke((1 * d).roundToInt(), if (light) 0x33000000 else 0x33FFFFFF)
        }
        val inset = ((if (selected) 5 else 3) * d).roundToInt()
        return LayerDrawable(arrayOf(ring, fill)).apply { setLayerInset(1, inset, inset, inset, inset) }
    }
}
