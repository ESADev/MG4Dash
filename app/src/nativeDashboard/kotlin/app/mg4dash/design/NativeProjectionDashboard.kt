package app.mg4dash.design

import android.content.Context
import android.graphics.BitmapFactory
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Matrix
import android.graphics.RectF
import android.graphics.BitmapShader
import android.graphics.LinearGradient
import android.graphics.Shader
import android.graphics.Color
import android.graphics.Typeface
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
    private var station: JSONObject? = null
    private var progress = 0f
    private var tab = 0
    private var editingLimit = false
    private var draggingLimit = false
    private var draftLimit = 80
    private data class BackdropLook(val day: Boolean, val pixel: Boolean)
    private var backdrop: Bitmap? = null
    private var backdropLook: BackdropLook? = null
    private var pixel = false
    private val decoder = Executors.newSingleThreadExecutor()
    private val backdropPaint = Paint()
    private val matrix = Matrix()
    private val picture = RectF()
    private var backdropShader: BitmapShader? = null
    private var groundShader: BitmapShader? = null
    private var shade: LinearGradient? = null
    private var backdropChanged: (() -> Unit)? = null
    private var released = false
    private var panelSignature: List<Any?>? = null
    private val layoutControls = Runnable { if (!released && width > 0 && !draggingLimit) drawPanel() }
    private val ink get() = palette(NativePixelLook.Role.INK, 0xff121212.toInt(), 0xfff3f3f3.toInt())
    private val soft get() = palette(NativePixelLook.Role.SOFT, 0xff535353.toInt(), 0xffb2b2b2.toInt())
    private val fill get() = palette(NativePixelLook.Role.FILL, Color.WHITE, 0xff222222.toInt())
    private val selected get() = palette(NativePixelLook.Role.ON, 0xff171717.toInt(), 0xfff1f1f1.toInt())
    private val selectedInk get() = palette(NativePixelLook.Role.ON_INK, 0xfff7f7f7.toInt(), 0xff171717.toInt())
    private fun palette(role: NativePixelLook.Role, light: Int, dark: Int) =
        if (pixel) NativePixelLook.color(day, role) else if (day) light else dark

    init { setWillNotDraw(false) }

    fun render(day: Boolean, state: JSONObject, time: String, cover: Drawable?, progress: Float, pixel: Boolean, station: JSONObject?) {
        this.pixel = pixel
        this.station = station
        this.day = day; this.state = state; this.time = time; this.cover = cover; this.progress = progress
        loadBackdrop(BackdropLook(day, pixel))
        if (state.optString("car") != "charge") editingLimit = false
        val media = state.optJSONObject("media")
        val signature = listOf(day, pixel, time, cover, (progress * 200).roundToInt(),
            station?.optString("name") ?: media?.optString("title"),
            station?.optString("detail") ?: media?.optString("artist"), media?.optBoolean("playing")) +
            panelKeys.map(state::opt)
        if (width > 0 && !draggingLimit && panelSignature != signature) {
            panelSignature = signature
            drawPanel()
        }
    }
    private fun loadBackdrop(style: BackdropLook) {
        if (released || backdropLook == style) return
        backdropLook = style
        val look = if (style.day) "day" else "night"
        val path = if (style.pixel) "design/media/pixel/still-home-$look.png" else "design/media/home-$look.webp"
        decoder.execute {
            val bitmap = runCatching { context.assets.open(path).use { BitmapFactory.decodeStream(it) } }.getOrNull()
            val ground = bitmap?.let(::extendGround)
            post {
                if (!released && backdropLook == style && bitmap != null) {
                    backdrop = bitmap
                    backdropShader = BitmapShader(bitmap, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
                    groundShader = ground?.let { BitmapShader(it, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP) }
                    positionBackdrop()
                } else {
                    bitmap?.recycle()
                    ground?.recycle()
                }
            }
        }
    }
    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        positionBackdrop()
        // onSizeChanged runs after child measurement. Rebuild on the next traversal so all
        // controls are measured at their new width before they are drawn or hit-tested.
        removeCallbacks(layoutControls)
        if (w > 0) post(layoutControls)
    }

    fun setBackdropInvalidator(listener: () -> Unit) { backdropChanged = listener }

    private fun positionBackdrop() {
        // design/app.js: fit the home picture above the controls. The bitmap's edge colors
        // continue out to the device surface, including the gap and its rounded corners.
        val panelRatio = (width / 640f).coerceAtMost(1.15f)
        val compact = width < 600
        val scale = if (compact) minOf(.32f, .60f * panelRatio * .74f) else .60f * panelRatio
        val left = width / 2f - 960f * scale
        val top = (if (compact) 178f else 218f) - 325f * scale
        val pictureWidth = 1920f * scale
        val pictureHeight = 720f * scale
        picture.set(left, top, left + pictureWidth, top + pictureHeight)
        backdrop?.let {
            matrix.setScale(pictureWidth / it.width, pictureHeight / it.height)
            matrix.postTranslate(left, top)
            backdropShader?.setLocalMatrix(matrix)
            matrix.setScale(pictureWidth / GROUND_COLUMNS, pictureHeight / GROUND_ROWS)
            matrix.postTranslate(left - 4 * pictureWidth, top - 3 * pictureHeight)
            groundShader?.setLocalMatrix(matrix)
        }
        val lift = if (compact) 114f else 0f
        val shadeColor = if (pixel) NativePixelLook.color(day, NativePixelLook.Role.SHADE)
                         else if (day) 0xffeeeeee.toInt() else 0xff0a0a0a.toInt()
        shade = if (pixel) null else LinearGradient(0f, 320f - lift, 0f, 520f - lift, shadeColor and 0xffffff,
            (shadeColor and 0xffffff) or 0x80000000.toInt(), Shader.TileMode.CLAMP)
        invalidate()
        backdropChanged?.invoke()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        drawBackdrop(canvas)
    }

    /** Paint the same backdrop beyond the panel edge, without drawing its controls. */
    fun drawBackdrop(canvas: Canvas) {
        backdropPaint.color = if (pixel) NativePixelLook.color(day, NativePixelLook.Role.GROUND)
                              else if (day) 0xffe3e3e3.toInt() else 0xff101010.toInt()
        backdropPaint.isFilterBitmap = !pixel
        backdropPaint.shader = groundShader
        canvas.drawPaint(backdropPaint)
        val image = backdrop
        if (pixel && image != null) {
            backdropPaint.shader = null
            canvas.drawBitmap(image, null, picture, backdropPaint)
        } else if (backdropShader != null) {
            backdropPaint.shader = backdropShader
            canvas.drawRect(picture, backdropPaint)
        }
        if (shade != null) {
            backdropPaint.shader = shade
            canvas.drawPaint(backdropPaint)
        }
        backdropPaint.shader = null
    }

    fun release() {
        released = true
        removeCallbacks(layoutControls)
        decoder.shutdownNow()
        backdrop = null
        backdropShader = null
        groundShader = null
        backdropChanged = null
    }
    private fun shape(c: Int, r: Float = 22f) = GradientDrawable().apply { setColor(c); cornerRadius = if (pixel) 0f else r }
    private fun put(v: View, x: Int, y: Int, w: Int, h: Int, outlined: Boolean = v.isClickable && v.background != null) {
        if (w <= 0 || h <= 0) return
        if (pixel && outlined) v.foreground = GradientDrawable().apply {
            setColor(Color.TRANSPARENT)
            setStroke(4, NativePixelLook.color(day, NativePixelLook.Role.EDGE))
        }
        addView(v, LayoutParams(w, h).apply { leftMargin = x; topMargin = y })
    }
    private fun text(value: String, size: Float, color: Int = ink, gravity: Int = Gravity.CENTER): TextView = TextView(context).apply {
        text = value; setTextSize(TypedValue.COMPLEX_UNIT_PX, size); setTextColor(color)
        typeface = if (pixel) NativePixelLook.font(context) else font
        this.gravity = gravity; includeFontPadding = false; maxLines = 1
        ellipsize = android.text.TextUtils.TruncateAt.END
    }
    private fun button(x: Int, y: Int, w: Int, h: Int, title: String, action: String, active: Boolean = false, round: Boolean = false) {
        put(text(title, 24f, if (active) selectedInk else ink).apply {
            background = shape(if (active) selected else fill, if (round) 50f else 22f)
            isClickable = true; isFocusable = true; contentDescription = title; isSelected = active
            setOnClickListener { onAction(action) }
        }, x, y, w, h)
    }
    private fun iconButton(x: Int, y: Int, w: Int, h: Int, icon: String, label: String, background: Int, foreground: Int,
                           radius: Float, activate: () -> Unit) {
        val box = FrameLayout(context).apply {
            this.background = shape(background, radius)
            isFocusable = true
            contentDescription = label
            setOnClickListener { activate() }
            addView(NativeHomeControls.Symbol(context, icon, foreground, pixel), LayoutParams(36, 36, Gravity.CENTER))
        }
        put(box, x, y, w, h)
    }
    private fun drawPanel() {
        removeAllViews()
        val w = width
        val pad = if (w < 480) 16 else 24
        val content = w - 2 * pad
        if (state.optString("car") != "charge") put(text(time, 52f, ink, Gravity.CENTER_VERTICAL or Gravity.START), pad, 32, content, 66)
        val charge = state.optString("car") == "charge"
        if (charge) {
            val soc = if (state.optBoolean("socKnown", false)) "%${state.optInt("soc")}" else "%–"
            put(text(soc, 34f, ink, Gravity.START or Gravity.CENTER_VERTICAL).apply {
                typeface = resources.getFont(R.font.barlow_600)
            }, pad, 16, 115, 40)
            val barWidth = minOf(256, content - 116).coerceAtLeast(80)
            val range = state.optString("range", "–")
            put(text("$range km", 21f, ink, Gravity.END or Gravity.CENTER_VERTICAL), pad, 24, barWidth, 36)
            batteryBar(pad, 63, barWidth)
            chargeControls(pad, if (w < 600) 248 else 364, content, w < 600)
        } else {
            val statY = if (w < 600) 272 else if (w >= 980) 392 else 364
            val headline = if (state.optString("car") == "drive") "${state.optInt("speed")} km/sa" else "${state.optString("range", "–")} km"
            val secondary = if (state.optBoolean("socKnown")) "%${state.optInt("soc")}" else "%–"
            put(text(headline, if (w < 480) 32f else 38f, ink, Gravity.START or Gravity.CENTER_VERTICAL), pad, statY, content * 2 / 3, 50)
            put(text(secondary, 22f, soft, Gravity.END or Gravity.CENTER_VERTICAL), pad + content * 2 / 3, statY, content / 3, 50)
            batteryBar(pad, statY + 58, content)
        }
        val socKnown = state.optBoolean("socKnown", false)
        val socValue = state.optDouble("soc", 0.0)
        val heatAt = state.optInt("heatAt", 35)
        val heat = state.optBoolean("isit")
        val outside = state.optDouble("outsideC", Double.NaN)
        if (heat || (socKnown && socValue < heatAt && outside.isFinite() && outside <= 10)) {
            val warning = heat && socKnown && socValue > heatAt
            val warm = if (day) 0xff8a2519.toInt() else 0xffffc1b6.toInt()
            val heatButton = FrameLayout(context).apply {
                background = shape(if (!heat) fill else if (day) 0xfff4cdc6.toInt() else 0xff4c2b2b.toInt())
                contentDescription = "Bataryayı ısıt"
                isFocusable = true
                isSelected = heat
                setOnClickListener { onAction("heat") }
                addView(NativeChargeControls.Icon(context, if (warning) "warning" else "heat", warm, ink),
                    LayoutParams(36, 36, Gravity.CENTER))
            }
            put(heatButton, w - pad - 76, 24, 76, 76)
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
            put(View(context).apply { background = shape(fill) }, pad, 596, content, 100)
            listOf("music" to "Müzik", "fan" to "Klima", "vehicle" to "Araç").forEachIndexed { i, (icon, title) ->
                iconButton(pad + i * cell, 596, if (i == 2) content - i * cell else cell, 100, icon, title,
                    if (tab == i) selected else Color.TRANSPARENT, if (tab == i) selectedInk else ink, 22f) {
                    tab = i
                    drawPanel()
                }
            }
        }
    }

    private fun batteryBar(x: Int, y: Int, width: Int) {
        val fillColor = palette(NativePixelLook.Role.FILL2, 0xffe4e4e4.toInt(), 0xff313131.toInt())
        val inset = if (pixel) 4 else 0
        val fillY = y + if (pixel) 1 else 0
        put(View(context).apply { background = shape(fillColor, 5f) }, x, y - if (pixel) 3 else 0, width, if (pixel) 16 else 10, outlined = pixel)
        if (state.optBoolean("socKnown")) {
            val value = ((width - inset * 2) * state.optDouble("soc", 0.0).coerceIn(0.0, 100.0) / 100).roundToInt()
            val good = palette(NativePixelLook.Role.GOOD, 0xff0cc466.toInt(), 0xff5fd49a.toInt())
            put(View(context).apply { background = shape(good, 5f) }, x + inset, fillY, value, if (pixel) 8 else 10)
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
            val confirm = FrameLayout(context).apply {
                background = shape(selected)
                isFocusable = true
                contentDescription = "Şarj sınırını onayla"
                setOnClickListener { editingLimit = false; drawPanel() }
                addView(NativeChargeControls.Icon(context, "check", selectedInk), LayoutParams(36, 36, Gravity.CENTER))
            }
            put(confirm, x + w - 100, y, 100, 100)
            return
        }
        val cell = (w - 16) / 3
        val runBg = when {
            atLimit -> fill
            charging -> palette(NativePixelLook.Role.BAD, 0xffd92d20.toInt(), 0xffd92d20.toInt())
            else -> palette(NativePixelLook.Role.GOOD, 0xff0cc466.toInt(), 0xff5fd49a.toInt())
        }
        val runInk = if (atLimit) soft else if (charging) Color.WHITE else 0xff101010.toInt()
        val runTitle = if (atLimit) "Sınırda" else if (charging) "Bitir" else "Başlat"
        val runLabel = if (atLimit) "Şarj sınırına ulaşıldı" else if (charging) "Şarjı bitir" else "Şarjı başlat"
        val runIcon = if (atLimit) "battery" else if (charging) "stop" else "play"
        val run = chargeKey(narrow, runBg, NativeChargeControls.Icon(context, runIcon, runInk), 36, runTitle, runLabel, runInk) {
            onAction(if (charging) "stopCharge" else "startCharge")
        }.apply { isEnabled = !atLimit }
        put(run, x, y, cell, 100)
        val limitNumber = text("%$limit", 30f).apply { if (!pixel) typeface = resources.getFont(R.font.barlow_600) }
        val limitKey = chargeKey(narrow, fill, limitNumber, 78, "Sınır", "Şarj sınırı %$limit", ink) {
            draftLimit = limit
            editingLimit = true
            drawPanel()
        }
        put(limitKey, x + cell + 8, y, cell, 100)
        val locked = state.optBoolean("chargeLock")
        val lockIcon = NativeChargeControls.Icon(context, if (locked) "lock" else "unlock", ink)
        val lock = chargeKey(narrow, fill, lockIcon, 38, if (locked) "Kilidi aç" else "Kilitle", "Şarj kilidi", ink) {
            onAction("chargeLock")
        }.apply { isSelected = locked }
        put(lock, x + 2 * (cell + 8), y, w - 2 * (cell + 8), 100)
    }

    private fun chargeKey(narrow: Boolean, fill: Int, emblem: View, emblemWidth: Int, title: String, label: String,
                          foreground: Int, activate: () -> Unit): FrameLayout = FrameLayout(context).apply {
        background = shape(fill)
        contentDescription = label
        isFocusable = true
        setOnClickListener { activate() }
        val caption = text(title, if (narrow) 21f else 24f, foreground)
        if (narrow) {
            addView(emblem, LayoutParams(emblemWidth, 38, Gravity.TOP or Gravity.CENTER_HORIZONTAL).apply { topMargin = 14 })
            addView(caption, LayoutParams(-1, 30, Gravity.TOP).apply { topMargin = 58 })
        } else {
            val row = android.widget.LinearLayout(context).apply {
                gravity = Gravity.CENTER_VERTICAL
                addView(emblem, android.widget.LinearLayout.LayoutParams(emblemWidth, 44))
                addView(caption, android.widget.LinearLayout.LayoutParams(-2, 44).apply { leftMargin = 12 })
            }
            addView(row, LayoutParams(-2, -2, Gravity.CENTER))
        }
    }
    private fun media(x: Int, y: Int, w: Int, h: Int, tall: Boolean) {
        val media = state.optJSONObject("media") ?: JSONObject()
        val playing = media.optBoolean("playing")
        if (tall) put(View(context).apply { background = shape(fill, 26f) }, x, y, w, h, outlined = true)
        val size = if (tall) 68 else 100
        val coverView = ImageView(context).apply {
            setImageDrawable(cover); scaleType = ImageView.ScaleType.CENTER_CROP
            background = shape(if (day) 0xffbbbbbb.toInt() else 0xff444444.toInt(), 14f)
            clipToOutline = true
        }
        put(coverView, x + if (tall) 18 else 0, y + if (tall) 20 else 0, size, size)
        val controlsWidth = if (tall) 0 else 212
        val trackWidth = (w - size - 40 - controlsWidth).coerceAtLeast(48)
        val textX = x + size + if (tall) 34 else 12
        put(text(station?.optString("name") ?: media.optString("title", "Çalan bir şey yok"), 28f, ink, Gravity.START or Gravity.CENTER_VERTICAL).apply {
            if (!pixel) typeface = resources.getFont(R.font.barlow_600)
        }, textX, y + 18, trackWidth, 38)
        put(text(station?.optString("detail") ?: media.optString("artist"), 24f, soft, Gravity.START or Gravity.CENTER_VERTICAL), textX, y + 58, trackWidth, 30)
        put(View(context).apply { background = shape(soft, 2f); alpha = .55f }, x + size + 24, y + 88, (trackWidth * progress.coerceIn(0f, 1f)).toInt(), 3)
        put(View(context).apply { isClickable = true; isFocusable = true; contentDescription = "Müzikçaları aç"; setOnClickListener { onAction("music") } }, x, y, w - controlsWidth, 100)
        if (tall) {
            val cell = w / 3
            val playWidth = minOf(92, cell)
            iconButton(x, y + 112, cell, 100, "previous", "Önceki parça", Color.TRANSPARENT, ink, 50f) { onAction("previous") }
            iconButton(x + (w - playWidth) / 2, y + 116, playWidth, 92, if (playing) "pause" else "play",
                if (playing) "Duraklat" else "Oynat", selected, selectedInk, 50f) { onAction("play") }
            iconButton(x + 2 * cell, y + 112, w - 2 * cell, 100, "next", "Sonraki parça", Color.TRANSPARENT, ink, 50f) { onAction("next") }
        } else {
            iconButton(x + w - 212, y, 100, 100, if (playing) "pause" else "play",
                if (playing) "Duraklat" else "Oynat", selected, selectedInk, 50f) { onAction("play") }
            iconButton(x + w - 100, y, 100, 100, "next", "Sonraki parça", fill, ink, 50f) { onAction("next") }
        }
    }
    private fun climate(x: Int, y: Int, w: Int, tall: Boolean) {
        val temp = if (state.isNull("temp") || !state.has("temp")) "–°" else "${state.optInt("temp")}°"
        val heatWidth = if (tall) w else (w - 216).coerceAtLeast(120)
        if (tall) put(View(context).apply { background = shape(fill, 50f) }, x, y, heatWidth, 100, outlined = true)
        val side = minOf(100, heatWidth / 3)
        fun temperatureButton(left: Int, title: String, action: String) {
            put(text(title, 42f).apply {
                if (!tall) background = shape(fill, 50f)
                contentDescription = if (action.endsWith("-1")) "Isıyı azalt" else "Isıyı artır"
                isClickable = true; isFocusable = true; setOnClickListener { onAction(action) }
            }, left, y, side, 100)
        }
        temperatureButton(x, "−", "temp:-1")
        put(text(temp, 46f), x + side, y, heatWidth - side * 2, 100)
        temperatureButton(x + heatWidth - side, "+", "temp:1")
        val controlsY = if (tall) y + 116 else y
        val controlsX = if (tall) x else x + heatWidth + 12
        val controlsWidth = if (tall) w else w - heatWidth - 12
        val cell = (controlsWidth - 8) / 2
        val ac = state.optBoolean("ac")
        val foreground = if (ac) selectedInk else ink
        val acButton = FrameLayout(context).apply {
            background = shape(if (ac) selected else fill)
            contentDescription = "A/C"
            isFocusable = true
            isSelected = ac
            setOnClickListener { onAction("ac") }
            val iconPosition = (cell - 86).coerceAtLeast(0) / 2
            addView(NativeHomeControls.Symbol(context, "snowflake", foreground, pixel),
                LayoutParams(36, 36).apply { leftMargin = iconPosition; topMargin = 32 })
            addView(text("A/C", 24f, foreground), LayoutParams(46, 100).apply { leftMargin = iconPosition + 46 })
        }
        put(acButton, controlsX, controlsY, cell, 100)
        button(controlsX + cell + 8, controlsY, controlsWidth - cell - 8, 100, "Oto", "oto", state.optBoolean("oto"))
    }
    private fun seats(x: Int, y: Int, w: Int) {
        val twoRows = width < 600 || width >= 980
        val controls = listOf("kd", "dir", "ks", "engine", "profile").filter { key ->
            when (key) { "engine" -> state.optBoolean("engineKey", true); "profile" -> state.optBoolean("profileKey", true); else -> true }
        }
        controls.forEachIndexed { index, key ->
            val firstRow = index < 3
            val count = if (twoRows) if (firstRow) 3 else 2 else 5
            val position = if (twoRows && !firstRow) index - 3 else index
            val gap = 8
            val cell = (w - gap * (count - 1)) / count
            val left = x + position * (cell + gap)
            val cellWidth = if (position == count - 1) x + w - left else cell
            val top = y + if (twoRows && !firstRow) 108 else 0
            val active = when (key) { "kd", "ks" -> state.optInt(key) > 0; "dir", "engine" -> state.optBoolean(key); else -> false }
            val label = when (key) { "kd" -> "Sürücü koltuğu ısıtma"; "ks" -> "Yolcu koltuğu ısıtma"; "dir" -> "Direksiyon ısıtma"; "engine" -> "Motor sesi"; else -> state.optString("profileName", "Profil") }
            val icon = when (key) { "kd" -> "seat"; "ks" -> "seatRight"; "dir" -> "helm"; "engine" -> "engine"; else -> state.optString("profileIcon", "rocket") }
            val box = FrameLayout(context).apply {
                background = shape(if (active) { if (key == "engine") selected else if (day) 0xfff4cdc6.toInt() else 0xff4c2b2b.toInt() } else fill)
                contentDescription = label; isSelected = active
                isFocusable = true
                setOnClickListener { onAction(key) }
            }
            val color = if (active) { if (key == "engine") selectedInk else if (day) 0xff8a2519.toInt() else 0xffffc1b6.toInt() } else ink
            val heatKey = firstRow
            val iconSize = when (key) { "profile" -> 48; "engine" -> 36; else -> 38 }
            if (icon.isNotEmpty()) box.addView(NativeHomeControls.Symbol(context, icon, color, pixel, active),
                LayoutParams(iconSize, iconSize, if (heatKey) Gravity.TOP or Gravity.CENTER_HORIZONTAL else Gravity.CENTER)
                    .apply { if (heatKey) topMargin = 24 })
            else box.addView(text(label, 23f, color), LayoutParams(cellWidth - 8, 100, Gravity.CENTER))
            if (key == "kd" || key == "ks" || key == "dir") {
                val countDots = if (key == "dir") 1 else 3
                val lit = if (key == "dir") if (active) 1 else 0 else state.optInt(key).coerceIn(0, 3)
                var dotX = (cellWidth - countDots * 7 - lit * 7 - (countDots - 1) * 5) / 2
                repeat(countDots) { dot ->
                    val dotWidth = if (dot < lit) 14 else 7
                    box.addView(View(context).apply { background = shape(color, 4f); alpha = if (dot < lit) 1f else .28f },
                        LayoutParams(dotWidth, 7).apply { leftMargin = dotX; topMargin = 69 })
                    dotX += dotWidth + 5
                }
            }
            put(box, left, top, cellWidth, 100)
        }
    }

    private companion object {
        const val GROUND_COLUMNS = 40
        const val GROUND_ROWS = 30
        val panelKeys = listOf("car", "soc", "socKnown", "range", "speed", "limit", "paused", "chargeLock", "isit",
            "outsideC", "heatAt", "temp", "ac", "oto", "kd", "ks", "dir", "engine", "engineKey", "profileKey",
            "profileName", "profileIcon")

        /** Match player-video.js: extend edge colours laterally, with more horizontal blur
         * the farther the ground is above or below the camera frame. */
        fun extendGround(source: Bitmap): Bitmap {
            val columns = GROUND_COLUMNS
            val rows = GROUND_ROWS
            val sample = Bitmap.createScaledBitmap(source, columns, rows, true)
            val sourcePixels = IntArray(columns * rows)
            sample.getPixels(sourcePixels, 0, columns, 0, 0, columns, rows)
            if (sample !== source) sample.recycle()
            val width = columns * 9
            val height = rows * 7
            val expanded = IntArray(width * height)
            for (y in 0 until height) {
                val v = (y + .5f) / rows - 3
                val distance = maxOf(0f, -v, v - 1)
                val fromY = (v.coerceIn(0f, 1f) * (rows - 1)).roundToInt() * columns
                val taps = if (distance > 0f) 5 else 0
                val count = 2 * taps + 1
                for (x in 0 until width) {
                    val u = (x + .5f) / columns - 4
                    var red = 0
                    var green = 0
                    var blue = 0
                    for (i in -taps..taps) {
                        val offset = (u + i * (.004f + distance * .09f)).coerceIn(0f, 1f)
                        val color = sourcePixels[fromY + (offset * (columns - 1)).roundToInt()]
                        red += Color.red(color)
                        green += Color.green(color)
                        blue += Color.blue(color)
                    }
                    expanded[y * width + x] = Color.rgb(red / count, green / count, blue / count)
                }
            }
            return Bitmap.createBitmap(expanded, width, height, Bitmap.Config.ARGB_8888)
        }
    }
}
