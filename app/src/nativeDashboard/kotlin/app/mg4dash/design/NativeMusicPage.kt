package app.mg4dash.design

import android.content.Context
import android.app.Dialog
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.TextView
import org.json.JSONObject

/** Full music page, laid out in the dashboard's 1920 × 720 design coordinates. */
internal class NativeMusicPage(context: Context, private val onAction: (String, Any) -> Unit) : FrameLayout(context) {
    private var day = false
    private var media = JSONObject()
    private var cover: Drawable? = null
    private var progress = 0f
    private var filter = "fav"
    private var signature = ""
    private var seek: SeekBar? = null
    private var time: TextView? = null
    private var titleView: TextView? = null
    private var artistView: TextView? = null
    private var playView: TextView? = null
    private var listView: ScrollView? = null
    private var dragging = false
    private var seekHoldUntil = 0L
    private var seekTarget = 0f
    private val prefs = context.getSharedPreferences("native_music_favourites", Context.MODE_PRIVATE)
    private val ink get() = if (day) Color.rgb(28, 29, 31) else Color.rgb(239, 239, 240)
    private val soft get() = if (day) Color.rgb(96, 97, 101) else Color.rgb(174, 174, 178)
    private val surface get() = if (day) Color.rgb(224, 224, 226) else Color.rgb(48, 48, 51)
    private val ground get() = if (day) Color.rgb(245, 245, 246) else Color.rgb(22, 22, 24)

    fun render(day: Boolean, media: JSONObject, cover: Drawable?, progress: Float) {
        this.day = day; this.media = media; this.cover = cover
        this.progress = if (progress.isFinite()) progress.coerceIn(0f, 1f) else 0f
        // Track text and playback change often; update those views without replacing the list.
        val stable = JSONObject(media.toString()).apply { remove("title"); remove("artist"); remove("playing"); remove("base"); remove("at") }
        val next = "$day|$stable|${System.identityHashCode(cover)}|$filter"
        if (signature != next && !dragging) { signature = next; rebuild() }
        titleView?.text = media.optString("title", "Çalan bir şey yok")
        artistView?.text = media.optString("artist")
        playView?.text = if (media.optBoolean("playing")) "Ⅱ" else "▶"
        playView?.contentDescription = if (media.optBoolean("playing")) "Duraklat" else "Oynat"
        val holding = android.os.SystemClock.uptimeMillis() < seekHoldUntil && kotlin.math.abs(this.progress - seekTarget) > 0.015f
        if (!dragging) {
            if (holding) seek?.progress = (seekTarget * 1000).toInt()
            else { seekHoldUntil = 0; seek?.progress = (this.progress * 1000).toInt() }
        }
        val shownProgress = if (dragging || holding) (seek?.progress ?: 0) / 1000f else this.progress
        val seconds = media.optLong("seconds")
        time?.text = "${clock((seconds * shownProgress).toLong())}                                    ${clock(seconds)}"
    }

