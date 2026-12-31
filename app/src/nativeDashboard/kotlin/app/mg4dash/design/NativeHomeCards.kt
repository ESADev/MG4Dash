package app.mg4dash.design

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.view.View
import android.widget.FrameLayout
import app.mg4dash.R

/** Home cards in design coordinates. The containing stage supplies the 1920 × 720 transform. */
internal class NativeHomeCards(context: Context, private val onAction: (String) -> Unit) : FrameLayout(context) {
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val regular: Typeface = context.resources.getFont(R.font.barlow_500)
    private val medium: Typeface = context.resources.getFont(R.font.barlow_600)
    private var day = false
    private var pixel = false
    private val pixelFont by lazy { NativePixelLook.font(context) }
    private var time = ""
    private var date = ""
    private var range: Int? = null
    private var soc: Int? = null
    private var connected = false
    private var title = ""
    private var artist = ""
    private var playing = false
    private var progress = 0f
    private var cover: Drawable? = null
    private val autoButton: Action
    private val playButton: Action

    init {
        setWillNotDraw(false)
        autoButton = action("auto", "Android Auto", 1440, 36, 432, 112)
        action("music", "Müzikçaları aç", 1440, 172, 432, 204)
        action("previous", "Önceki parça", 1476, 436, 100, 100)
        playButton = action("play", "Oynat", 1606, 436, 100, 100)
        action("next", "Sonraki parça", 1736, 436, 100, 100)
    }

    fun render(day: Boolean, time: String, date: String, rangeKm: Int?, soc: Int?, autoConnected: Boolean,
               title: String, artist: String, playing: Boolean, progress: Float, cover: Drawable?, pixel: Boolean = false) {
        this.day = day; this.time = time; this.date = date; this.range = rangeKm; this.soc = soc
        this.connected = autoConnected; this.title = title; this.artist = artist; this.playing = playing
        this.progress = if (progress.isFinite()) progress.coerceIn(0f, 1f) else 0f
        this.cover = cover
        this.pixel = pixel
        autoButton.contentDescription = if (autoConnected) "Android Auto, telefon bağlı" else "Android Auto, telefon bağlı değil"
        playButton.contentDescription = if (playing) "Duraklat" else "Oynat"
        invalidate()
        for (i in 0 until childCount) getChildAt(i).invalidate()
    }

    private fun action(name: String, label: String, x: Int, y: Int, width: Int, height: Int): Action {
        val view = Action(context, name).apply { contentDescription = label; setOnClickListener { onAction(name) } }
        addView(view, LayoutParams(width, height).apply { leftMargin = x; topMargin = y })
        return view
    }

    private fun rect(c: Canvas, x: Float, y: Float, w: Float, h: Float, radius: Float, color: Int) {
        paint.color = color; paint.style = Paint.Style.FILL; paint.shader = null
        val corner = if (pixel) 0f else radius
        c.drawRoundRect(x, y, x + w, y + h, corner, corner, paint)
    }

