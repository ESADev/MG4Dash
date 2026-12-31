package app.mg4dash.design

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.os.SystemClock
import android.view.View
import org.json.JSONObject
import java.util.concurrent.Executors

/** Pixel clips are vertical 128 × 48 frame strips, encoded at six frames per second. */
internal class NativePixelScene(context: Context) : View(context) {
    private val decoder = Executors.newSingleThreadExecutor()
    private val paint = Paint().apply { isFilterBitmap = false; isAntiAlias = false }
    private val source = Rect(0, 0, 128, 48)
    private val destination = Rect()
    private var sheet: Bitmap? = null
    private var generation = 0
    private var frames = 0
    private var frame = 0
    private var loop = false
    private var playing = false
    private var finished: (() -> Unit)? = null
    private var startedAt = 0L
    private var elapsed = 0L
    private var paused = false
    private var released = false
    private var day = false
    private val tick = object : Runnable {
        override fun run() {
            if (paused || released || sheet == null || !playing) return
            val total = elapsed + SystemClock.uptimeMillis() - startedAt
            val index = (total * 6 / 1000).toInt()
            if (!loop && index >= frames) {
                frame = frames - 1
                playing = false
                invalidate()
                val callback = finished
                finished = null
                callback?.invoke()
                return
            }
            frame = if (loop) index % frames else index
            invalidate()
            // Wake at the next six-fps frame boundary, rather than polling at 20 fps.
            val nextFrameAt = ((total * 6 / 1000 + 1) * 1000 + 5) / 6
            postDelayed(this, (nextFrameAt - total).coerceAtLeast(1))
        }
    }

    /** UI thread only. A clip name omits its day/night suffix; null selects a parked still. */
    fun show(pose: String, day: Boolean, clip: String? = null, loop: Boolean = false, onFinished: (() -> Unit)? = null) {
        if (released) { if (clip != null && !loop) onFinished?.invoke(); return }
        generation++
        val request = generation
        removeCallbacks(tick)
        playing = false
        elapsed = 0
        this.day = day
        this.loop = loop
        finished = if (clip != null && !loop) onFinished else null
        invalidate()
        val name = "${if (clip == null) "still-$pose" else clip}-${if (day) "day" else "night"}"
        decoder.execute {
            var decoded: Bitmap? = null
            var count = 0
            try {
                val lengths = context.assets.open("design/media/pixel/list.json").bufferedReader().use { JSONObject(it.readText()) }
                count = lengths.optInt(name, 0)
                // Bound decoded memory even if packaged metadata is damaged.
                if (count in 1..1024) {
                    val path = "design/media/pixel/$name.png"
                    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                    context.assets.open(path).use { BitmapFactory.decodeStream(it, null, bounds) }
                    if (bounds.outWidth == 128 && bounds.outHeight == 48 * count) {
                        decoded = context.assets.open(path).use { BitmapFactory.decodeStream(it) }
                    }
                }
            } catch (_: Exception) { decoded = null }
            val result = decoded
            post {
                if (released || request != generation) {
                    result?.recycle()
                } else if (result == null) {
                    // Retain the previous picture if this packaged asset cannot be decoded.
                    val callback = finished
                    finished = null
                    callback?.invoke()
                } else {
                    sheet = result
                    frames = count
                    frame = 0
                    playing = clip != null
                    startedAt = SystemClock.uptimeMillis()
                    invalidate()
                    if (!paused && clip != null) post(tick)
                }
            }
        }
    }

    fun pause() {
        if (paused || released) return
        paused = true
        if (playing && sheet != null) elapsed += SystemClock.uptimeMillis() - startedAt
        removeCallbacks(tick)
    }
    fun resume() {
        if (!paused || released) return
        paused = false
        startedAt = SystemClock.uptimeMillis()
        if (sheet != null && playing) post(tick)
    }
    fun release() {
        if (released) return
        released = true
        generation++
        removeCallbacks(tick)
        sheet = null
        finished = null
        decoder.shutdown()
    }
    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        canvas.drawColor(Color.parseColor(if (day) "#cfd5e1" else "#0d0e14"))
        val bitmap = sheet ?: return
        source.top = frame * 48
        source.bottom = source.top + 48
        destination.set(0, 0, width, height)
        canvas.drawBitmap(bitmap, source, destination, paint)
    }
}
