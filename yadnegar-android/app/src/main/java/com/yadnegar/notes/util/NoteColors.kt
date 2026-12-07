package com.yadnegar.notes.util

import android.content.Context
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.GridLayout
import android.widget.ImageView
import androidx.core.content.ContextCompat
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.yadnegar.notes.R
import kotlin.math.roundToInt

object NoteColors {
    private val ids = intArrayOf(
        R.color.note_0, R.color.note_1, R.color.note_2, R.color.note_3, R.color.note_4,
        R.color.note_5, R.color.note_6, R.color.note_7, R.color.note_8, R.color.note_9,
    )

    fun get(context: Context, index: Int): Int =
        ContextCompat.getColor(context, ids[index.coerceIn(0, ids.lastIndex)])

    fun pick(context: Context, current: Int, onPick: (Int) -> Unit) {
        val d = context.resources.displayMetrics.density
        val grid = GridLayout(context).apply {
            columnCount = 5
            val p = (20 * d).roundToInt()
            setPadding(p, p, p, 0)
        }
        val dialog = MaterialAlertDialogBuilder(context)
            .setTitle(R.string.color)
            .setView(grid)
            .setNegativeButton(R.string.close, null)
            .create()
        ids.indices.forEach { i ->
            val size = (48 * d).roundToInt()
            val cell = FrameLayout(context).apply {
                layoutParams = GridLayout.LayoutParams().apply {
                    width = size
                    height = size
                    val m = (5 * d).roundToInt()
                    setMargins(m, m, m, m)
                }
                background = GradientDrawable().apply {
                    shape = GradientDrawable.OVAL
                    setColor(get(context, i))
                    setStroke(
                        ((if (i == current) 3 else 1) * d).roundToInt(),
                        if (i == current) ContextCompat.getColor(context, R.color.brand)
                        else ContextCompat.getColor(context, R.color.outline),
                    )
                }
                isClickable = true
                isFocusable = true
                setOnClickListener {
                    onPick(i)
                    dialog.dismiss()
                }
            }
            if (i == current) {
                cell.addView(ImageView(context).apply {
                    setImageResource(R.drawable.ic_check)
                    setColorFilter(ContextCompat.getColor(context, R.color.brand))
                }, FrameLayout.LayoutParams((24 * d).roundToInt(), (24 * d).roundToInt(), Gravity.CENTER))
            }
            cell.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
            grid.addView(cell)
        }
        dialog.show()
    }
}
