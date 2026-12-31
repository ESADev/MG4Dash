package app.mg4dash.design

import android.content.Context
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject

/** Editor for the two profile-button assignments, in the 1920 × 720 stage. */
internal class NativeDashboardProfilesPanel(
    context: Context,
    private val onSave: (JSONArray) -> Unit,
    private val onClose: () -> Unit,
) : FrameLayout(context) {
    private var tab = 0
    private var dayMode = false
    private var sourceProfiles: JSONObject? = null
    private var picked = JSONArray().put(JSONObject()).put(JSONObject())

    fun render(day: Boolean, profiles: JSONObject?, choices: JSONArray?) {
        dayMode = day
        sourceProfiles = profiles
        picked = JSONArray()
        for (i in 0..1) {
            val item = choices?.optJSONObject(i)
            picked.put(if (item == null) JSONObject() else JSONObject(item.toString()))
        }
        drawPanel()
    }

    private fun drawPanel() {
        removeAllViews()
        val ink = Color.parseColor(if (dayMode) "#121212" else "#f3f3f3")
        val fill = Color.parseColor(if (dayMode) "#ffffff" else "#222222")
        val selected = Color.parseColor(if (dayMode) "#171717" else "#f1f1f1")
        val selectedInk = Color.parseColor(if (dayMode) "#ffffff" else "#171717")
        fun shape(color: Int, radius: Float) = GradientDrawable().apply { setColor(color); cornerRadius = radius }
        fun place(view: android.view.View, x: Int, y: Int, w: Int, h: Int) {
            addView(view, LayoutParams(w, h).apply { leftMargin = x; topMargin = y })
        }
        fun label(value: String, size: Float, color: Int = ink) = TextView(context).apply {
            text = value; setTextColor(color); setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, size)
            gravity = Gravity.CENTER; includeFontPadding = false
        }
        fun button(value: String, active: Boolean, action: () -> Unit) = label(value, 23f, if (active) selectedInk else ink).apply {
            background = shape(if (active) selected else fill, 18f)
            isClickable = true; isFocusable = true; isSelected = active
            contentDescription = value
            setOnClickListener { action() }
        }
        val backdrop = android.view.View(context).apply { background = shape(Color.parseColor(if (dayMode) "#e5e8ee" else "#181a22"), 28f) }
        place(backdrop, 1100, 36, 772, 630)
        place(label("Profil düğmesi", 32f).apply { gravity = Gravity.CENTER_VERTICAL }, 1130, 52, 600, 55)
        place(button("Kapat", false, onClose).apply { contentDescription = "Profil ayarlarını kapat" }, 1750, 52, 92, 55)
        place(button("İlk basış", tab == 0) { tab = 0; drawPanel() }, 1130, 122, 345, 65)
        place(button("İkinci basış", tab == 1) { tab = 1; drawPanel() }, 1487, 122, 355, 65)
        val names = sourceProfiles?.optJSONArray("names") ?: JSONArray()
        val second = picked.optJSONObject(1)?.optString("name", "")?.takeIf { it.isNotEmpty() }
            ?: sourceProfiles?.optString("first", "")?.takeIf { it.isNotEmpty() }
            ?: names.optString(0, "")
        val defaultFirst = (0 until names.length()).map { names.optString(it, "") }.firstOrNull { it.isNotEmpty() && it != second } ?: ""
        val activeName = picked.optJSONObject(tab)?.optString("name", "")?.takeIf { it.isNotEmpty() }
            ?: if (tab == 0) defaultFirst else second
        val list = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
        for (i in 0 until names.length()) {
            val name = names.optString(i, "")
            if (name.isEmpty()) continue
            list.addView(button(name, name == activeName) { save("name", name) }, LinearLayout.LayoutParams(320, 60).apply { bottomMargin = 8 })
        }
        if (list.childCount == 0) list.addView(label(sourceProfiles?.optString("note", "")?.takeIf { it.isNotEmpty() } ?: "MG4Control’de kayıtlı profil yok.", 20f))
        place(ScrollView(context).apply { addView(list) }, 1130, 210, 340, 420)
        val icons = listOf("" to "İsim", "leaf" to "Yaprak", "rocket" to "Roket", "house" to "Ev", "briefcase" to "İş", "route" to "Yol", "snowflake" to "Kar", "users" to "Aile", "star" to "Yıldız")
        val item = picked.optJSONObject(tab)
        val icon = if (item?.has("icon") == true) item.optString("icon", "") else if (tab == 0) "leaf" else "rocket"
        icons.forEachIndexed { index, (key, title) ->
            place(button(title, key == icon) { save("icon", key) }.apply {
                contentDescription = if (key.isEmpty()) "İsmini göster" else "$title ikonu"
            }, 1490 + (index % 3) * 117, 210 + (index / 3) * 80, 107, 68)
        }
    }

    private fun save(key: String, value: String) {
        picked.getJSONObject(tab).put(key, value)
        onSave(JSONArray(picked.toString()))
        drawPanel()
    }
}
