package app.mg4dash.design

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.SeekBar
import android.widget.TextView
import androidx.core.content.res.ResourcesCompat
import androidx.core.graphics.PathParser
import app.mg4dash.R
import org.json.JSONObject

/** Climate controls in the shared 1920 × 720 design coordinate space. */
internal class NativeClimatePage(context: Context, private val onSet: (String, Any) -> Unit) : FrameLayout(context) {
    private val font: Typeface? = ResourcesCompat.getFont(context, R.font.barlow_500)
    private var dayMode = false
    private var ink = Color.WHITE
    private var fill = Color.DKGRAY
    private var dragging = false
    private var lastState = ""

    fun render(day: Boolean, state: JSONObject) {
        val signature = listOf(day, *arrayOf("temp", "fan", "oto", "ac", "air", "arka", "cam", "yuz", "ayak", "dir", "kd", "ks", "out", "inside").map { state.opt(it) }.toTypedArray()).toString()
        if (dragging || signature == lastState) return
        lastState = signature
        dayMode = day
        ink = color(if (day) "#121212" else "#f3f3f3")
        fill = color(if (day) "#ffffff" else "#222222")
        removeAllViews()
        put(label("Klima", 34f, Gravity.START or Gravity.CENTER_VERTICAL), 944, 32, 400, 50)
        val airInfo = listOf("out" to "Dışarısı", "inside" to "içerisi").mapNotNull { (key, title) ->
            if (!state.has(key) || state.isNull(key) || state.optString(key).isEmpty()) null else "$title ${state.optString(key)}"
        }.joinToString(", ")
        put(label(airInfo, 25f, Gravity.END or Gravity.CENTER_VERTICAL, soft()), 1410, 32, 462, 50)
        val temp = if (!state.has("temp") || state.isNull("temp")) "–°" else "${state.optInt("temp")}°"
        button(944, 92, 112, 112, "−", "Isıyı azalt", false, 56f) { onSet("temp", (state.optInt("temp", 22) - 1).coerceIn(16, 28)) }
        put(label(temp, 130f), 1130, 76, 556, 130)
        button(1760, 92, 112, 112, "+", "Isıyı artır", false, 56f) { onSet("temp", (state.optInt("temp", 22) + 1).coerceIn(16, 28)) }
        val fan = state.optInt("fan", 0).coerceIn(0, 11)
        val fanBox = FrameLayout(context).apply { background = shape(fill, 22f) }
        val fanValue = if (state.optBoolean("oto")) "Oto" else if (fan == 0) "kapalı" else fan.toString()
        if (fan > 0) fanBox.addView(View(context).apply { background = shape(color(if (day) "#e4e4e4" else "#313131"), 22f) }, LayoutParams((928 * fan / 11f).toInt(), 100))
        fanBox.addView(Symbol(context, "fan", ink), LayoutParams(32, 32).apply { leftMargin = 26; topMargin = 34 })
        fanBox.addView(label("Fan", 25f, Gravity.START or Gravity.CENTER_VERTICAL), LayoutParams(200, 100).apply { leftMargin = 76 })
        fanBox.addView(label(fanValue, 28f, Gravity.END or Gravity.CENTER_VERTICAL), LayoutParams(170, 100).apply { leftMargin = 734 })
        val seek = NativeDashboardSlider(context, Color.TRANSPARENT, Color.TRANSPARENT).apply {
            max = 11; progress = fan; contentDescription = "Fan hızı"
            progressDrawable = android.graphics.drawable.ColorDrawable(Color.TRANSPARENT)
            thumb = android.graphics.drawable.ColorDrawable(Color.TRANSPARENT)
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(bar: SeekBar, value: Int, fromUser: Boolean) = Unit
                override fun onStartTrackingTouch(bar: SeekBar) { dragging = true }
                override fun onStopTrackingTouch(bar: SeekBar) { dragging = false; lastState = ""; if (!(bar as NativeDashboardSlider).cancelled) onSet("fan", bar.progress) }
            })
        }
        fanBox.addView(seek, LayoutParams(928, 100))
        put(fanBox, 944, 232, 928, 100)
        val keys = listOf("ac" to "A/C", "oto" to "Oto", "air" to when (state.optInt("air", 1)) { 0 -> "İç hava"; 2 -> "Oto hava"; else -> "Dış hava" }, "arka" to "Arka cam", "cam" to "Ön cam", "yuz" to "Yüz", "ayak" to "Ayak", "dir" to "Direksiyon")
        keys.forEachIndexed { i, (key, title) ->
            val active = key != "air" && state.optBoolean(key)
            button(944 + (i % 4) * 236, 352 + (i / 4) * 116, 220, 100, title, title, active, 22f, key == "dir", key, if (key == "air") when (state.optInt("air", 1)) { 1 -> 1; 0 -> 2; else -> 3 } else 0) {
                if (key == "air") onSet(key, when (state.optInt("air", 1)) { 1 -> 0; 0 -> 2; else -> 1 })
                else onSet(key, !state.optBoolean(key))
            }
        }
        listOf("kd" to "Sürücü", "ks" to "Yolcu").forEachIndexed { i, (key, title) ->
            val level = state.optInt(key, 0).coerceIn(0, 3)
            button(944 + i * 472, 584, 456, 100, title, "$title koltuğu ısıtma, seviye $level", level > 0, 22f, true, key, level) {
                onSet(key, (level + 3) % 4)
            }
        }
    }

    private fun button(x: Int, y: Int, w: Int, h: Int, text: String, description: String, active: Boolean, radius: Float, warm: Boolean = false, icon: String? = null, dots: Int = 0, action: () -> Unit) {
        val backgroundColor = if (!active) fill else color(if (warm) { if (dayMode) "#f4cdc6" else "#4c2b2b" } else { if (dayMode) "#171717" else "#f1f1f1" })
        val textColor = if (!active) ink else color(if (warm) { if (dayMode) "#8a2519" else "#ffc1b6" } else { if (dayMode) "#f7f7f7" else "#171717" })
        val box = FrameLayout(context).apply {
            background = shape(backgroundColor, radius)
            contentDescription = description
            isSelected = active; isClickable = true; isFocusable = true
            setOnClickListener { action() }
        }
        val iconName = when (icon) { "ac" -> "snowflake"; "air" -> "cloud"; "arka" -> "heater"; "cam" -> "wind"; "yuz" -> "arrow"; "ayak" -> "feet"; "dir" -> "helm"; "kd", "ks" -> "seat"; else -> null }
        if (iconName == null) {
            box.addView(label(text, if (radius == 56f) 52f else 25f, color = textColor), LayoutParams(w, h))
        } else {
            val hasDots = icon == "air" || icon == "kd" || icon == "ks"
            val textWidth = when (icon) { "dir" -> 125; "arka" -> 112; "cam" -> 92; "air" -> 98; "kd", "ks" -> 78; else -> 65 }
            val dotWidth = if (hasDots) 43 else 0
            val groupWidth = 32 + 14 + textWidth + (if (hasDots) 10 + dotWidth else 0)
            val left = (w - groupWidth) / 2
            box.addView(Symbol(context, iconName, textColor, icon == "ks"), LayoutParams(32, 32).apply { leftMargin = left; topMargin = 34 })
            box.addView(label(text, 25f, Gravity.START or Gravity.CENTER_VERTICAL, textColor), LayoutParams(textWidth, h).apply { leftMargin = left + 46 })
            if (hasDots) {
                var dx = left + 46 + textWidth + 10
                for (i in 1..3) {
                    val selected = if (icon == "air") i == dots else i <= dots
                    val dw = if (selected) 14 else 7
                    box.addView(View(context).apply { background = shape(textColor, 4f); alpha = if (selected) 1f else .28f }, LayoutParams(dw, 7).apply { leftMargin = dx; topMargin = 47 })
                    dx += dw + 5
                }
            }
        }
        put(box, x, y, w, h)
    }
    private class Symbol(context: Context, private val name: String, color: Int, private val flip: Boolean = false) : View(context) {
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color; style = Paint.Style.STROKE; strokeWidth = 2f; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
        override fun onDraw(canvas: Canvas) {
            canvas.save(); canvas.scale(width / 24f, height / 24f)
            if (flip) { canvas.translate(24f, 0f); canvas.scale(-1f, 1f) }
            shapes[name]?.forEach { canvas.drawPath(it, paint) }
            canvas.restore()
        }
        companion object {
            private fun p(d: String): Path = requireNotNull(PathParser.createPathFromPathData(d))
            private fun circle(x: Float, y: Float, r: Float) = Path().apply { addCircle(x, y, r, Path.Direction.CW) }
            // Lucide v1.96.0 (ISC); seat and wheel paths are from design/app.js.
            private val shapes by lazy { mapOf(
                "fan" to listOf(p("M10.827 16.379a6.082 6.082 0 0 1-8.618-7.002l5.412 1.45a6.082 6.082 0 0 1 7.002-8.618l-1.45 5.412a6.082 6.082 0 0 1 8.618 7.002l-5.412-1.45a6.082 6.082 0 0 1-7.002 8.618z"), p("M12 12v.01")),
                "snowflake" to listOf(p("m10 20-1.25-2.5L6 18M10 4 8.75 6.5 6 6m8 14 1.25-2.5L18 18m-4-14 1.25 2.5L18 6M17 21l-3-6h-4M17 3l-3 6 1.5 3M2 12h6.5L10 9m10 1-1.5 2 1.5 2M22 12h-6.5L14 15M4 10l1.5 2L4 14M7 21l3-6-1.5-3M7 3l3 6h4")),
                "cloud" to listOf(p("M20 16.58A5 5 0 0 0 18 7h-1.26A8 8 0 1 0 4 16.25"), p("M4 16.25A4 4 0 0 0 7 18h11a5 5 0 0 0 2-1.42")),
                "heater" to listOf(p("M4 7v11h16V7M7 20v-2M17 20v-2M8 8v6M12 8v6M16 8v6M8 2c-2 2 2 2 0 4M12 2c-2 2 2 2 0 4M16 2c-2 2 2 2 0 4")),
                "wind" to listOf(p("M3 8h12a3 3 0 1 0-3-3M2 12h17a3 3 0 1 1-3 3M4 16h7a3 3 0 1 1-3 3")),
                "arrow" to listOf(p("M7 17 17 7M7 7h10v10")),
                "feet" to listOf(p("M8 13c-2 .2-3-1.4-3-4 0-3 1.3-6 3.5-6s2.7 2.3 2.4 5c-.2 2.5-.7 4.7-2.9 5ZM7 16c-1.4.2-1.5 1.4-.8 3 .6 1.4 1.7 2 2.8 1.5 1.2-.5 1.1-2.2.6-3.4-.5-1-1.3-1.3-2.6-1.1ZM16 11c2-.2 3 1.4 3 4 0 3-1.3 6-3.5 6s-2.7-2.3-2.4-5c.2-2.5.7-4.7 2.9-5ZM17 8c1.4-.2 1.5-1.4.8-3-.6-1.4-1.7-2-2.8-1.5-1.2.5-1.1 2.2-.6 3.4.5 1 1.3 1.3 2.6 1.1Z")),
                "seat" to listOf(p("M5.6 3.2c1.3-.5 2.7.2 3 1.5l1.9 8.3h5.8a2.2 2.2 0 0 1 2.2 2.2V17H9.2a3 3 0 0 1-2.9-2.3L4.3 5.6c-.2-1 .3-2 1.3-2.4ZM10 17v3.5M17 17v3.5")),
                "helm" to listOf(circle(12f,12f,9f), p("M3.4 10.5c5-1.7 12.2-1.7 17.2 0M9.5 14.5 7.3 19.6M14.5 14.5l2.2 5.1M9 10.2v2.3a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2v-2.3"))
            ) }
        }
    }
    private fun label(value: String, size: Float, gravity: Int = Gravity.CENTER, color: Int = ink) = TextView(context).apply {
        text = value; setTextSize(TypedValue.COMPLEX_UNIT_PX, size); setTextColor(color)
        typeface = font; this.gravity = gravity; includeFontPadding = false
    }
    private fun put(view: View, x: Int, y: Int, width: Int, height: Int) { addView(view, LayoutParams(width, height).apply { leftMargin = x; topMargin = y }) }
    private fun shape(value: Int, radius: Float) = GradientDrawable().apply { setColor(value); cornerRadius = radius }
    private fun soft() = color(if (dayMode) "#535353" else "#b2b2b2")
    private fun color(value: String) = Color.parseColor(value)
}
