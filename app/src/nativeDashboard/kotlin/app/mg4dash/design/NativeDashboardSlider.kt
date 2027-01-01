package app.mg4dash.design

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.view.MotionEvent
import android.widget.SeekBar

/** Keeps Android range accessibility and touch handling while drawing the dashboard's own track. */
internal class NativeDashboardSlider(context: Context, private val track: Int, private val fill: Int, private val thin: Boolean = false, private val pixel: Boolean = false) : SeekBar(context) {
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private var tracking = false
    private var startProgress = 0
    var cancelled = false
        private set

    init { setPadding(0, 0, 0, 0); background = null }

    override fun onDraw(canvas: Canvas) {
        val h = if (thin) (if (pixel) 16f else 12f) else height.toFloat()
        val top = (height - h) / 2f
        val radius = if (pixel) 0f else h / 2f
        paint.color = track
        canvas.drawRoundRect(0f, top, width.toFloat(), top + h, radius, radius, paint)
        val end = if (max > 0) width.toFloat() * progress / max else 0f
        if (end > 0f) {
            canvas.save()
            canvas.clipRect(0f, top, end, top + h)
            paint.color = fill
            canvas.drawRoundRect(0f, top, width.toFloat(), top + h, radius, radius, paint)
            canvas.restore()
        }
        if (pixel) {
            paint.color = if (Color.red(fill) > 128) Color.WHITE else Color.BLACK
            paint.style = Paint.Style.STROKE; paint.strokeWidth = 4f
            canvas.drawRect(2f, top + 2f, width - 2f, top + h - 2f, paint)
            paint.style = Paint.Style.FILL
        }
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> { cancelled = false; startProgress = progress; tracking = true }
            MotionEvent.ACTION_CANCEL -> { cancelled = true; progress = startProgress }
        }
        val handled = super.onTouchEvent(event)
        if (event.actionMasked == MotionEvent.ACTION_UP || event.actionMasked == MotionEvent.ACTION_CANCEL) tracking = false
        return handled
    }

    override fun setOnSeekBarChangeListener(listener: OnSeekBarChangeListener?) {
        super.setOnSeekBarChangeListener(if (listener == null) null else object : OnSeekBarChangeListener {
            override fun onProgressChanged(bar: SeekBar, value: Int, fromUser: Boolean) {
                listener.onProgressChanged(bar, value, fromUser)
                if (fromUser && !tracking) { cancelled = false; listener.onStopTrackingTouch(bar) }
            }
            override fun onStartTrackingTouch(bar: SeekBar) = listener.onStartTrackingTouch(bar)
            override fun onStopTrackingTouch(bar: SeekBar) = listener.onStopTrackingTouch(bar)
        })
    }
}
