package app.mg4dash.design

import android.content.Context
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.TextView
import androidx.core.content.res.ResourcesCompat
import app.mg4dash.R
import org.json.JSONObject
import java.util.concurrent.Executors
import kotlin.math.roundToInt

/** Responsive dashboard beside projection, in stage pixels (340–1156 by 720). */
internal class NativeProjectionDashboard(context: Context, private val onAction: (String) -> Unit) : FrameLayout(context) {
    private val font: Typeface? = ResourcesCompat.getFont(context, R.font.barlow_500)
    private var day = false
    private var state = JSONObject()
    private var time = ""
    private var cover: Drawable? = null
    private var progress = 0f
    private var tab = 0
    private var editingLimit = false
    private var draggingLimit = false
    private var draftLimit = 80
    private var backdrop: Drawable? = null
    private var backdropLook: Boolean? = null
    private val decoder = Executors.newSingleThreadExecutor()
    private val ink get() = Color.parseColor(if (day) "#171717" else "#f3f3f3")
    private val soft get() = Color.parseColor(if (day) "#666666" else "#aaaaaa")
    private val fill get() = Color.parseColor(if (day) "#ffffff" else "#252525")
    private val selected get() = Color.parseColor(if (day) "#171717" else "#f1f1f1")
    private val selectedInk get() = Color.parseColor(if (day) "#f7f7f7" else "#171717")

