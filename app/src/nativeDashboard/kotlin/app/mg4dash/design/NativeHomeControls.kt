package app.mg4dash.design

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.StateListDrawable
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.widget.FrameLayout
import android.widget.TextView
import androidx.core.content.res.ResourcesCompat
import androidx.core.graphics.PathParser
import app.mg4dash.R
import org.json.JSONObject

/** Home controls in 1920 × 720 stage coordinates. The owner scales the stage. */
internal class NativeHomeControls(context: Context, private val onAction: (String) -> Unit) : FrameLayout(context) {
    private var ink = Color.WHITE
    private var fill = Color.DKGRAY
    private var dayMode = false
    private var pixelMode = false
    private val font: Typeface? = ResourcesCompat.getFont(context, R.font.barlow_500)
    private var lastState = ""
    private var draggingFan = false

    fun render(day: Boolean, state: JSONObject) {
        if (draggingFan) return
        val signature = "$day:${state.opt("pixel")}:${state.opt("temp")}:${state.opt("fan")}:${state.opt("ac")}:${state.opt("oto")}:${state.opt("kd")}:${state.opt("ks")}:${state.opt("dir")}:${state.opt("engine")}:${state.opt("profileKey")}:${state.opt("engineKey")}:${state.opt("profileIcon")}:${state.opt("profileName")}"
        if (lastState == signature) return
        lastState = signature
        removeAllViews()
        dayMode = day
        pixelMode = state.optBoolean("pixel")
        ink = if (pixelMode) NativePixelLook.color(day, NativePixelLook.Role.INK) else Color.parseColor(if (day) "#121212" else "#f3f3f3")
        fill = if (pixelMode) NativePixelLook.color(day, NativePixelLook.Role.FILL) else Color.parseColor(if (day) "#ffffff" else "#222222")
        val profile = state.optBoolean("profileKey", true)
        val engine = state.optBoolean("engineKey", true)
        val auto = state.optBoolean("oto", false)
        if (profile) {
            val icon = state.optString("profileIcon", "rocket")
            val name = state.optString("profileName", "Profil").ifBlank { "Profil" }
            button(168, 572, 124, 124, "profile", name, icon.ifEmpty { null }, false,
                text = if (icon.isEmpty()) name else null, radius = 34f, iconSize = 48)
        }
        if (engine) button(if (profile) 308 else 168, 572, 124, 124, "engine", "Motor sesi", "engine", state.optBoolean("engine"), radius = 34f)
        val x = 168 + (if (profile) 140 else 0) + (if (engine) 140 else 0)
        val background = View(context).apply { this.background = shape(if (day) 0x8cffffff.toInt() else 0x8c222222.toInt(), 34f) }
        if (!pixelMode) place(background, x, 572, if (auto) 658 else 974, 124)
        button(x + 12, 584, 100, 100, "temp:-1", "Isıyı azalt", "minus", false, radius = 50f)
        val temp = if (state.isNull("temp") || !state.has("temp")) "–°" else "${state.optInt("temp")}°"
        place(label(temp, 56f), x + 128, 584, 140, 100)
        button(x + 284, 584, 100, 100, "temp:1", "Isıyı artır", "plus", false, radius = 50f)
        button(x + 400, 584, 130, 100, "ac", "A/C", "snowflake", state.optBoolean("ac"), text = "A/C")
        button(x + 546, 584, 100, 100, "oto", "Otomatik klima", null, auto, text = "Oto")
        if (!auto) {
            val speed = state.optInt("fan", 0)
            fanSlider(x + 662, 584, speed)
        }
        button(1440, 584, 133, 100, "kd", "Sürücü koltuğu ısıtma", "seat", state.optInt("kd") > 0, dots = 3, activeDots = state.optInt("kd"))
        button(1589, 584, 134, 100, "dir", "Direksiyon ısıtma", "helm", state.optBoolean("dir"), dots = 1, activeDots = if (state.optBoolean("dir")) 1 else 0)
        button(1739, 584, 133, 100, "ks", "Yolcu koltuğu ısıtma", "seatRight", state.optInt("ks") > 0, dots = 3, activeDots = state.optInt("ks"))
    }
    private fun fanSlider(x: Int, y: Int, speed: Int) {
        val box = FrameLayout(context).apply {
            background = background(fill, 22f)
            isClickable = true
            isFocusable = true
        }
        val level = View(context).apply { background = shape(if (dayMode) 0xffe4e4e4.toInt() else 0xff313131.toInt(), 22f) }
        put(box, level, 0, 0, 0, 100)
        put(box, Symbol(context, "fan", ink, pixelMode), 24, 32, 36, 36)
        put(box, label("Fan", 24f), 70, 0, 60, 100)
        val value = label("", 24f)
        put(box, value, 200, 0, 82, 100)
        var selected = speed.coerceIn(0, 11)
        fun show() {
            level.layoutParams = (level.layoutParams as LayoutParams).apply { width = (300 * selected / 11f).toInt() }
            value.text = if (selected == 0) "kapalı" else selected.toString()
            box.contentDescription = "Fan: ${value.text}"
        }
        fun update(event: MotionEvent) {
            selected = (event.x.coerceIn(0f, box.width.toFloat()) / box.width.coerceAtLeast(1) * 11).let { kotlin.math.round(it).toInt() }
            show()
        }
        show()
        box.setOnTouchListener { _, event ->
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> { draggingFan = true; box.parent.requestDisallowInterceptTouchEvent(true); update(event); true }
                MotionEvent.ACTION_MOVE -> { update(event); true }
                MotionEvent.ACTION_UP -> {
                    update(event); draggingFan = false; lastState = ""
                    box.parent.requestDisallowInterceptTouchEvent(false)
                    onAction("fan:$selected"); true
                }
                MotionEvent.ACTION_CANCEL -> {
                    draggingFan = false; lastState = ""; selected = speed.coerceIn(0, 11); show()
                    box.parent.requestDisallowInterceptTouchEvent(false); true
                }
                else -> true
            }
        }
        place(box, x, y, 300, 100)
    }
    private fun place(v: View, x: Int, y: Int, w: Int, h: Int) { addView(v, LayoutParams(w, h).apply { leftMargin = x; topMargin = y }) }
    private fun put(parent: FrameLayout, v: View, x: Int, y: Int, w: Int, h: Int) { parent.addView(v, LayoutParams(w, h).apply { leftMargin = x; topMargin = y }) }
    private fun label(value: String, size: Float, color: Int = ink) = TextView(context).apply {
        text = value; setTextColor(color); setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, size)
        typeface = font; gravity = Gravity.CENTER; includeFontPadding = false
    }
    private fun shape(color: Int, radius: Float) = GradientDrawable().apply {
        setColor(color)
        cornerRadius = if (pixelMode) 0f else radius
    }
    private fun background(color: Int, radius: Float): StateListDrawable = StateListDrawable().apply {
        addState(intArrayOf(android.R.attr.state_pressed), shape(if (dayMode) 0xffcccccc.toInt() else 0xff444444.toInt(), radius))
        addState(intArrayOf(android.R.attr.state_focused), shape(if (dayMode) 0xffdddddd.toInt() else 0xff555555.toInt(), radius))
        addState(intArrayOf(), shape(color, radius))
    }
    private fun button(x: Int, y: Int, w: Int, h: Int, action: String, description: String, icon: String?, active: Boolean,
                       text: String? = null, rightText: String? = null, radius: Float = 22f, iconSize: Int = 36,
                       dots: Int = 0, activeDots: Int = 0, level: Int = 0) {
        val warm = dots > 0
        val bg = if (active) Color.parseColor(if (warm) { if (dayMode) "#f4cdc6" else "#4c2b2b" } else { if (dayMode) "#171717" else "#f1f1f1" }) else fill
        val fg = if (active) Color.parseColor(if (warm) { if (dayMode) "#8a2519" else "#ffc1b6" } else { if (dayMode) "#f7f7f7" else "#171717" }) else ink
        val box = FrameLayout(context).apply {
            background = background(bg, radius); isClickable = true; isFocusable = true
            contentDescription = description; isSelected = active
            setOnClickListener { onAction(action) }
        }
        if (level > 0) put(box, View(context).apply { background = shape(if (dayMode) 0xffe4e4e4.toInt() else 0xff313131.toInt(), radius) }, 0, 0, (w * (level.coerceIn(0, 11) / 11f)).toInt(), h)
        if (dots > 0 && icon != null) {
            put(box, Symbol(context, icon, fg, pixelMode), (w - 38) / 2, 22, 38, 38)
            val widths = (1..dots).map { if (it <= activeDots) 14 else 7 }
            var left = (w - widths.sum() - (dots - 1) * 5) / 2
            widths.forEachIndexed { i, dw ->
                put(box, View(context).apply { background = shape(fg, 4f); alpha = if (i < activeDots) 1f else .28f }, left, 70, dw, 7)
                left += dw + 5
            }
        } else if (icon != null) {
            val iconX = if (text == null) (w - iconSize) / 2 else if (rightText != null) 24 else 22
            put(box, Symbol(context, icon, fg, pixelMode), iconX, (h - iconSize) / 2, iconSize, iconSize)
            if (text != null) put(box, label(text, 24f, fg), iconX + iconSize + 10, 0, if (rightText != null) 60 else w - iconX - iconSize - 12, h)
        } else if (text != null) put(box, label(text, 24f, fg), 0, 0, w, h)
        if (rightText != null) put(box, label(rightText, 24f, fg), w - 100, 0, 82, h)
        place(box, x, y, w, h)
    }
    private class Symbol(context: Context, private val name: String, color: Int, private val pixel: Boolean) : View(context) {
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color; style = Paint.Style.STROKE; strokeWidth = 2f; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
        override fun onDraw(canvas: Canvas) {
            if (pixel) {
                canvas.save()
                if (name == "seatRight") { canvas.translate(width.toFloat(), 0f); canvas.scale(-1f, 1f) }
                val pixelName = if (name == "seatRight") "seat" else name
                val drawn = NativePixelIcons.draw(canvas, pixelName, 0f, 0f, minOf(width, height).toFloat(), paint.color)
                if (drawn && pixelName == "seat") NativePixelIcons.draw(canvas, "seat-waves", 0f, 0f, minOf(width, height).toFloat(), paint.color)
                canvas.restore()
                if (drawn) return
                shapes[pixelName]?.let { NativePixelIcons.drawPaths(canvas, it, minOf(width, height).toFloat(), paint.color) }
                return
            }
            canvas.save(); canvas.scale(width / 24f, height / 24f)
            if (name == "seatRight") { canvas.translate(24f, 0f); canvas.scale(-1f, 1f) }
            (shapes[if (name == "seatRight") "seat" else name] ?: emptyList()).forEach { canvas.drawPath(it, paint) }
            canvas.restore()
        }
        companion object {
            private fun path(d: String): Path = requireNotNull(PathParser.createPathFromPathData(d))
            private fun circle(x: Float, y: Float, r: Float) = Path().apply { addCircle(x, y, r, Path.Direction.CW) }
            // Lucide v1.96.0 (ISC); seat and wheel paths are from design/app.js.
            private val shapes: Map<String, List<Path>> by lazy { mapOf(
            "rocket" to listOf(path("M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"), path("M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09"), path("M9 12a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.4 22.4 0 0 1-4 2z"), path("M9 12H4s.55-3.03 2-4c1.62-1.08 5 .05 5 .05")),
            "leaf" to listOf(path("M11 20A7 7 0 0 1 4 13C4 5 14 3 21 3c0 7-2 17-10 17Z"), path("M3 21c3-5 7-9 14-13")),
            "house" to listOf(path("M3 10 12 3l9 7v10H3z"), path("M9 20v-7h6v7")),
            "briefcase" to listOf(path("M3 7h18v13H3z"), path("M8 7V4h8v3M3 12h18M10 12v2h4v-2")),
            "route" to listOf(circle(6f, 5f, 2f), circle(18f, 19f, 2f), path("M6 7v3c0 4 12 0 12 4v3")),
            "users" to listOf(circle(9f, 7f, 3f), path("M3 20v-2a6 6 0 0 1 12 0v2M16 4a3 3 0 0 1 0 6M18 13a5 5 0 0 1 3 5v2")),
            "star" to listOf(path("m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.2-6.2 3.2L7 14.2l-5-4.9 6.9-1z")),
            "engine" to listOf(path("M10 3h6"), path("M13 3v4"), path("M2 10v6"), path("M2 13h4"), path("M6 16a2 2 0 0 0 2 2h1a2 2 0 0 1 1.6.8l.3.4a2 2 0 0 0 1.6.8h2.264a2 2 0 0 0 1.789-1.106l1.67-3.341a1 1 0 0 1 .895-.553H21a1 1 0 0 0 1-1v-4a1 1 0 0 0-1-1h-3.5a1 1 0 0 1-.8-.4l-.9-1.2A1 1 0 0 0 15 7h-4a1 1 0 0 0-.8.4l-.9 1.2a1 1 0 0 1-.8.4H7a1 1 0 0 0-1 1z")),
            "minus" to listOf(path("M5 12h14")),
            "plus" to listOf(path("M5 12h14"), path("M12 5v14")),
            "snowflake" to listOf(path("m10 20-1.25-2.5L6 18"), path("M10 4 8.75 6.5 6 6"), path("m14 20 1.25-2.5L18 18"), path("m14 4 1.25 2.5L18 6"), path("m17 21-3-6h-4"), path("m17 3-3 6 1.5 3"), path("M2 12h6.5L10 9"), path("m20 10-1.5 2 1.5 2"), path("M22 12h-6.5L14 15"), path("m4 10 1.5 2L4 14"), path("m7 21 3-6-1.5-3"), path("m7 3 3 6h4")),
            "fan" to listOf(path("M10.827 16.379a6.082 6.082 0 0 1-8.618-7.002l5.412 1.45a6.082 6.082 0 0 1 7.002-8.618l-1.45 5.412a6.082 6.082 0 0 1 8.618 7.002l-5.412-1.45a6.082 6.082 0 0 1-7.002 8.618z"), path("M12 12v.01")),
            "seat" to listOf(path("M5.6 3.2c1.3-.5 2.7.2 3 1.500l1.9 8.300h5.800a2.2 2.2 0 0 1 2.2 2.200v1.800H9.200a3 3 0 0 1-2.9-2.300L4.3 5.600c-.2-1 .3-2 1.3-2.400Z"), path("M10 17v3.500M17 17v3.5")),
            "helm" to listOf(circle(12f,12f,9f), path("M3.4 10.500c5-1.7 12.2-1.7 17.2 0M9.5 14.5 7.3 19.600M14.5 14.500l2.2 5.1"), path("M9 10.200v2.300a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2v-2.3")),
            ) }
        }
    }
}
