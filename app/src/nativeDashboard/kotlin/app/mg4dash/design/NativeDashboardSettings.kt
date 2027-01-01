package app.mg4dash.design

import android.content.Context
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.widget.FrameLayout
import android.widget.SeekBar
import android.widget.TextView
import org.json.JSONArray

/** Native preferences deliberately do not share a namespace with Gecko storage. */
internal data class NativeDashboardSettings(
    val theme: String = "Otomatik",
    val pixel: Boolean = false,
    val scene: Boolean = true,
    val sound: Boolean = true,
    val profileKey: Boolean = true,
    val engineKey: Boolean = true,
    val fastAt: Int = 100,
    val heatAt: Int = 35,
    val outsideAt: Int = 5,
)

internal class NativeDashboardPreferences(context: Context) {
    private val prefs = context.getSharedPreferences("mg4dash_native_dashboard_settings", Context.MODE_PRIVATE)

    init {
        if (!prefs.getBoolean("gecko_imported", false)) {
            val old = GeckoDashboardPreferencesImport.read(context)
            val editor = prefs.edit()
            old["theme"]?.takeIf { it in listOf("Otomatik", "Açık", "Koyu") && !prefs.contains("theme") }
                ?.let { editor.putString("theme", it) }
            old["skin"]?.takeIf { it in listOf("Normal", "Piksel") && !prefs.contains("pixel") }
                ?.let { editor.putBoolean("pixel", it == "Piksel") }
            for (key in listOf("sound", "profileKey", "engineKey")) {
                old[key]?.takeIf { (it == "on" || it == "off") && !prefs.contains(key) }
                    ?.let { editor.putBoolean(key, it == "on") }
            }
            for ((key, range) in mapOf("fastAt" to 20..150, "heatAt" to 5..100, "outsideAt" to -20..20)) {
                old[key]?.toIntOrNull()?.takeIf { it in range && !prefs.contains(key) }?.let { editor.putInt(key, it) }
            }
            old["profiles"]?.takeIf { !prefs.contains("profiles") && runCatching { JSONArray(it).length() == 2 }.getOrDefault(false) }
                ?.let { editor.putString("profiles", it) }
            val music = context.getSharedPreferences("native_music_favourites", Context.MODE_PRIVATE)
            if (!music.contains("tracks")) {
                old["trackFavourites"]?.let { raw -> runCatching {
                    val array = JSONArray(raw)
                    val favourites = (0 until array.length()).mapNotNull { array.opt(it) as? String }.toSet()
                    music.edit().putStringSet("tracks", favourites).apply()
                } }
            }
            editor.putBoolean("gecko_imported", true).apply()
        }
    }

    fun profiles(): JSONArray? = prefs.getString("profiles", null)?.let { runCatching { JSONArray(it) }.getOrNull() }
    fun saveProfiles(choices: JSONArray) { prefs.edit().putString("profiles", choices.toString()).apply() }
    fun read(): NativeDashboardSettings = NativeDashboardSettings(
        theme = prefs.getString("theme", "Otomatik").takeIf { it in listOf("Otomatik", "Açık", "Koyu") } ?: "Otomatik",
        pixel = prefs.getBoolean("pixel", false),
        scene = prefs.getBoolean("scene", true), sound = prefs.getBoolean("sound", true),
        profileKey = prefs.getBoolean("profileKey", true), engineKey = prefs.getBoolean("engineKey", true),
        fastAt = prefs.getInt("fastAt", 100).coerceIn(20, 150),
        heatAt = prefs.getInt("heatAt", 35).coerceIn(5, 100),
        outsideAt = prefs.getInt("outsideAt", 5).coerceIn(-20, 20),
    )
    fun update(value: NativeDashboardSettings) {
        prefs.edit().putString("theme", value.theme).putBoolean("pixel", value.pixel).putBoolean("scene", value.scene)
            .putBoolean("sound", value.sound).putBoolean("profileKey", value.profileKey)
            .putBoolean("engineKey", value.engineKey).putInt("fastAt", value.fastAt.coerceIn(20, 150))
            .putInt("heatAt", value.heatAt.coerceIn(5, 100)).putInt("outsideAt", value.outsideAt.coerceIn(-20, 20)).apply()
    }
}

