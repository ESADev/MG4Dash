package app.mg4dash.design

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.widget.FrameLayout
import android.widget.TextView
import androidx.core.content.res.ResourcesCompat
import app.mg4dash.R
import org.json.JSONObject
import kotlin.math.roundToInt

/** Gecko home charge controls, positioned in the 1920 × 720 design stage. */
internal class NativeChargeControls(context: Context, private val onAction: (String) -> Unit) : FrameLayout(context) {
    private val font: Typeface? = ResourcesCompat.getFont(context, R.font.barlow_500)
    private val semibold: Typeface? = ResourcesCompat.getFont(context, R.font.barlow_600)
    private var editing = false
    private var day = false
    private var pixel = false
    private var limit = 80
    private var charging = false
    private var locked = false
    private var atLimit = false
    private var plugged = false
    private var dragging = false
    private var latestState = JSONObject()
    private var signature = ""
    private var heatVisible = false
    private var heatActive = false
    private var heatBelow = false
    private var heatWarning = false

    fun render(day: Boolean, state: JSONObject) {
        latestState = state
        this.day = day
        pixel = state.optBoolean("pixel")
        // Keep the captured slider view alive until the gesture ends.
        if (dragging) return
        val nextSignature = "$day:${state.opt("car")}:${state.opt("paused")}:${state.opt("chargeLock")}:${state.opt("limit")}:${state.opt("soc")}:${state.opt("socKnown")}:${state.opt("outsideC")}:${state.opt("isit")}:${state.opt("heatAt")}:${state.opt("outsideAt")}:$editing"
        if (signature == nextSignature) return
        signature = nextSignature
        plugged = state.optString("car") == "charge"
        charging = plugged && !state.optBoolean("paused", true)
        locked = state.optBoolean("chargeLock")
        limit = state.optInt("limit", 80).coerceIn(40, 100)
        val soc = state.optDouble("soc", 0.0)
        atLimit = !charging && soc >= limit
        val socKnown = state.optBoolean("socKnown", false)
        val heatAt = state.optInt("heatAt", 35)
        val outside = state.optDouble("outsideC", Double.NaN)
        heatActive = state.optBoolean("isit")
        heatBelow = socKnown && soc < heatAt
        heatWarning = heatActive && socKnown && soc > heatAt
        // Gecko uses a fixed 10°C threshold here; outsideAt controls the separate outside label.
        heatVisible = heatActive || (heatBelow && outside.isFinite() && outside <= 10)
        if (!plugged) editing = false
        redraw()
    }

