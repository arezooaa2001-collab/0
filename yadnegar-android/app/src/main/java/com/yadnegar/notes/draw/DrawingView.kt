package com.yadnegar.notes.draw

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RectF
import android.util.AttributeSet
import android.view.MotionEvent
import android.view.View
import androidx.core.graphics.ColorUtils
import kotlin.math.max
import kotlin.math.min

/**
 * Finger drawing canvas.
 *
 * Picture = base (white paper or a photo) + a transparent "ink" layer.
 * Every stroke is kept so it can be undone / redone; the eraser only removes ink,
 * never the photo underneath.
 */
class DrawingView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : View(context, attrs) {

    enum class Tool { PEN, MARKER, NEON, ERASER, CLEAR_ALL }

    private class Stroke(val path: Path, val tool: Tool, val color: Int, val width: Float)

    var tool = Tool.PEN
    var color = Color.BLACK
    /** Brush size in dp (on screen). */
    var brushDp = 6f
    var onHistoryChanged: (() -> Unit)? = null

    var modified = false
        private set

    private var base: Bitmap? = null
    private var initialInk: Bitmap? = null
    private var ink: Bitmap? = null
    private var inkCanvas: Canvas? = null
    private var imgW = 0
    private var imgH = 0
    private var configured = false

    private val strokes = ArrayList<Stroke>()
    private val undone = ArrayList<Stroke>()
    private var current: Stroke? = null
    private var lastX = 0f
    private var lastY = 0f
    private var moved = false

    private val toView = Matrix()
    private val toImage = Matrix()
    private val pts = FloatArray(2)
    private val imageRect = RectF()