/** Settings controls occupy the same 1920 × 720 design stage as the home screen. */
internal class NativeSettingsPanel(
    context: Context,
    private val onChange: (NativeDashboardSettings) -> Unit,
    private val onShortcut: (String) -> Unit,
) : FrameLayout(context) {
    private var signature = ""
    fun render(day: Boolean, settings: NativeDashboardSettings) {
        val next = "$day:$settings"
        if (signature == next) return
        signature = next
        removeAllViews()
        val ink = Color.parseColor(if (day) "#121212" else "#f3f3f3")
        val fill = Color.parseColor(if (day) "#ffffff" else "#222222")
        val selected = Color.parseColor(if (day) "#171717" else "#f1f1f1")
        val selectedInk = Color.parseColor(if (day) "#ffffff" else "#171717")
        val fill2 = Color.parseColor(if (day) "#e4e4e4" else "#313131")
        val radius = if (settings.pixel) 0f else 22f
        val font = if (settings.pixel) NativePixelLook.font(context) else context.resources.getFont(app.mg4dash.R.font.barlow_500)
        fun place(view: android.view.View, x: Int, y: Int, w: Int, h: Int) {
            addView(view, LayoutParams(w, h).apply { leftMargin = x; topMargin = y })
        }
        fun shape(color: Int, corner: Float = radius) = GradientDrawable().apply { setColor(color); cornerRadius = corner }
        fun text(value: String, size: Float, color: Int = ink) = TextView(context).apply {
            this.text = value; setTextColor(color); setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, size)
            typeface = font; gravity = Gravity.CENTER; includeFontPadding = false
        }
        fun icon(name: String, color: Int): android.view.View = object : android.view.View(context) {
            val pen = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply {
                this.color = color; style = android.graphics.Paint.Style.STROKE; strokeWidth = 2f
                strokeCap = android.graphics.Paint.Cap.ROUND; strokeJoin = android.graphics.Paint.Join.ROUND
            }
            override fun onDraw(canvas: android.graphics.Canvas) {
                super.onDraw(canvas)
                val path = when (name) {
                    "vehicle" -> "M5 17H3v-5l2-5h11l3 5 2 1v4h-2M9 17h6M5 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M15 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"
                    "sound" -> "M3 9h4l5-4v14l-5-4H3zM16 9c2 2 2 4 0 6M19 6c4 4 4 8 0 12"
                    "user" -> "M12 12a4 4 0 1 0 0-8a4 4 0 1 0 0 8M4 21v-2a8 8 0 0 1 16 0v2"
                    "engine" -> "M10 3h6M13 3v4M2 10v6M2 13h4M6 8h3l2-2h5l2 2h3v7h-2l-2 4h-5l-2-2H6z"
                    "gauge" -> "M4 18a9 9 0 1 1 16 0M12 13l4-4"
                    "thermometer" -> "M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0zM12 10v7"
                    "cold" -> "M14 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0zM16 10v7M2 10h8M6 6v8M3 7l6 6M9 7l-6 6"
                    "grid" -> "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"
                    else -> "M12 3l2 1 2-1 2 2-1 2 2 2h2v4h-2l-2 2 1 2-2 2-2-1-2 1-2-1-2 1-2-2 1-2-2-2H3V9h2l2-2-1-2 2-2 2 1zM12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6"
                }
                canvas.save(); canvas.scale(width / 24f, height / 24f)
                androidx.core.graphics.PathParser.createPathFromPathData(path)?.let { canvas.drawPath(it, pen) }
                canvas.restore()
            }
        }
        fun button(x: Int, y: Int, w: Int, label: String, symbol: String, active: Boolean, action: () -> Unit) {
            val color = if (active) selectedInk else ink
            val view = FrameLayout(context).apply {
                background = shape(if (active) selected else fill)
                isClickable = true; isFocusable = true; isSelected = active
                contentDescription = label; setOnClickListener { action() }
            }
            val row = android.widget.LinearLayout(context).apply {
                gravity = Gravity.CENTER; orientation = android.widget.LinearLayout.HORIZONTAL
                addView(icon(symbol, color), android.widget.LinearLayout.LayoutParams(32, 32))
                addView(text(label, 24f, color), android.widget.LinearLayout.LayoutParams(-2, -1).apply { leftMargin = 16 })
            }
            view.addView(row, LayoutParams(-1, -1)); place(view, x, y, w, 100)
        }
        place(text("Sürüş ekranı ayarları", 36f).apply { gravity = Gravity.CENTER_VERTICAL; typeface = if (settings.pixel) font else context.resources.getFont(app.mg4dash.R.font.barlow_600) }, 1100, 48, 772, 55)
        button(1100, 140, 378, "Sürüş animasyonu", "vehicle", settings.scene) { onChange(settings.copy(scene = !settings.scene)) }
        button(1494, 140, 378, "Tuş sesi", "sound", settings.sound) { onChange(settings.copy(sound = !settings.sound)) }
        button(1100, 256, 378, "Profil düğmesi", "user", settings.profileKey) { onChange(settings.copy(profileKey = !settings.profileKey)) }
        button(1494, 256, 378, "Motor sesi düğmesi", "engine", settings.engineKey) { onChange(settings.copy(engineKey = !settings.engineKey)) }
        fun segments(x: Int, labels: List<String>, active: Int, change: (Int) -> Unit) {
            place(android.view.View(context).apply { background = shape(fill, if (settings.pixel) 0f else 26f) }, x, 372, 378, 100)
            labels.forEachIndexed { index, label ->
                val left = x + index * 378 / labels.size
                val right = x + (index + 1) * 378 / labels.size
                place(text(label, 22f, if (active == index) selectedInk else ink).apply {
                    if (active == index) background = shape(selected)
                    isClickable = true; isFocusable = true; isSelected = active == index
                    contentDescription = label; setOnClickListener { change(index) }
                }, left + 4, 376, right - left - 8, 92)
            }
        }
        val themes = listOf("Açık", "Koyu", "Otomatik")
        segments(1100, themes, themes.indexOf(settings.theme)) { onChange(settings.copy(theme = themes[it])) }
        segments(1494, listOf("Normal", "Piksel"), if (settings.pixel) 1 else 0) { onChange(settings.copy(pixel = it == 1)) }
        fun slider(x: Int, title: String, symbol: String, value: Int, min: Int, max: Int, step: Int, format: (Int) -> String, changed: (Int) -> Unit) {
            val valueLabel = text(format(value), 21f).apply { gravity = Gravity.END or Gravity.CENTER_VERTICAL }
            val bar = NativeDashboardSlider(context, fill, fill2, pixel = settings.pixel).apply {
                this.max = (max - min) / step; progress = (value - min) / step; contentDescription = title
                setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                    override fun onProgressChanged(bar: SeekBar?, progress: Int, fromUser: Boolean) { if (fromUser) valueLabel.text = format(min + progress * step) }
                    override fun onStartTrackingTouch(bar: SeekBar?) = Unit
                    override fun onStopTrackingTouch(bar: SeekBar?) { if (bar != null && !(bar as NativeDashboardSlider).cancelled) changed(min + bar.progress * step) else valueLabel.text = format(value) }
                })
            }
            place(bar, x, 478, 247, 100)
            place(icon(symbol, ink), x + 24, 512, 32, 32)
            place(text(title, if (title == "Hızlı") 24f else 21f).apply { gravity = Gravity.START or Gravity.CENTER_VERTICAL }, x + 76, 478, if (title == "Hızlı") 65 else 90, 100)
            place(valueLabel, x + (if (title == "Hızlı") 137 else 164), 478, if (title == "Hızlı") 104 else 67, 100)
        }
        slider(1100, "Hızlı", "gauge", settings.fastAt, 20, 150, 5, { "$it km/sa" }) { onChange(settings.copy(fastAt = it)) }
        slider(1363, "Batarya\nısıtma\neşiği", "thermometer", settings.heatAt, 5, 100, 1, { "%$it" }) { onChange(settings.copy(heatAt = it)) }
        slider(1625, "Dış\nsıcaklık\neşiği", "cold", settings.outsideAt, -20, 20, 1, { "$it°C" }) { onChange(settings.copy(outsideAt = it)) }
        button(1100, 584, 247, "Profiller", "user", false) { onShortcut("profiles") }
        button(1363, 584, 246, "Uygulamalar", "grid", false) { onShortcut("apps") }
        button(1625, 584, 247, "MG4Dash", "settings", false) { onShortcut("system") }
    }
}