    private fun shape(color: Int, radius: Float = 22f) = GradientDrawable().apply {
        setColor(color)
        cornerRadius = if (pixel) 0f else radius
    }
    private fun pixelEdge() = GradientDrawable().apply {
        setColor(Color.TRANSPARENT)
        setStroke(4, NativePixelLook.color(day, NativePixelLook.Role.EDGE))
    }
    private fun put(parent: FrameLayout, view: View, x: Int, y: Int, w: Int, h: Int) {
        parent.addView(view, LayoutParams(w, h).apply { leftMargin = x; topMargin = y })
    }
    private fun label(text: String, size: Float, color: Int) = TextView(context).apply {
        this.text = text; setTextColor(color); setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, size)
        typeface = font; gravity = Gravity.CENTER; includeFontPadding = false
    }
    private fun redraw() {
        removeAllViews()
        val ink = Color.parseColor(if (day) "#121212" else "#f3f3f3")
        val fill = Color.parseColor(if (day) "#ffffff" else "#222222")
        val soft = Color.parseColor(if (day) "#535353" else "#b2b2b2")
        if (heatVisible) {
            val warm = Color.parseColor(if (day) "#8a2519" else "#ffc1b6")
            val heatInk = if (heatBelow || heatWarning || heatActive) warm else ink
            val heat = FrameLayout(context).apply {
                background = shape(if (heatActive) Color.parseColor(if (day) "#f4cdc6" else "#4c2b2b") else fill)
                if (pixel) foreground = pixelEdge()
                isClickable = true; isFocusable = true; isSelected = heatActive
                contentDescription = "Bataryayı ısıt"; setOnClickListener { onAction("heat") }
            }
            put(this, heat, if (plugged) 524 else 168, 442, 227, 100)
            put(heat, Icon(context, if (heatWarning) "warning" else "heat", heatInk, ink), 20, 31, 38, 38)
            put(heat, label("Bataryayı ısıt", 24f, heatInk), 72, 0, 135, 100)
        }
        if (!plugged) return
        val dock = FrameLayout(context)
        put(this, dock, 168, 442, 330, 100)
        fun box(x: Int, w: Int, bg: Int, description: String, action: () -> Unit): FrameLayout {
            val b = FrameLayout(context).apply {
                background = shape(bg); isClickable = true; isFocusable = true
                if (pixel) foreground = pixelEdge()
                contentDescription = description; setOnClickListener { action() }
            }
            put(dock, b, x, 0, w, 100)
            return b
        }
        if (editing) {
            val slide = box(0, 222, fill, "Şarj sınırı %$limit") { }.apply { tag = NativeDesignStage.SILENT_CONTROL }
            val level = View(context).apply { background = shape(Color.parseColor(if (day) "#e4e4e4" else "#313131")) }
            put(slide, level, 0, 0, (222 * (limit - 40) / 60f).roundToInt(), 100)
            put(slide, label("Şarj sınırı", 21f, ink), 14, 0, 110, 100)
            put(slide, label("%$limit", 21f, ink), 157, 0, 51, 100)
            slide.setOnTouchListener { _, event ->
                when (event.actionMasked) {
                    MotionEvent.ACTION_DOWN, MotionEvent.ACTION_MOVE, MotionEvent.ACTION_UP -> {
                        if (event.actionMasked == MotionEvent.ACTION_DOWN) dragging = true
                        val next = (40 + ((event.x / 222f).coerceIn(0f, 1f) * 6).roundToInt() * 10).coerceIn(40, 100)
                        if (next != limit) {
                            limit = next
                            level.layoutParams = (level.layoutParams as LayoutParams).apply { width = (222 * (next - 40) / 60f).roundToInt() }
                            (slide.getChildAt(2) as TextView).text = "%$next"
                            slide.contentDescription = "Şarj sınırı %$next"
                        }
                        if (event.actionMasked == MotionEvent.ACTION_UP) {
                            dragging = false
                            if (limit != latestState.optInt("limit", 80)) onAction("limit:$limit")
                            signature = "" // Accept the next authoritative state update.
                        }
                        true
                    }
                    MotionEvent.ACTION_CANCEL -> {
                        dragging = false; signature = ""; render(day, latestState); true
                    }
                    else -> false
                }
            }
            val confirm = box(230, 100, Color.parseColor(if (day) "#171717" else "#f1f1f1"), "Şarj sınırını onayla") { editing = false; redraw() }
            put(confirm, Icon(context, "check", Color.parseColor(if (day) "#f7f7f7" else "#171717")), 32, 32, 36, 36)
            return
        }
        val runColor = if (atLimit) fill else Color.parseColor(if (charging) "#d92d20" else if (day) "#0cc466" else "#5fd49a")
        val runInk = if (atLimit) soft else if (charging) Color.WHITE else Color.parseColor("#101010")
        val run = box(0, 105, runColor, if (atLimit) "Şarj sınırına ulaşıldı" else if (charging) "Şarjı bitir" else "Şarjı başlat") { if (!atLimit) onAction(if (charging) "stopCharge" else "startCharge") }
        run.isEnabled = !atLimit
        put(run, Icon(context, if (atLimit) "battery" else if (charging) "stop" else "play", runInk), 34, 16, 36, 36)
        put(run, label(if (atLimit) "Sınırda" else if (charging) "Bitir" else "Başlat", 21f, runInk), 0, 60, 105, 26)
        val edit = box(113, 104, fill, "Şarj sınırı %$limit") { editing = true; redraw() }
        put(edit, label("%$limit", 30f, ink).apply { typeface = semibold }, 0, 14, 104, 38)
        put(edit, label("Sınır", 21f, ink), 0, 60, 104, 26)
        val lock = box(225, 105, fill, "Şarj kilidi", { onAction("chargeLock") })
        lock.isSelected = locked
        put(lock, Icon(context, if (locked) "lock" else "unlock", ink), 33, 15, 38, 38)
        put(lock, label(if (locked) "Kilidi aç" else "Kilitle", 21f, ink), 0, 60, 105, 26)
    }

    internal class Icon(context: Context, private val kind: String, color: Int, private val outlineColor: Int = color) : View(context) {
        private val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color; style = Paint.Style.STROKE; strokeWidth = 2f; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
        override fun onDraw(c: Canvas) {
            c.save(); c.scale(width / 24f, height / 24f)
            when (kind) {
                "play", "stop" -> { c.drawCircle(12f, 12f, 9f, p); if (kind == "stop") c.drawRect(9f, 9f, 15f, 15f, p) else { val path = Path().apply { moveTo(10f, 8f); lineTo(16f, 12f); lineTo(10f, 16f); close() }; c.drawPath(path, p) } }
                "battery" -> { c.drawRoundRect(2f, 7f, 20f, 17f, 2f, 2f, p); c.drawLine(22f, 11f, 22f, 13f, p); c.drawLine(6f, 10f, 6f, 14f, p); c.drawLine(10f, 10f, 10f, 14f, p); c.drawLine(14f, 10f, 14f, 14f, p) }
                "warning" -> { c.drawCircle(12f, 12f, 9f, p); c.drawLine(12f, 7f, 12f, 13f, p); c.drawCircle(12f, 17f, .5f, p) }
                "heat" -> { val coilColor = p.color; p.color = outlineColor; c.drawRoundRect(2f, 6f, 19f, 18f, 2f, 2f, p); c.drawLine(22f, 10f, 22f, 14f, p); p.color = coilColor; p.strokeWidth = 1.7f; val coil = Path().apply { moveTo(5.5f, 12f); lineTo(6.5f, 12f); cubicTo(7.3f, 9f, 8.5f, 9f, 9.3f, 12f); cubicTo(10.1f, 15f, 11.3f, 15f, 12.1f, 12f); cubicTo(12.9f, 9f, 14.1f, 9f, 14.9f, 12f); lineTo(16.5f, 12f) }; c.drawPath(coil, p); p.strokeWidth = 2f }
                "check" -> { c.drawLine(5f, 12f, 10f, 17f, p); c.drawLine(10f, 17f, 20f, 7f, p) }
                else -> { c.drawRoundRect(3f, 11f, 21f, 22f, 2f, 2f, p); c.save(); if (kind == "unlock") { c.translate(0f, -2f); c.rotate(24f, 17f, 11f) }; val shackle = Path().apply { moveTo(7f, 11f); lineTo(7f, 7f); cubicTo(7f, .333f, 17f, .333f, 17f, 7f); lineTo(17f, 11f) }; c.drawPath(shackle, p); c.restore() }
            }
            c.restore()
        }
    }
}
