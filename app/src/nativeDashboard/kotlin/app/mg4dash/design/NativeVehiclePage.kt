package app.mg4dash.design

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.SeekBar
import android.widget.TextView
import androidx.core.content.res.ResourcesCompat
import androidx.core.graphics.PathParser
import android.text.SpannableString
import android.text.style.AbsoluteSizeSpan
import android.text.style.ForegroundColorSpan
import app.mg4dash.R
import org.json.JSONObject

/** Vehicle controls in the design's 1920 x 720 coordinate space. */
internal class NativeVehiclePage(context: Context, private val action: (String, Any) -> Unit) : FrameLayout(context) {
    private val font: Typeface? = ResourcesCompat.getFont(context, R.font.barlow_500)
    private var day = false
    private var state = JSONObject()
    private var sheet: String? = null
    private var signature = ""
    private val ink get() = color(if (day) "#121212" else "#f3f3f3")
    private val soft get() = color(if (day) "#777777" else "#aaaaaa")
    private val fill get() = color(if (day) "#ffffff" else "#222222")
    private val fill2 get() = color(if (day) "#e7e7e7" else "#333333")
    private val on get() = color(if (day) "#171717" else "#f1f1f1")
    private val onInk get() = color(if (day) "#f7f7f7" else "#171717")

    fun render(day: Boolean, state: JSONObject) {
        val next = "$day:${state.opt("mode")}:${state.opt("regen")}:${state.opt("tek")}:${state.opt("serit")}:${state.opt("carp")}:${state.opt("hiz")}:${state.opt("kilit")}:${state.opt("sis")}:${state.opt("tyres")}:${state.opt("aux")}:${state.opt("engine")}:${state.opt("cylinders")}:${state.opt("engineVol")}:${state.opt("power")}:${state.opt("steer")}:${state.opt("pedal")}:$sheet"
        if (signature == next) return
        signature = next; this.day = day; this.state = state
        drawPage()
    }