    fun render(day: Boolean, state: JSONObject, time: String, cover: Drawable?, progress: Float) {
        this.day = day; this.state = state; this.time = time; this.cover = cover; this.progress = progress
        loadBackdrop(day)
        if (state.optString("car") != "charge") editingLimit = false
        if (width > 0 && !draggingLimit) drawPanel()
    }
    private fun loadBackdrop(day: Boolean) {
        if (backdropLook == day) return
        backdropLook = day
        val look = if (day) "day" else "night"
        decoder.execute {
            val bitmap = try { context.assets.open("design/media/home-$look.webp").use { BitmapFactory.decodeStream(it) } } catch (_: Exception) { null }
            post {
                if (backdropLook == day && bitmap != null) {
                    backdrop = BitmapDrawable(resources, bitmap)
                    if (width > 0 && !draggingLimit) drawPanel()
                } else bitmap?.recycle()
            }
        }
    }
    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        if (w > 0) drawPanel()
    }
    private fun shape(c: Int, r: Float = 22f) = GradientDrawable().apply { setColor(c); cornerRadius = r }
    private fun put(v: View, x: Int, y: Int, w: Int, h: Int) {
        if (w <= 0 || h <= 0) return
        addView(v, LayoutParams(w, h).apply { leftMargin = x; topMargin = y })
    }
    private fun text(value: String, size: Float, color: Int = ink, gravity: Int = Gravity.CENTER): TextView = TextView(context).apply {
        text = value; setTextSize(TypedValue.COMPLEX_UNIT_PX, size); setTextColor(color)
        typeface = font; this.gravity = gravity; includeFontPadding = false; maxLines = 1
        ellipsize = android.text.TextUtils.TruncateAt.END
    }
    private fun button(x: Int, y: Int, w: Int, h: Int, title: String, action: String, active: Boolean = false, round: Boolean = false) {
        put(text(title, 24f, if (active) selectedInk else ink).apply {
            background = shape(if (active) selected else fill, if (round) 50f else 22f)
            isClickable = true; isFocusable = true; contentDescription = title; isSelected = active
            setOnClickListener { onAction(action) }
        }, x, y, w, h)
    }
    private fun drawPanel() {
        removeAllViews()
        val w = width
        val pad = if (w < 480) 16 else 24
        val content = w - 2 * pad
        setBackgroundColor(Color.parseColor(if (day) "#e3e3e3" else "#101010"))
        backdrop?.let { image ->
            put(ImageView(context).apply { setImageDrawable(image); scaleType = ImageView.ScaleType.CENTER_CROP }, 0, 0, w, 720)
            put(View(context).apply { background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(if (day) 0x66e3e3e3 else 0x66000000, if (day) 0x22e3e3e3 else 0x22000000, if (day) 0xdde3e3e3.toInt() else 0xdd101010.toInt())) }, 0, 0, w, 720)
        }
        val homeWidth = 80
        if (state.optString("car") != "charge") put(text(time, 52f, ink, Gravity.CENTER_VERTICAL or Gravity.START), pad, 32, content - homeWidth, 66)
        button(w - pad - homeWidth, 30, homeWidth, 72, "⌂", "home")
        val charge = state.optString("car") == "charge"
        if (charge) {
            val soc = if (state.optBoolean("socKnown", false)) "%${state.optInt("soc")}" else "%–"
            val charging = !state.optBoolean("paused", true)
            put(text(soc, 34f, ink, Gravity.START or Gravity.CENTER_VERTICAL), pad, 16, 115, 40)
            val info = if (charging) "Şarj oluyor" else if (!state.optBoolean("chargeLock")) "Kilit açık" else if (state.optDouble("soc", 0.0) >= state.optInt("limit", 80)) "Sınırda" else "Durduruldu"
            put(text(info, 21f, soft, Gravity.START or Gravity.CENTER_VERTICAL), pad, 58, (content - 116).coerceAtLeast(80), 32)
            val barWidth = minOf(256, content - 116).coerceAtLeast(80)
            put(View(context).apply { background = shape(if (day) 0xffcccccc.toInt() else 0xff393939.toInt(), 5f) }, pad, 98, barWidth, 10)
            put(View(context).apply { background = shape(0xff5fd49a.toInt(), 5f) }, pad, 98, (barWidth * state.optDouble("soc", 0.0).toFloat().coerceIn(0f, 100f) / 100f).toInt(), 10)
            chargeControls(pad, if (w < 600) 248 else 364, content, w < 600)
        } else {
        val statY = if (w < 600) 272 else if (w >= 980) 392 else 364
        val headline = if (charge) "%${if (state.optBoolean("socKnown", true)) state.optInt("soc").toString() else "–"}" else if (state.optString("car") == "drive") "${state.optInt("speed")} km/sa" else "${state.optString("range", "–")} km"
        val secondary = if (charge) "${state.optString("range", "–")} km" else if (state.optBoolean("socKnown", true)) "%${state.optInt("soc")}" else "%–"
        put(text(headline, if (w < 480) 32f else 38f, ink, Gravity.START or Gravity.CENTER_VERTICAL), pad, statY, content * 2 / 3, 50)
        put(text(secondary, 22f, soft, Gravity.END or Gravity.CENTER_VERTICAL), pad + content * 2 / 3, statY, content / 3, 50)
        put(View(context).apply { background = shape(if (day) 0xffcccccc.toInt() else 0xff393939.toInt(), 5f) }, pad, statY + 58, content, 10)
        val batteryWidth = (content * (state.optDouble("soc", 0.0).toFloat().coerceIn(0f, 100f) / 100f)).toInt()
        put(View(context).apply { background = shape(0xff85c99f.toInt(), 5f) }, pad, statY + 58, batteryWidth, 10)
        }
        val socKnown = state.optBoolean("socKnown", false)
        val socValue = state.optDouble("soc", 0.0)
        val heatAt = state.optInt("heatAt", 35)
        val heat = state.optBoolean("isit")
        val outside = state.optDouble("outsideC", Double.NaN)
        if (heat || (socKnown && socValue < heatAt && outside.isFinite() && outside <= 10)) {
            val warning = heat && socKnown && socValue > heatAt
            button(w - pad - homeWidth - 88, 30, 76, 72, if (warning) "!" else "♨", "heat", heat)
        }
        if (w >= 980) {
            val column = (content - 32) / 3
            media(pad, 484, column, 216, true)
            climate(pad + column + 16, 484, column, true)
            seats(pad + (column + 16) * 2, 484, column)
        } else {
            val top = if (w < 600) 364 else 480
            val tall = w < 600
            when (tab) { 0 -> media(pad, top, content, if (tall) 216 else 100, tall); 1 -> climate(pad, top, content, tall); else -> seats(pad, top, content) }
            val cell = content / 3
            listOf("♫", "❄", "♧").forEachIndexed { i, title ->
                put(text(title, 32f, if (tab == i) selectedInk else ink).apply {
                    background = shape(if (tab == i) selected else fill)
                    contentDescription = listOf("Müzik", "Klima", "Araç")[i]
                    isClickable = true; isFocusable = true; isSelected = tab == i
                    setOnClickListener { tab = i; drawPanel() }
                }, pad + i * cell, 596, if (i == 2) content - i * cell else cell, 100)
            }
        }
    }
    private fun chargeControls(x: Int, y: Int, w: Int, narrow: Boolean) {
        val limit = state.optInt("limit", 80).coerceIn(40, 100)
        val charging = !state.optBoolean("paused", true)
        val atLimit = !charging && state.optDouble("soc", 0.0) >= limit
        if (editingLimit) {
            val sliderWidth = (w - 108).coerceAtLeast(1)
            val slider = FrameLayout(context).apply { background = shape(fill); contentDescription = "Şarj sınırı %$draftLimit"; isFocusable = true }
            val level = View(context).apply { background = shape(if (day) 0xffe4e4e4.toInt() else 0xff313131.toInt()) }
            slider.addView(level, LayoutParams((sliderWidth * (draftLimit - 40) / 60f).roundToInt(), 100))
            val caption = text("Şarj sınırı  %$draftLimit", if (narrow) 21f else 24f)
            slider.addView(caption, LayoutParams(LayoutParams.MATCH_PARENT, 100))
            slider.setOnTouchListener { _, event ->
                when (event.actionMasked) {
                    MotionEvent.ACTION_DOWN, MotionEvent.ACTION_MOVE, MotionEvent.ACTION_UP -> {
                        if (event.actionMasked == MotionEvent.ACTION_DOWN) draggingLimit = true
                        draftLimit = (40 + ((event.x / sliderWidth).coerceIn(0f, 1f) * 6).roundToInt() * 10).coerceIn(40, 100)
                        level.layoutParams = (level.layoutParams as LayoutParams).apply { width = (sliderWidth * (draftLimit - 40) / 60f).roundToInt() }
                        caption.text = "Şarj sınırı  %$draftLimit"; slider.contentDescription = "Şarj sınırı %$draftLimit"
                        if (event.actionMasked == MotionEvent.ACTION_UP) { draggingLimit = false; if (draftLimit != state.optInt("limit", 80)) onAction("limit:$draftLimit") }
                        true
                    }
                    MotionEvent.ACTION_CANCEL -> { draggingLimit = false; draftLimit = state.optInt("limit", 80); drawPanel(); true }
                    else -> false
                }
            }
            put(slider, x, y, sliderWidth, 100)
            put(text("✓", 36f, selectedInk).apply { background = shape(selected); isClickable = true; isFocusable = true; contentDescription = "Şarj sınırını onayla"; setOnClickListener { editingLimit = false; drawPanel() } }, x + w - 100, y, 100, 100)
            return
        }
        val cell = (w - 16) / 3
        val runBg = if (atLimit) fill else Color.parseColor(if (charging) "#d92d20" else if (day) "#0cc466" else "#5fd49a")
        put(text(if (atLimit) "⊙\nSınırda" else if (charging) "⊙\nBitir" else "▷\nBaşlat", if (narrow) 21f else 24f, if (atLimit) soft else if (charging) Color.WHITE else Color.BLACK).apply {
            maxLines = 2; background = shape(runBg); isEnabled = !atLimit; isClickable = !atLimit; isFocusable = true
            contentDescription = if (atLimit) "Şarj sınırına ulaşıldı" else if (charging) "Şarjı bitir" else "Şarjı başlat"
            setOnClickListener { onAction(if (charging) "stopCharge" else "startCharge") }
        }, x, y, cell, 100)
        put(text(if (narrow) "%$limit\nSınır" else "%$limit  Sınır", if (narrow) 21f else 24f).apply {
            maxLines = 2; background = shape(fill); isClickable = true; isFocusable = true; contentDescription = "Şarj sınırı %$limit"
            setOnClickListener { draftLimit = limit; editingLimit = true; drawPanel() }
        }, x + cell + 8, y, cell, 100)
        button(x + 2 * (cell + 8), y, w - 2 * (cell + 8), 100, if (state.optBoolean("chargeLock")) "Kilidi aç" else "Kilitle", "chargeLock")
    }
    private fun media(x: Int, y: Int, w: Int, h: Int, tall: Boolean) {
        val media = state.optJSONObject("media") ?: JSONObject()
        val playing = media.optBoolean("playing")
        if (tall) put(View(context).apply { background = shape(fill, 26f) }, x, y, w, h)
        val size = if (tall) 68 else 76
        val coverView = ImageView(context).apply {
            setImageDrawable(cover); scaleType = ImageView.ScaleType.CENTER_CROP
            background = shape(if (day) 0xffbbbbbb.toInt() else 0xff444444.toInt(), 14f)
            clipToOutline = true
        }
        put(coverView, x + 12, y + 16, size, size)
        val controlsWidth = if (tall) 0 else 170
        val trackWidth = (w - size - 40 - controlsWidth).coerceAtLeast(48)
        put(text(media.optString("title", "Çalan bir şey yok"), 25f, ink, Gravity.START or Gravity.CENTER_VERTICAL), x + size + 24, y + 14, trackWidth, 38)
        put(text(media.optString("artist", ""), 20f, soft, Gravity.START or Gravity.CENTER_VERTICAL), x + size + 24, y + 52, trackWidth, 30)
        put(View(context).apply { background = shape(soft, 2f); alpha = .55f }, x + size + 24, y + 88, (trackWidth * progress.coerceIn(0f, 1f)).toInt(), 3)
        put(View(context).apply { isClickable = true; isFocusable = true; contentDescription = "Müzikçaları aç"; setOnClickListener { onAction("music") } }, x, y, w - controlsWidth, 100)
        if (tall) {
            val cell = w / 3
            button(x + 4, y + 108, cell - 8, 96, "◀◀", "previous", round = true)
            button(x + cell + 4, y + 108, cell - 8, 96, if (playing) "Ⅱ" else "▶", "play", true, true)
            button(x + 2 * cell + 4, y + 108, w - 2 * cell - 8, 96, "▶▶", "next", round = true)
        } else {
            button(x + w - 164, y, 76, 100, if (playing) "Ⅱ" else "▶", "play", true)
            button(x + w - 80, y, 80, 100, "▶▶", "next")
        }
    }
    private fun climate(x: Int, y: Int, w: Int, tall: Boolean) {
        val temp = if (state.isNull("temp") || !state.has("temp")) "–°" else "${state.optInt("temp")}°"
        if (tall) {
            val side = minOf(100, (w - 80) / 3)
            button(x, y, side, 100, "−", "temp:-1", round = true)
            put(text(temp, 46f), x + side, y, w - 2 * side, 100)
            button(x + w - side, y, side, 100, "+", "temp:1", round = true)
            val cell = (w - 16) / 3
            button(x, y + 116, cell, 100, "A/C", "ac", state.optBoolean("ac"))
            button(x + cell + 8, y + 116, cell, 100, "Oto", "oto", state.optBoolean("oto"))
            button(x + 2 * (cell + 8), y + 116, w - 2 * (cell + 8), 100, "Fan ${state.optInt("fan")}", "fan")
        } else {
            val cell = w / 6
            button(x, y, cell, 100, "−", "temp:-1", round = true)
            put(text(temp, 38f), x + cell, y, cell, 100)
            button(x + 2 * cell, y, cell, 100, "+", "temp:1", round = true)
            button(x + 3 * cell, y, cell, 100, "A/C", "ac", state.optBoolean("ac"))
            button(x + 4 * cell, y, cell, 100, "Oto", "oto", state.optBoolean("oto"))
            button(x + 5 * cell, y, w - 5 * cell, 100, "Fan", "fan")
        }
    }
    private fun seats(x: Int, y: Int, w: Int) {
        val cell = (w - 16) / 3
        button(x, y, cell, 100, "Sürücü ${state.optInt("kd")}", "kd", state.optInt("kd") > 0)
        button(x + cell + 8, y, cell, 100, "Direksiyon", "dir", state.optBoolean("dir"))
        button(x + 2 * (cell + 8), y, w - 2 * (cell + 8), 100, "Yolcu ${state.optInt("ks")}", "ks", state.optInt("ks") > 0)
    }
}