    private fun clock(seconds: Long) = "%d:%02d".format(seconds / 60, seconds % 60)
    private fun shape(color: Int, radius: Float = 26f) = GradientDrawable().apply { setColor(color); cornerRadius = radius }
    private fun label(value: String, size: Float, color: Int = ink, bold: Boolean = false): TextView = TextView(context).apply {
        text = value; textSize = size / resources.displayMetrics.scaledDensity; setTextColor(color)
        typeface = if (bold) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
        gravity = Gravity.CENTER_VERTICAL; maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END
    }
    private fun place(view: View, x: Int, y: Int, w: Int, h: Int) { addView(view, LayoutParams(w, h).apply { leftMargin = x; topMargin = y }) }
    private fun button(value: String, description: String, x: Int, y: Int, w: Int, h: Int, selected: Boolean = false, radius: Float = h / 2f, transparent: Boolean = false, action: () -> Unit): TextView {
        val v = label(value, 28f, if (selected) ground else ink).apply {
            gravity = Gravity.CENTER; background = shape(if (selected) ink else if (transparent) Color.TRANSPARENT else surface, radius)
            contentDescription = description; isClickable = true; setOnClickListener { action() }
        }
        place(v, x, y, w, h)
        return v
    }
    private fun source() = media.optString("src", "bt")
    private fun localFavourites(): Set<String> = prefs.getStringSet("tracks", emptySet())?.toSet() ?: emptySet()
    private fun toggleLocal(id: String) {
        if (id.isEmpty()) return
        val fav = localFavourites().toMutableSet(); if (!fav.add(id)) fav.remove(id)
        prefs.edit().putStringSet("tracks", fav).apply(); signature = ""; rebuild()
    }
    private fun colour(index: Int, fallback: Int): Int = try { Color.parseColor(media.optJSONArray("colors")?.optString(index)) } catch (_: Exception) { fallback }
    private fun rebuild() {
        val oldScroll = listView?.scrollY ?: 0
        removeAllViews(); seek = null; time = null; titleView = null; artistView = null; playView = null; listView = null
        setBackgroundColor(ground)
        val src = source(); val radio = src == "radio"; val local = src == "local"
        val names = listOf("bt" to "Bluetooth", "aa" to "Android Auto", "usb" to "USB", "local" to "Yerel", "radio" to "Radyo")
        val from = media.optString("from").takeUnless { it.isBlank() || it == "null" } ?: when (src) {
            "radio" -> "Canlı yayın"; "local" -> "Araç hafızasından çalıyor"; "usb" -> "USB bellekten çalıyor"; "aa" -> "Android Auto uygulamasından çalıyor"; else -> "Telefondan çalıyor"
        }
        place(label(from, 25f, soft), 184, 20, 1040, 64)
        button("⌄", "Müzikçaları kapat", 1772, 16, 76, 76) { onAction("home", true) }
        val art = ImageView(context).apply {
            background = GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(colour(0, surface), colour(1, ground))).apply { cornerRadius = 40f }
            clipToOutline = true; scaleType = ImageView.ScaleType.CENTER_CROP; setImageDrawable(cover)
            contentDescription = "Albüm kapağı"
        }
        place(art, 184, 136, 420, 420)
        titleView = label(media.optString("title", "Çalan bir şey yok"), 60f, ink, true).also { place(it, 672, 150, 560, 74) }
        artistView = label(media.optString("artist"), 30f, soft).also { place(it, 672, 220, 560, 48) }
        if (!radio) {
            val bar = NativeDashboardSlider(context, (ink and 0x00ffffff) or 0x2e000000, ink, thin = true).apply {
                max = 1000; contentDescription = "Parçadaki yer"
                isEnabled = media.optLong("seconds") > 0
                setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                    override fun onProgressChanged(bar: SeekBar?, value: Int, fromUser: Boolean) = Unit
                    override fun onStartTrackingTouch(bar: SeekBar?) { dragging = true }
                    override fun onStopTrackingTouch(bar: SeekBar?) {
                        dragging = false
                        if (bar != null && !(bar as NativeDashboardSlider).cancelled) {
                            seekTarget = bar.progress / 1000f
                            seekHoldUntil = android.os.SystemClock.uptimeMillis() + 2000
                            onAction("seek", seekTarget.toDouble())
                        }
                    }
                })
            }
            seek = bar; place(bar, 672, 318, 560, 52)
            time = label("", 23f, soft).also { place(it, 680, 370, 550, 32) }
        }
        val controlsY = if (radio) 360 else 430
        button("|◁", "Önceki", 633, controlsY + 9, 100, 100) { skip(-1) }
        val playing = media.optBoolean("playing")
        playView = button(if (playing) "Ⅱ" else "▶", if (playing) "Duraklat" else "Oynat", 763, controlsY, 118, 118, true) { onAction("play", !media.optBoolean("playing")) }
        button("▷|", "Sonraki", 911, controlsY + 9, 100, 100) { skip(1) }
        if (radio || local) {
            val current = if (radio) currentStation() else null
            val id = if (radio) current?.optString("id").orEmpty() else media.optJSONArray("tracks")?.optJSONArray(media.optInt("track", -1))?.optString(3).orEmpty()
            val fav = if (radio) current?.optBoolean("fav") == true else localFavourites().contains(id)
            button(if (fav) "★" else "☆", "Favori", 1041, controlsY + 9, 100, 100) { if (id.isNotEmpty()) { if (radio) onAction("favourite", id) else toggleLocal(id) } }
        }
        if (radio) button("▦", "Frekans gir", 1171, controlsY + 9, 100, 100) { frequencyDialog() }
        place(View(context).apply { background = shape(surface, 26f) }, 184, 584, 1048, 108)
        val icons = listOf("ᛒ", "➤", "♧", "▱", "◉")
        names.forEachIndexed { i, (key, name) -> button("${icons[i]}  $name", name, 188 + i * 209, 588, 202, 100, key == src, 22f, true) { if (src != key) { filter = "fav"; onAction("source", key) } } }
        if (radio || local) {
            place(View(context).apply { background = shape(surface, 26f) }, 1292, 128, 568, 108)
            button("Favoriler", "Favoriler", 1296, 132, 276, 100, filter == "fav", 22f, true) { filter = "fav"; signature = ""; rebuild() }
            button("Tümü", "Tümü", 1576, 132, 280, 100, filter == "all", 22f, true) { filter = "all"; signature = ""; rebuild() }
            val rows = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
            val data = media.optJSONArray(if (radio) "stations" else "tracks")
            var count = 0
            for (i in 0 until (data?.length() ?: 0)) {
                val station = if (radio) data?.optJSONObject(i) else null
                val track = if (local) data?.optJSONArray(i) else null
                val id = if (radio) station?.optString("id").orEmpty() else track?.optString(3).orEmpty()
                val fav = if (radio) station?.optBoolean("fav") == true else localFavourites().contains(id)
                if (filter == "fav" && !fav) continue
                count++
                val title = if (radio) station?.optString("name").orEmpty() else track?.optString(0).orEmpty()
                val detail = if (radio) station?.optString("detail").orEmpty() else track?.optString(1).orEmpty()
                val row = LinearLayout(context).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
                val active = if (radio) station?.optBoolean("on") == true else i == media.optInt("track", -1)
                val pick = label("$title\n$detail", 25f).apply {
                    maxLines = 2; background = shape(if (active) surface else ground); setPadding(18, 0, 10, 0)
                    contentDescription = "$title, $detail"; setOnClickListener { if (radio) { if (id.isNotEmpty()) onAction("tune", id) } else onAction("localTrack", i) }
                }
                val chip = View(context).apply {
                    val colors = station?.optJSONArray("colors") ?: media.optJSONArray("colors")
                    fun chipColor(i: Int, fallback: Int) = try { Color.parseColor(colors?.optString(i)) } catch (_: Exception) { fallback }
                    background = GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(chipColor(0, surface), chipColor(1, ground))).apply { cornerRadius = 16f }
                    setOnClickListener { pick.performClick() }
                }
                row.addView(chip, LinearLayout.LayoutParams(72, 72))
                row.addView(pick, LinearLayout.LayoutParams(370, 104))
                val star = label(if (fav) "★" else "☆", 36f, if (fav) Color.rgb(232, 163, 23) else ink).apply {
                    gravity = Gravity.CENTER; contentDescription = "$title, favori"; setOnClickListener { if (id.isNotEmpty()) { if (radio) onAction("favourite", id) else toggleLocal(id) } }
                }
                row.addView(star, LinearLayout.LayoutParams(100, 100)); rows.addView(row)
            }
            if (count == 0) rows.addView(label(if (filter == "fav") "Favori yok. Tümü listesinden seç." else "Liste boş", 24f, soft))
            val scroll = ScrollView(context).apply { isFillViewport = true; addView(rows) }
            listView = scroll
            place(scroll, 1314, 248, 546, 448)
            if (oldScroll > 0) scroll.post { scroll.scrollTo(0, oldScroll) }
        }
    }
    /** The visible favourites list determines skip order, as on the Gecko page. */
    private fun skip(step: Int) {
        val src = source()
        if (filter == "fav" && (src == "radio" || src == "local")) {
            val radio = src == "radio"
            val data = media.optJSONArray(if (radio) "stations" else "tracks")
            val favourites = localFavourites()
            val indices = (0 until (data?.length() ?: 0)).filter { i ->
                if (radio) data?.optJSONObject(i)?.optBoolean("fav") == true
                else favourites.contains(data?.optJSONArray(i)?.optString(3).orEmpty())
            }
            if (indices.isNotEmpty()) {
                val current = if (radio) (0 until (data?.length() ?: 0)).firstOrNull { data?.optJSONObject(it)?.optBoolean("on") == true } ?: -1
                              else media.optInt("track", -1)
                val target = if (step > 0) indices.firstOrNull { it > current } ?: indices.first()
                             else indices.lastOrNull { it < current } ?: indices.last()
                if (radio) {
                    val id = data?.optJSONObject(target)?.optString("id").orEmpty()
                    if (id.isNotEmpty()) onAction("tune", id)
                } else onAction("localTrack", target)
                return
            }
        }
        onAction("skip", step)
    }

    private fun frequencyDialog() {
        val dialog = Dialog(context)
        var band = if (currentStation()?.optString("id")?.substringBefore(':') == "0") "am" else "fm"
        var digits = ""
        val column = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL; setPadding(20, 20, 20, 20)
            background = shape(ground, 28f)
        }
        val header = LinearLayout(context)
        val output = label("", 32f).apply { gravity = Gravity.CENTER }
        fun makeButton(title: String, action: () -> Unit): TextView = label(title, 27f).apply {
            gravity = Gravity.CENTER; background = shape(surface, 18f); contentDescription = title
            setOnClickListener { action() }
        }
        lateinit var fm: TextView
        lateinit var am: TextView
        fun refresh(message: String? = null) {
            output.text = message ?: "${digits.ifEmpty { "–" }} ${if (band == "fm") "MHz" else "kHz"}"
            fm.setTextColor(if (band == "fm") Color.rgb(232, 163, 23) else ink)
            am.setTextColor(if (band == "am") Color.rgb(232, 163, 23) else ink)
        }
        fm = makeButton("FM") { band = "fm"; digits = ""; refresh() }
        am = makeButton("AM") { band = "am"; digits = ""; refresh() }
        header.addView(fm, LinearLayout.LayoutParams(0, 64, 1f))
        header.addView(am, LinearLayout.LayoutParams(0, 64, 1f))
        header.addView(makeButton("✕") { dialog.dismiss() }, LinearLayout.LayoutParams(0, 64, 1f))
        column.addView(header); column.addView(output, LinearLayout.LayoutParams(-1, 70))
        listOf(listOf("1", "2", "3"), listOf("4", "5", "6"), listOf("7", "8", "9"), listOf(",", "0", "sil")).forEach { line ->
            val row = LinearLayout(context)
            line.forEach { digit ->
                row.addView(makeButton(if (digit == "sil") "⌫" else digit) {
                    if (digit == "sil") digits = digits.dropLast(1)
                    else if (digits.length < 6 && (digit != "," || band == "fm" && !digits.contains(','))) digits += digit
                    refresh()
                }, LinearLayout.LayoutParams(0, 64, 1f))
            }
            column.addView(row)
        }
        column.addView(makeButton("Dinle") {
            val value = digits.replace(',', '.').toDoubleOrNull()
            val valid = value != null && if (band == "fm") value in 87.5..108.0 && value * 10 % 1 == 0.0
                                              else value in 522.0..1620.0 && value % 9 == 0.0
            if (valid) {
                dialog.dismiss(); onAction("frequency", JSONObject().put("band", band).put("value", value))
            } else refresh(if (band == "fm") "87,5–108 MHz · 0,1 MHz adım" else "522–1620 kHz · 9 kHz adım")
        }, LinearLayout.LayoutParams(-1, 70))
        refresh()
        dialog.setContentView(column)
        dialog.window?.setBackgroundDrawableResource(android.R.color.transparent)
        dialog.window?.setLayout(430, android.view.WindowManager.LayoutParams.WRAP_CONTENT)
        dialog.show()
        dialog.window?.setLayout(430, android.view.WindowManager.LayoutParams.WRAP_CONTENT)
    }

    private fun currentStation(): JSONObject? {
        val stations = media.optJSONArray("stations") ?: return null
        for (i in 0 until stations.length()) { val station = stations.optJSONObject(i); if (station?.optBoolean("on") == true) return station }
        return null
    }
}