    private fun text(c: Canvas, value: String, x: Float, baseline: Float, size: Float, color: Int,
                     typeface: Typeface = regular, maxWidth: Float = Float.MAX_VALUE) {
        paint.color = color; paint.textSize = size; paint.typeface = if (pixel) pixelFont else typeface; paint.style = Paint.Style.FILL; paint.shader = null
        val shown = android.text.TextUtils.ellipsize(value, android.text.TextPaint(paint), maxWidth, android.text.TextUtils.TruncateAt.END).toString()
        c.drawText(shown, x, baseline, paint)
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val ink = Color.rgb(if (day) 28 else 239, if (day) 29 else 239, if (day) 31 else 240)
        val soft = if (day) Color.rgb(96, 97, 101) else Color.rgb(174, 174, 178)
        val fill = if (day) Color.rgb(242, 242, 243) else Color.rgb(31, 31, 33)
        val track = if (day) Color.rgb(204, 204, 206) else Color.rgb(49, 49, 51)
        text(canvas, time, 168f, 102f, 64f, ink)
        text(canvas, date, 168f, 143f, 24f, soft)
        val distance = range?.toString() ?: "–"
        text(canvas, distance, 168f, 324f, 104f, ink)
        paint.typeface = if (pixel) pixelFont else regular
        paint.textSize = 104f
        text(canvas, "km", 168f + paint.measureText(distance) + 9f, 324f, 34f, ink)
        val socText = soc?.let { "%$it" } ?: "%–"
        paint.typeface = if (pixel) pixelFont else regular; paint.textSize = 24f
        text(canvas, socText, 498f - paint.measureText(socText), 381f, 24f, ink)
        rect(canvas, 168f, 398f, 330f, 10f, 5f, track)
        val socColor = Color.parseColor(if (day) "#0cc466" else "#5fd49a")
        soc?.let { rect(canvas, 168f, 398f, 330f * it.coerceIn(0, 100) / 100f, 10f, 5f, socColor) }

        val autoFill = if (connected) Color.parseColor(if (day) "#171717" else "#f1f1f1") else fill
        val autoInk = if (connected) Color.parseColor(if (day) "#f7f7f7" else "#171717") else soft
        rect(canvas, 1440f, 36f, 432f, 112f, 30f, autoFill)
        text(canvas, "Android Auto", 1532f, 91f, 30f, autoInk, medium)
        text(canvas, if (connected) "Telefon bağlı" else "Telefon bağlı değil", 1532f, 121f, 22f, autoInk)
        if (pixel) {
            NativePixelIcons.draw(canvas, "smartphone", 1466f, 68f, 48f, autoInk)
        } else {
            paint.color = autoInk; paint.style = Paint.Style.STROKE; paint.strokeWidth = 3.5f
            canvas.drawRoundRect(1479f, 73f, 1501f, 111f, 3f, 3f, paint)
            paint.style = Paint.Style.FILL; canvas.drawCircle(1490f, 104f, 1.5f, paint)
        }

        rect(canvas, 1440f, 172f, 432f, 388f, 30f, if (day) Color.rgb(231, 234, 240) else Color.rgb(33, 38, 48))
        val artwork = RectF(1472f, 204f, 1607f, 339f)
        val saved = canvas.save()
        if (pixel) canvas.clipRect(artwork)
        else canvas.clipPath(Path().apply { addRoundRect(artwork, 18f, 18f, Path.Direction.CW) })
        if (cover != null) {
            cover!!.setBounds(artwork.left.toInt(), artwork.top.toInt(), artwork.right.toInt(), artwork.bottom.toInt())
            cover!!.draw(canvas)
        } else {
            paint.shader = LinearGradient(1472f, 204f, 1607f, 339f, Color.rgb(126, 149, 171), Color.rgb(42, 60, 101), Shader.TileMode.CLAMP)
            canvas.drawRect(artwork, paint); paint.shader = null; paint.color = Color.rgb(233, 240, 243)
            canvas.drawCircle(1607f, 339f, 84f, paint)
        }
        canvas.restoreToCount(saved)
        text(canvas, title, 1636f, if (artist.isEmpty()) 282f else 270f, 30f, ink, medium, 200f)
        if (artist.isNotEmpty()) text(canvas, artist, 1636f, 305f, 22f, soft, regular, 200f)
        rect(canvas, 1464f, 387f, 384f, 8f, 4f, track)
        if (progress > 0f) rect(canvas, 1464f, 387f, 384f * progress, 8f, 4f, ink)
    }

    private inner class Action(context: Context, private val name: String) : View(context) {
        init { isClickable = true; isFocusable = true }
        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)
            if (name == "auto" || name == "music") return
            val foreground = if (day) Color.rgb(28, 29, 31) else Color.rgb(239, 239, 240)
            if (pixel) {
                if (name == "play") {
                    rect(canvas, 0f, 0f, 100f, 100f, 0f, foreground)
                    NativePixelIcons.draw(canvas, if (playing) "pause" else "play", 26f, 26f, 48f,
                        if (day) Color.WHITE else Color.rgb(28, 29, 31))
                } else {
                    val left = name == "previous"
                    if (left) { canvas.save(); canvas.translate(100f, 0f); canvas.scale(-1f, 1f) }
                    NativePixelIcons.draw(canvas, "play", 26f, 26f, 48f, foreground)
                    rect(canvas, 68f, 34f, 4f, 32f, 0f, foreground)
                    if (left) canvas.restore()
                }
                return
            }
            if (name == "play") {
                paint.color = foreground; paint.style = Paint.Style.FILL; canvas.drawCircle(50f, 50f, 50f, paint)
                paint.color = if (day) Color.WHITE else Color.rgb(28, 29, 31)
                if (playing) { canvas.drawRect(41f, 38f, 47f, 62f, paint); canvas.drawRect(53f, 38f, 59f, 62f, paint) }
                else canvas.drawPath(Path().apply { moveTo(43f, 37f); lineTo(63f, 50f); lineTo(43f, 63f); close() }, paint)
            } else {
                paint.color = foreground; paint.style = Paint.Style.STROKE; paint.strokeWidth = 3f; paint.strokeJoin = Paint.Join.ROUND
                val left = name == "previous"
                canvas.drawLine(if (left) 39f else 61f, 37f, if (left) 39f else 61f, 63f, paint)
                canvas.drawPath(Path().apply { if (left) { moveTo(44f, 50f); lineTo(63f, 38f); lineTo(63f, 62f) } else { moveTo(56f, 50f); lineTo(37f, 38f); lineTo(37f, 62f) }; close() }, paint)
                paint.style = Paint.Style.FILL
            }
        }
    }
}
