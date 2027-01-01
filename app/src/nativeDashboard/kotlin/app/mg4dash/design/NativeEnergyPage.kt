package app.mg4dash.design

import android.content.Context
import android.graphics.Color
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.PopupMenu
import android.widget.SeekBar
import android.widget.TextView
import androidx.core.graphics.PathParser
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.roundToInt

/** Energy page in the same 1920 × 720 coordinate space as the design stage. */
internal class NativeEnergyPage(context: Context, private val action: (String, Any) -> Unit) : FrameLayout(context) {
    private var historyOpen = false
    private var latest = JSONObject()
    private var isDay = false
    private var signature = ""
    private var dragging = false
    private var menuOpen = false
    private val locale = Locale("tr", "TR")
    private fun color(hex: String) = Color.parseColor(hex)
    private fun rounded(fill: Int, radius: Float = 22f) = GradientDrawable().apply { setColor(fill); cornerRadius = radius }
    private fun add(view: View, x: Int, y: Int, w: Int, h: Int) {
        addView(view, LayoutParams(w, h).apply { leftMargin = x; topMargin = y })
    }
    private fun text(value: String, size: Float, ink: Int, gravity: Int = Gravity.CENTER_VERTICAL): TextView = TextView(context).apply {
        text = value; setTextColor(ink); textSize = size / resources.displayMetrics.scaledDensity
        this.gravity = gravity; includeFontPadding = false
        typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    }
    private class Icon(private val paths: List<String>, ink: Int) : Drawable() {
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = ink; style = Paint.Style.STROKE; strokeWidth = 2f; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
        override fun draw(canvas: Canvas) {
            canvas.save(); canvas.translate(bounds.left.toFloat(), bounds.top.toFloat()); canvas.scale(bounds.width() / 24f, bounds.height() / 24f)
            paths.forEach { PathParser.createPathFromPathData(it)?.let { p -> canvas.drawPath(p, paint) } }; canvas.restore()
        }
        override fun setAlpha(alpha: Int) { paint.alpha = alpha }
        override fun setColorFilter(filter: android.graphics.ColorFilter?) { paint.colorFilter = filter }
        @Suppress("DEPRECATION") override fun getOpacity() = PixelFormat.TRANSLUCENT
    }
    private fun button(label: String, x: Int, y: Int, w: Int, enabled: Boolean = true, selected: Boolean = false, fillOverride: Int? = null, inkOverride: Int? = null, icon: List<String>? = null, click: () -> Unit) {
        val fill = fillOverride ?: color(if (selected) { if (isDay) "#171717" else "#f1f1f1" } else { if (isDay) "#ffffff" else "#222222" })
        val ink = inkOverride ?: color(if (selected) { if (isDay) "#f7f7f7" else "#171717" } else { if (isDay) "#121212" else "#f3f3f3" })
        val b = text(label, 25f, ink, Gravity.CENTER).apply {
            background = rounded(fill); isEnabled = enabled; alpha = if (enabled) 1f else .57f
            icon?.let { setCompoundDrawables(Icon(it, ink).apply { setBounds(0, 0, 34, 34) }, null, null, null); compoundDrawablePadding = 14 }
            contentDescription = label; isFocusable = true; setOnClickListener { click() }
        }
        add(b, x, y, w, 100)
    }
    private fun value(s: JSONObject, key: String): String = if (!s.has(key) || s.isNull(key)) "–" else s.optString(key, "–")
    private fun number(s: JSONObject, key: String): String = if (!s.has(key) || s.isNull(key)) "–" else String.format(locale, "%.1f", s.optDouble(key)).removeSuffix(",0")