    private val paperPaint = Paint().apply { color = Color.WHITE }
    private val bitmapPaint = Paint(Paint.FILTER_BITMAP_FLAG)
    private val shadowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0x22000000
        maskFilter = null
    }
    private val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.DITHER_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
    }
    private val clearMode = PorterDuffXfermode(PorterDuff.Mode.CLEAR)

    val canUndo get() = strokes.isNotEmpty()
    val canRedo get() = undone.isNotEmpty()
    val hasBase get() = base != null

    /** Call once with the picture to edit (both null = new blank page). */
    fun setup(baseBitmap: Bitmap?, inkBitmap: Bitmap?) {
        base = baseBitmap
        initialInk = inkBitmap
        configured = true
        init()
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        init()
        computeMatrix()
    }

    private fun init() {
        if (!configured || width == 0 || height == 0 || ink != null) return
        val src = base ?: initialInk
        if (src != null) {
            imgW = src.width
            imgH = src.height
        } else {
            // new page: same shape as the screen area, capped for memory
            val scale = min(1f, 2048f / max(width, height))
            imgW = (width * scale).toInt()
            imgH = (height * scale).toInt()
        }
        ink = Bitmap.createBitmap(imgW, imgH, Bitmap.Config.ARGB_8888).also { inkCanvas = Canvas(it) }
        initialInk?.let { inkCanvas!!.drawBitmap(it, 0f, 0f, null) }
        computeMatrix()
        invalidate()
    }

    private fun computeMatrix() {
        if (imgW == 0 || width == 0) return
        val s = min(width.toFloat() / imgW, height.toFloat() / imgH)
        val dx = (width - imgW * s) / 2f
        val dy = (height - imgH * s) / 2f
        toView.reset()
        toView.postScale(s, s)
        toView.postTranslate(dx, dy)
        toView.invert(toImage)
        imageRect.set(dx, dy, dx + imgW * s, dy + imgH * s)
    }

    private fun scale(): Float {
        val v = FloatArray(9)
        toView.getValues(v)
        return v[Matrix.MSCALE_X]
    }

    override fun onDraw(canvas: Canvas) {
        val layer = ink ?: return
        // soft shadow under the page
        canvas.drawRoundRect(
            imageRect.left - 1, imageRect.top - 1, imageRect.right + 1, imageRect.bottom + 2,
            4f, 4f, shadowPaint,
        )
        canvas.save()
        canvas.concat(toView)
        val b = base
        if (b != null) canvas.drawBitmap(b, 0f, 0f, bitmapPaint)
        else canvas.drawRect(0f, 0f, imgW.toFloat(), imgH.toFloat(), paperPaint)
        canvas.drawBitmap(layer, 0f, 0f, bitmapPaint)
        current?.let { if (it.tool != Tool.ERASER) drawStroke(canvas, it) }
        canvas.restore()
    }

    private fun drawStroke(c: Canvas, s: Stroke) {
        val p = strokePaint
        p.xfermode = null
        p.maskFilter = null
        p.alpha = 255
        when (s.tool) {
            Tool.PEN -> {
                p.color = s.color
                p.strokeWidth = s.width
                c.drawPath(s.path, p)
            }
            Tool.MARKER -> {
                p.color = ColorUtils.setAlphaComponent(s.color, 110)
                p.strokeWidth = s.width * 2.6f
                c.drawPath(s.path, p)
            }
            Tool.NEON -> {
                p.color = s.color
                p.strokeWidth = s.width * 2.2f
                p.maskFilter = BlurMaskFilter(s.width * 1.4f, BlurMaskFilter.Blur.NORMAL)
                c.drawPath(s.path, p)
                p.maskFilter = null
                p.color = ColorUtils.blendARGB(s.color, Color.WHITE, 0.25f)
                p.strokeWidth = s.width * 1.1f
                c.drawPath(s.path, p)
                p.color = Color.WHITE
                p.strokeWidth = s.width * 0.45f
                c.drawPath(s.path, p)
            }
            Tool.ERASER -> {
                p.xfermode = clearMode
                p.strokeWidth = s.width * 3f
                c.drawPath(s.path, p)
                p.xfermode = null
            }
            Tool.CLEAR_ALL -> c.drawColor(Color.TRANSPARENT, PorterDuff.Mode.CLEAR)
        }
    }

    override fun onTouchEvent(e: MotionEvent): Boolean {
        val layerCanvas = inkCanvas ?: return false
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                parent?.requestDisallowInterceptTouchEvent(true)
                val (x, y) = map(e.x, e.y)
                val path = Path().apply { moveTo(x, y) }
                current = Stroke(path, tool, color, brushDp * resources.displayMetrics.density / scale())
                lastX = x
                lastY = y
                moved = false
            }
            MotionEvent.ACTION_MOVE -> {
                val s = current ?: return true
                for (i in 0 until e.historySize) addPoint(s, e.getHistoricalX(i), e.getHistoricalY(i))
                addPoint(s, e.x, e.y)
                if (s.tool == Tool.ERASER) drawStroke(layerCanvas, s)
                invalidate()
            }
            MotionEvent.ACTION_UP -> {
                val s = current ?: return true
                val (x, y) = map(e.x, e.y)
                if (!moved) s.path.lineTo(x + 0.1f, y + 0.1f) else s.path.lineTo(x, y)
                drawStroke(layerCanvas, s)
                strokes.add(s)
                undone.clear()
                current = null
                modified = true
                invalidate()
                onHistoryChanged?.invoke()
            }
            MotionEvent.ACTION_CANCEL -> {
                if (current?.tool == Tool.ERASER) rebuild()
                current = null
                invalidate()
            }
        }
        return true
    }

    private fun addPoint(s: Stroke, vx: Float, vy: Float) {
        val (x, y) = map(vx, vy)
        s.path.quadTo(lastX, lastY, (x + lastX) / 2f, (y + lastY) / 2f)
        lastX = x
        lastY = y
        moved = true
    }

    private fun map(x: Float, y: Float): Pair<Float, Float> {
        pts[0] = x
        pts[1] = y
        toImage.mapPoints(pts)
        return pts[0] to pts[1]
    }

    private fun rebuild() {
        val c = inkCanvas ?: return
        c.drawColor(Color.TRANSPARENT, PorterDuff.Mode.CLEAR)
        initialInk?.let { c.drawBitmap(it, 0f, 0f, null) }
        strokes.forEach { drawStroke(c, it) }
        invalidate()
    }

    fun undo() {
        if (strokes.isEmpty()) return
        undone.add(strokes.removeAt(strokes.lastIndex))
        modified = true
        rebuild()
        onHistoryChanged?.invoke()
    }

    fun redo() {
        if (undone.isEmpty()) return
        val s = undone.removeAt(undone.lastIndex)
        strokes.add(s)
        inkCanvas?.let { drawStroke(it, s) }
        modified = true
        invalidate()
        onHistoryChanged?.invoke()
    }

    fun clearAll() {
        strokes.add(Stroke(Path(), Tool.CLEAR_ALL, 0, 0f))
        undone.clear()
        modified = true
        inkCanvas?.let { drawStroke(it, strokes.last()) }
        invalidate()
        onHistoryChanged?.invoke()
    }

    /** The finished picture (base + ink). */
    fun exportFlattened(): Bitmap? {
        val layer = ink ?: return null
        val out = Bitmap.createBitmap(imgW, imgH, Bitmap.Config.ARGB_8888)
        val c = Canvas(out)
        base?.let { c.drawBitmap(it, 0f, 0f, null) } ?: c.drawColor(Color.WHITE)
        c.drawBitmap(layer, 0f, 0f, null)
        return out
    }

    /** Only the ink, so the drawing can be edited again later. */
    fun exportInk(): Bitmap? = ink?.copy(Bitmap.Config.ARGB_8888, false)
}