    private fun redraw() { signature = ""; render(day, state) }
    private fun color(s: String) = Color.parseColor(s)
    private fun shape(c: Int, radius: Float = 22f) = GradientDrawable().apply { setColor(c); cornerRadius = radius }
    private fun put(view: View, x: Int, y: Int, w: Int, h: Int) {
        addView(view, LayoutParams(w, h).apply { leftMargin = x; topMargin = y })
    }
    private fun label(text: String, size: Float, c: Int = ink, gravity: Int = Gravity.CENTER): TextView = TextView(context).apply {
        this.text = text; setTextColor(c); setTextSize(TypedValue.COMPLEX_UNIT_PX, size)
        typeface = font; this.gravity = gravity; includeFontPadding = false
    }
    private fun button(x: Int, y: Int, w: Int, h: Int, text: String, active: Boolean = false, icon: String? = null, click: () -> Unit) {
        val fg = if (active) onInk else ink
        val b = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER
            background = shape(if (active) on else fill); isClickable = true; isFocusable = true
            contentDescription = text; isSelected = active; setOnClickListener { click() }
            if (icon != null) {
                addView(Symbol(context, icon, fg), LinearLayout.LayoutParams(36, 36).apply { rightMargin = 14 })
            }
            addView(label(text, 25f, fg), LinearLayout.LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.MATCH_PARENT))
        }
        put(b, x, y, w, h)
    }
    private class Symbol(context: Context, private val name: String, color: Int) : View(context) {
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color; style = Paint.Style.STROKE; strokeWidth = 1.8f; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
        override fun onDraw(canvas: Canvas) {
            canvas.save(); canvas.scale(width / 24f, height / 24f)
            (paths[name] ?: emptyList()).forEach { canvas.drawPath(it, paint) }
            canvas.restore()
        }
        companion object {
            private fun p(d: String) = requireNotNull(PathParser.createPathFromPathData(d))
            private val paths by lazy { mapOf(
                "sis" to listOf(p("M10 4C5 4 3 7 3 12s2 8 7 8V4z"), p("M13 7h8M13 12h8M13 17h8M17 4v16")),
                "engine" to listOf(p("M10 3h6M13 3v4M2 10v6M2 13h4M6 16a2 2 0 0 0 2 2h1l2 2h5l2-4h3v-6h-4l-2-3h-5L8 9H6z")),
                "serit" to listOf(p("M6 5h10a3 3 0 0 1 0 6H8a3 3 0 0 0 0 6h10"), p("M3 5a2 2 0 1 0 4 0a2 2 0 1 0-4 0M16 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0")),
                "carp" to listOf(p("M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z")),
                "hiz" to listOf(p("M3 19a9 9 0 1 1 18 0M12 16l4-4")),
                "kilit" to listOf(p("M5 11h14v10H5zM8 11V8a4 4 0 0 1 8 0v3")),
                "kam" to listOf(p("M4 7h4l2-2h4l2 2h4v12H4zM12 10a3 3 0 1 0 0 6a3 3 0 1 0 0-6")),
                "aux" to listOf(p("M3 7v10h17V7zM20 10h2v4h-2M11 8l-2 4h3l-1 4 4-5h-3l1-3"))
            ) }
        }
    }
    private fun segments(x: Int, y: Int, w: Int, key: String, options: List<String>) {
        put(View(context).apply { background = shape(fill, 26f) }, x, y, w, 108)
        val selected = state.optString(key)
        val cell = (w - 8) / options.size
        options.forEachIndexed { i, value ->
            val b = label(value, 24f, if (value == selected) onInk else ink).apply {
                if (value == selected) background = shape(on)
                isClickable = true; isFocusable = true; isSelected = value == selected
                contentDescription = "$key: $value"
                setOnClickListener {
                    if (key == "mode") sheet = if (value == "Özel") "custom" else null
                    action(key, value); redraw()
                }
            }
            put(b, x + 4 + i * cell, y + 4, cell, 100)
        }
    }
    private fun toggle(x: Int, y: Int, text: String, key: String, w: Int = 279) {
        button(x, y, w, 100, text, state.optBoolean(key), key.takeUnless { it == "tek" }) { action(key, !state.optBoolean(key)) }
    }
    private fun drawPage() {
        removeAllViews()
        put(label("Araç", 34f, ink, Gravity.CENTER_VERTICAL or Gravity.START), 168, 48, 500, 58)
        val tyres = state.optJSONArray("tyres")
        listOf(Triple(0, 575, 161), Triple(1, 834, 161), Triple(2, 572, 515), Triple(3, 838, 515)).forEach { (i, anchor, y) ->
            val value = tyres?.optString(i, "–") ?: "–"
            val isLeft = i % 2 == 0
            val formatted = SpannableString("$value kPa").apply {
                setSpan(AbsoluteSizeSpan(22), value.length, length, 0)
                setSpan(ForegroundColorSpan(soft), value.length, length, 0)
            }
            val v = label("", 46f, ink, if (isLeft) Gravity.END or Gravity.CENTER_VERTICAL else Gravity.START or Gravity.CENTER_VERTICAL).apply {
                text = formatted; contentDescription = "${listOf("Ön sol", "Ön sağ", "Arka sol", "Arka sağ")[i]} lastik, $value kPa"
            }
            put(v, if (isLeft) anchor - 250 else anchor + 125, y - 31, 125, 62)
            put(View(context).apply { background = shape(soft, 1f) }, if (isLeft) anchor - 104 else anchor, y - 1, 104, 2)
            put(View(context).apply { background = shape(if (day) 0xff777777.toInt() else 0xff444444.toInt(), 10f) }, anchor - 10, y - 10, 20, 20)
            put(View(context).apply { background = shape(ink, 5f) }, anchor - 5, y - 5, 10, 10)
        }
        val aux = if (state.has("aux") && !state.isNull("aux")) "${state.opt("aux")} V" else "–"
        put(Symbol(context, "aux", soft), 645, 644, 28, 28)
        put(label("Akü     $aux", 25f, soft), 675, 636, 122, 40)
        toggle(168, 584, "Sis farı", "sis", 260)
        button(982, 584, 260, 100, "Motor sesi", icon = "engine") { sheet = if (sheet == "engine") null else "engine"; redraw() }
        put(label("Sürüş modu", 25f, ink, Gravity.START or Gravity.CENTER_VERTICAL), 1300, 36, 572, 36)
        segments(1300, 78, 572, "mode", listOf("Kar", "Eko", "Normal", "Spor", "Özel"))
        put(label("Geri kazanım", 25f, ink, Gravity.START or Gravity.CENTER_VERTICAL), 1300, 198, 572, 36)
        segments(1300, 240, 572, "regen", listOf("Düşük", "Orta", "Yüksek", "Oto"))
        toggle(1300, 356, "Tek pedal", "tek")
        toggle(1593, 356, "Şerit takip", "serit")
        toggle(1300, 470, "Çarpışma", "carp")
        toggle(1593, 470, "Hız uyarısı", "hiz")
        toggle(1300, 584, if (state.optBoolean("kilit")) "Kilitli" else "Kilit açık", "kilit")
        button(1593, 584, 279, 100, "360° kamera", icon = "kam") { action("kam", true) }
        when (sheet) { "custom" -> customSheet(); "engine" -> engineSheet() }
    }
    private fun sheetBase(title: String) {
        put(View(context).apply { background = shape(fill2, 30f) }, 1292, 189, 588, 503)
        put(label(title, 30f, ink, Gravity.START or Gravity.CENTER_VERTICAL), 1320, 201, 420, 64)
        button(1760, 201, 100, 64, "✕") { sheet = null; redraw() }
    }
    private fun customSheet() {
        sheetBase("Özel mod")
        listOf(Triple("power", "Güç", listOf("Eko", "Normal", "Spor")), Triple("steer", "Direksiyon", listOf("Konfor", "Normal", "Spor")), Triple("pedal", "Fren pedalı", listOf("Konfor", "Normal", "Spor"))).forEachIndexed { i, (key, title, options) ->
            val y = 278 + i * 130
            put(label(title, 24f, ink, Gravity.START or Gravity.CENTER_VERTICAL), 1320, y, 140, 100)
            segments(1468, y, 388, key, options)
        }
    }
    private fun engineSheet() {
        sheetBase("Motor sesi")
        button(1308, 278, 556, 100, if (state.optBoolean("engine")) "Motor sesini kapat" else "Motor sesini aç", state.optBoolean("engine")) { action("engine", !state.optBoolean("engine")) }
        segments(1308, 402, 556, "cylinders", listOf("4 silindir", "6 silindir", "V8"))
        put(label("Ses düzeyi   ${state.optInt("engineVol", 0)}", 24f, ink, Gravity.START or Gravity.CENTER_VERTICAL), 1324, 528, 520, 48)
        val seek = NativeDashboardSlider(context, fill, fill2).apply {
            max = 40; progress = (state.optInt("engineVol", 0).coerceIn(0, 200) / 5)
            contentDescription = "Motor sesi düzeyi"
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(bar: SeekBar?, value: Int, fromUser: Boolean) { }
                override fun onStartTrackingTouch(bar: SeekBar?) { }
                override fun onStopTrackingTouch(bar: SeekBar?) { if (bar != null && !(bar as NativeDashboardSlider).cancelled) action("engineVol", bar.progress * 5) }
            })
        }
        put(seek, 1324, 580, 520, 70)
    }
}