    fun render(day: Boolean, state: JSONObject) {
        isDay = day; latest = state
        val keys = listOf("car", "paused", "chargeLock", "socKnown", "soc", "limit", "range", "kw", "minutes", "current", "v2l", "isit", "history", "historyAvg")
        val next = "$day:$historyOpen:" + keys.joinToString(":") { state.opt(it)?.toString() ?: "null" } + ":" + context.getSharedPreferences("mg4dash_native_dashboard_settings", Context.MODE_PRIVATE).getInt("heatAt", 35)
        if (dragging || menuOpen || signature == next) return
        signature = next
        removeAllViews()
        val ink = color(if (day) "#121212" else "#f3f3f3")
        val soft = color(if (day) "#535353" else "#b2b2b2")
        val fill = color(if (day) "#ffffff" else "#222222")
        val good = color(if (day) "#0cc466" else "#5fd49a")
        val plugged = state.optString("car") == "charge"
        val charging = plugged && !state.optBoolean("paused", true)
        val locked = state.optBoolean("chargeLock")
        val known = state.optBoolean("socKnown", true)
        val soc = state.optDouble("soc", 0.0).coerceIn(0.0, 100.0)
        val limit = state.optInt("limit", 80).coerceIn(40, 100)
        add(text("Enerji", 40f, ink), 168, 48, 500, 58)
        button("", 168, 584, 100, selected = historyOpen, icon = listOf("M3 3v18h18", "M8 16v-4", "M13 16V8", "M18 16v-7")) { historyOpen = !historyOpen; render(isDay, latest) }
        if (historyOpen) {
            add(text("Son 50 km", 23f, soft), 300, 596, 210, 32)
            add(text(if (state.isNull("historyAvg")) "–" else "${number(state, "historyAvg")} kWh/100 km", 27f, ink), 300, 630, 280, 36)
            val history = state.optJSONArray("history")
            if (history != null && history.length() > 0) {
                val values = (0 until history.length()).map { history.optDouble(it, 0.0).coerceAtLeast(0.0) }
                val max = maxOf(24.0, values.maxOrNull() ?: 24.0)
                val avg = state.optDouble("historyAvg", 99.0)
                val width = (265 - (values.size - 1) * 4).coerceAtLeast(values.size) / values.size
                values.forEachIndexed { i, v ->
                    val height = (v / max * 65).roundToInt().coerceAtLeast(1)
                    add(View(context).apply { background = rounded(if (v > avg * 1.3) color(if (day) "#b84a0b" else "#ff9a5c") else soft, 4f); alpha = if (v > avg * 1.3) 1f else .55f }, 595 + i * (width + 4), 665 - height, width, height)
                }
            }
        }
        val socText = if (known) "${soc.roundToInt()}" else "–"
        add(text(socText, 98f, ink), 1184, 34, 190, 105)
        add(text("%", 32f, ink), 1184 + if (socText.length == 1) 65 else if (socText.length == 2) 116 else 174, 88, 50, 40)
        val kw = if (charging && !state.isNull("kw")) "${number(state, "kw")} kW   " else ""
        add(text("$kw${value(state, "range")} km", 39f, ink, Gravity.RIGHT or Gravity.CENTER_VERTICAL), 1450, 42, 422, 55)
        val status = when {
            !plugged -> "Kablo takılı değil"
            known && soc >= limit -> "Sınıra ulaşıldı"
            !locked -> "Şarj kilidi açık"
            !charging -> "Şarj durduruldu"
            state.optInt("minutes", 0) > 0 -> {
                val minutes = state.optInt("minutes")
                val time = SimpleDateFormat("HH:mm", locale).format(Date(System.currentTimeMillis() + minutes * 60000L))
                "%$limit için $minutes dk · bitiş $time"
            }
            else -> "Şarj oluyor"
        }
        add(text(status, 23f, soft, Gravity.RIGHT or Gravity.CENTER_VERTICAL), 1450, 99, 422, 35)
        add(View(context).apply { background = rounded(color(if (day) "#e4e4e4" else "#313131"), 7f) }, 1184, 148, 688, 14)
        if (known && soc > 0) add(View(context).apply { background = rounded(if (soc <= 15) color(if (day) "#b3261e" else "#ff6b5e") else good, 7f) }, 1184, 148, (688 * soc / 100).roundToInt(), 14)
        add(View(context).apply { background = rounded(fill) }, 1184, 192, 688, 100)
        val level = View(context).apply { background = rounded(color(if (day) "#e4e4e4" else "#313131")) }
        add(level, 1184, 192, (688f * (limit - 40) / 60).roundToInt(), 100)
        val limitLabel = text("Şarj sınırı", 24f, ink).apply {
            setCompoundDrawables(Icon(listOf("M12 22v-5", "M9 8V2", "M15 8V2", "M6 8h12v3a6 6 0 0 1-12 0z"), ink).apply { setBounds(0, 0, 34, 34) }, null, null, null)
            compoundDrawablePadding = 16
        }
        add(limitLabel, 1208, 192, 420, 100)
        val limitValue = text("%$limit", 24f, ink, Gravity.RIGHT or Gravity.CENTER_VERTICAL)
        add(limitValue, 1690, 192, 158, 100)
        val seek = NativeDashboardSlider(context, Color.TRANSPARENT, Color.TRANSPARENT).apply {
            max = 6; progress = ((limit - 40) / 10).coerceIn(0, 6)
            contentDescription = "Şarj sınırı"; alpha = 0f
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(bar: SeekBar?, p: Int, fromUser: Boolean) {
                    if (fromUser) { limitValue.text = "%${40 + p * 10}"; level.layoutParams = level.layoutParams.apply { width = (688f * p / 6).roundToInt() } }
                }
                override fun onStartTrackingTouch(bar: SeekBar?) { dragging = true }
                override fun onStopTrackingTouch(bar: SeekBar?) {
                    dragging = false; if (bar != null && !(bar as NativeDashboardSlider).cancelled) action("limit", 40 + bar.progress * 10)
                    signature = ""; render(isDay, latest)
                }
            })
        }
        add(seek, 1184, 192, 688, 100)
        val current = state.optString("current", "Maksimum")
        val currentButtonIndex = childCount
        button("AC akımı    $current  ▾", 1184, 316, 336) {
            val anchor = getChildAt(currentButtonIndex)
            PopupMenu(context, anchor).apply {
                menuOpen = true
                listOf("6 A", "8 A", "16 A", "Maksimum").forEach { menu.add(it) }
                setOnDismissListener { menuOpen = false; render(isDay, latest) }
                setOnMenuItemClickListener { action("current", it.title.toString()); true }; show()
            }
        }
        val lockIcon = listOf("M5 11h14v10H5z", if (locked) "M8 11V7a4 4 0 0 1 8 0v4" else "M8 11V7a4 4 0 0 1 8 0")
        val plugIcon = listOf("M12 22v-5", "M9 8V2", "M15 8V2", "M6 8h12v3a6 6 0 0 1-12 0z")
        button(if (locked) "Şarj kilidini aç" else "Şarjı kilitle", 1536, 316, 336, enabled = plugged, selected = locked, icon = lockIcon) { action("chargeLock", !locked) }
        val canStart = plugged && !charging && soc < limit
        button("Şarjı başlat", 1184, 440, 336, enabled = canStart, fillOverride = if (canStart) good else null, inkOverride = if (canStart) color("#101010") else null, icon = listOf("M12 2a10 10 0 1 0 0 20a10 10 0 0 0 0-20z", "M10 8l6 4-6 4z")) {
            action("startCharge", true)
        }
        button("Şarjı bitir", 1536, 440, 336, enabled = charging, fillOverride = if (charging) color("#d92d20") else null, inkOverride = if (charging) Color.WHITE else null, icon = listOf("M12 2a10 10 0 1 0 0 20a10 10 0 0 0 0-20z", "M9 9h6v6H9z")) { action("stopCharge", true) }
        button("Dışarı güç ver", 1184, 584, 336, selected = state.optBoolean("v2l"), icon = plugIcon) { action("v2l", !state.optBoolean("v2l")) }
        val heating = state.optBoolean("isit")
        val threshold = context.getSharedPreferences("mg4dash_native_dashboard_settings", Context.MODE_PRIVATE).getInt("heatAt", 35)
        val warmInk = color(if (day) "#8a2519" else "#ffc1b6")
        button("Bataryayı ısıt", 1536, 584, 336, fillOverride = if (heating) color(if (day) "#f4cdc6" else "#4c2b2b") else null, inkOverride = if (heating || (known && soc < threshold)) warmInk else null, icon = listOf("M2 7h18v10H2z", "M22 10v4", "M5 13l2-3 2 4 2-4 2 4 2-3h2")) { action("isit", !heating) }
    }
}
