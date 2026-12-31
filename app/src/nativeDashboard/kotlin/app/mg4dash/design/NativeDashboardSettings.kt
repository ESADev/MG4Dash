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
        fun place(view: android.view.View, x: Int, y: Int, w: Int, h: Int) {
            addView(view, LayoutParams(w, h).apply { leftMargin = x; topMargin = y })
        }
        fun text(value: String, size: Float, color: Int = ink) = TextView(context).apply {
            this.text = value; setTextColor(color); setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, size)
            gravity = Gravity.CENTER; includeFontPadding = false
        }
        fun button(x: Int, y: Int, w: Int, label: String, active: Boolean, action: () -> Unit) {
            place(text(label, 24f, if (active) selectedInk else ink).apply {
                background = GradientDrawable().apply { setColor(if (active) selected else fill); cornerRadius = 22f }
                isClickable = true; isFocusable = true; isSelected = active
                contentDescription = label; setOnClickListener { action() }
            }, x, y, w, 84)
        }
        place(text("Sürüş ekranı ayarları", 36f).apply { gravity = Gravity.CENTER_VERTICAL }, 1100, 48, 772, 55)
        button(1100, 140, 376, "Sürüş animasyonu", settings.scene) { onChange(settings.copy(scene = !settings.scene)) }
        button(1496, 140, 376, "Tuş sesi", settings.sound) { onChange(settings.copy(sound = !settings.sound)) }
        button(1100, 256, 376, "Profil düğmesi", settings.profileKey) { onChange(settings.copy(profileKey = !settings.profileKey)) }
        button(1496, 256, 376, "Motor sesi düğmesi", settings.engineKey) { onChange(settings.copy(engineKey = !settings.engineKey)) }
        listOf("Açık", "Koyu", "Otomatik").forEachIndexed { index, theme ->
            button(1100 + index * 184, 372, 174, theme, settings.theme == theme) { onChange(settings.copy(theme = theme)) }
        }
        button(1662, 372, 100, "Normal", !settings.pixel) { onChange(settings.copy(pixel = false)) }
        button(1772, 372, 100, "Piksel", settings.pixel) { onChange(settings.copy(pixel = true)) }
        fun slider(x: Int, title: String, value: Int, min: Int, max: Int, step: Int, changed: (Int) -> Unit) {
            val label = text("$title  $value", 19f)
            place(label, x, 478, 244, 38)
            place(SeekBar(context).apply {
                this.max = (max - min) / step
                progress = (value - min) / step
                contentDescription = title
                setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                    override fun onProgressChanged(bar: SeekBar?, progress: Int, fromUser: Boolean) {
                        if (fromUser) { val v = min + progress * step; label.text = "$title  $v" }
                    }
                    override fun onStartTrackingTouch(bar: SeekBar?) = Unit
                    override fun onStopTrackingTouch(bar: SeekBar?) { if (bar != null) changed(min + bar.progress * step) }
                })
            }, x, 520, 244, 54)
        }
        slider(1100, "Hızlı", settings.fastAt, 20, 150, 5) { onChange(settings.copy(fastAt = it)) }
        slider(1364, "Batarya ısıtma eşiği", settings.heatAt, 5, 100, 1) { onChange(settings.copy(heatAt = it)) }
        slider(1628, "Dış sıcaklık eşiği", settings.outsideAt, -20, 20, 1) { onChange(settings.copy(outsideAt = it)) }
        listOf("profiles" to "Profiller", "apps" to "Uygulamalar", "system" to "MG4Dash").forEachIndexed { i, (key, label) ->
            button(1100 + i * 264, 584, 244, label, false) { onShortcut(key) }
        }
    }
}
