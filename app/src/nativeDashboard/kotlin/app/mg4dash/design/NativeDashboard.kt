package app.mg4dash.design

import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.graphics.drawable.BitmapDrawable
import android.widget.FrameLayout
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import app.mg4dash.pages.ClimateActivity
import app.mg4dash.pages.EnergyActivity
import app.mg4dash.pages.VehicleActivity
import app.mg4dash.radio.RadioBridgeClient
import app.mg4dash.system.Zorst
import app.mg4dash.ui.Dock
import app.mg4dash.ui.Toasts
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Emulator preview of the native stage. The vehicle build still uses the existing dashboard. */
internal class NativeDashboard(private val activity: AppCompatActivity) : DashboardHome {
    override val root = NativeDesignStage(activity)
    private val scene = NativeScene(activity)
    private val cards = NativeHomeCards(activity, ::homeAction)
    private val controls = NativeHomeControls(activity, ::controlAction)
    private val rail = NativeDesignRail(activity, ::navigate)
    private val apps = NativeAppsPanel(activity, ::appsAction)
    private val car = DesignCar(activity, { Toasts.show(activity, it) }, ::carState)
    private var state = JSONObject()
    private var appsOpen = false
    private var allApps = false
    private var installed = emptyList<NativeAppsPanel.Entry>()
    private var appIds = emptyList<String>()
    private var sceneDay: Boolean? = null
    private var artKey: String? = null
    private var cover: BitmapDrawable? = null
    private var profileIndex = -1
    private val clock = SimpleDateFormat("HH:mm", Locale.forLanguageTag("tr-TR"))
    private val date = SimpleDateFormat("d MMMM EEEE", Locale.forLanguageTag("tr-TR"))

    init {
        for (view in listOf(scene, cards, controls)) root.content.addView(view, FrameLayout.LayoutParams(1920, 720))
        root.content.addView(rail, FrameLayout.LayoutParams(120, 720))
        root.content.addView(apps, FrameLayout.LayoutParams(1920, 720))
        render()
        activity.lifecycleScope.launch {
            activity.repeatOnLifecycle(Lifecycle.State.STARTED) {
                scene.resume()
                Zorst.listen(activity, this@NativeDashboard) {}
                try {
                    coroutineScope {
                        car.run(this)
                        while (isActive) {
                            render()
                            delay(1_000)
                        }
                    }
                } finally {
                    Zorst.unlisten(this@NativeDashboard)
                    scene.pause()
                }
            }
        }
    }

    private fun carState(serialized: String) {
        state = JSONObject(serialized)
        val key = state.optJSONObject("media")?.optString("art")?.substringAfterLast('/')
        if (key != artKey) {
            artKey = key
            cover = key?.takeIf { it.isNotEmpty() }?.let(car::art)
                ?.let { BitmapFactory.decodeByteArray(it, 0, it.size) }
                ?.let { BitmapDrawable(activity.resources, it) }
        }
        render()
    }

    private fun render() {
        val day = !state.optBoolean("night", true)
        if (sceneDay != day) {
            sceneDay = day
            scene.show("home", day)
        }
        val now = Date()
        val media = state.optJSONObject("media") ?: JSONObject()
        val playing = media.optBoolean("playing")
        val duration = media.optLong("seconds")
        val position = if (playing) (now.time - media.optLong("base", now.time)) / 1000f else media.optLong("at").toFloat()
        val progress = if (duration > 0) (position / duration).coerceIn(0f, 1f) else 0f
        cards.render(day, clock.format(now), date.format(now), state.optInt("range", -1).takeIf { it >= 0 },
            state.optInt("soc").takeIf { state.optBoolean("socKnown") }, state.optBoolean("aa"),
            media.optString("title", "Çalan bir şey yok"), media.optString("artist"), playing, progress, cover)
        controls.render(day, state)
        rail.render(if (appsOpen) "apps" else "home", day)
        apps.render(appsOpen, day, state.optBoolean("aa"), allApps, installed)
    }

    private fun navigate(page: String) {
        when (page) {
            "home" -> home()
            "apps" -> {
                appsOpen = !appsOpen
                if (appsOpen && allApps) refreshApps()
                render()
            }
            "climate" -> launch(ClimateActivity::class.java)
            "energy" -> launch(EnergyActivity::class.java)
            "vehicle" -> launch(VehicleActivity::class.java)
            "phone" -> car.open("Telefon")
        }
    }

    private fun refreshApps() {
        val entries = car.apps()
        appIds = List(entries.length()) { entries.getJSONObject(it).getString("id") }
        installed = List(entries.length()) { index ->
            val component = ComponentName.unflattenFromString(appIds[index])
            val icon = component?.let {
                try { activity.packageManager.getActivityIcon(it) }
                catch (_: PackageManager.NameNotFoundException) { null }
            }
            NativeAppsPanel.Entry(entries.getJSONObject(index).getString("label"), icon)
        }
    }

    private fun appsAction(action: String) {
        val value = action.substringAfter(':', "")
        when (action.substringBefore(':')) {
            "appTab" -> {
                allApps = value == "all"
                if (allApps) refreshApps()
                render()
            }
            "launch" -> value.toIntOrNull()?.let(appIds::getOrNull)?.let(car::launch)
            "none" -> car.open(value)
            "page" -> car.open("MG4Dash ayarları")
            "stock" -> showStockHome(activity)
            "split" -> openProjection()
            "src" -> RadioBridgeClient.openStandalone(activity)
            "music" -> homeAction("music")
        }
    }

    private fun homeAction(action: String) {
        when (action) {
            "auto" -> openProjection()
            "music" -> if (state.optJSONObject("media")?.optString("src") == "radio") RadioBridgeClient.openStandalone(activity)
            "previous" -> car.skip(-1)
            "play" -> car.play(state.optJSONObject("media")?.optBoolean("playing") != true)
            "next" -> car.skip(1)
        }
    }

    private fun controlAction(action: String) {
        val key = action.substringBefore(':')
        val value = when (key) {
            "temp" -> (state.optInt("temp", 22) + action.substringAfter(':').toInt()).coerceIn(16, 28)
            "kd", "ks" -> (state.optInt(key) + 3) % 4
            "ac", "oto", "dir", "engine" -> !state.optBoolean(key)
            "fan" -> { launch(ClimateActivity::class.java); return }
            "profile" -> {
                val names = state.optJSONObject("profiles")?.optJSONArray("names")
                if (names != null && names.length() > 0) {
                    profileIndex = (profileIndex + 1) % minOf(2, names.length())
                    car.profile(names.getString(profileIndex))
                }
                return
            }
            else -> return
        }
        car.set(JSONObject().put(key, value), activity.lifecycleScope)
    }

    private fun launch(target: Class<*>) = activity.startActivity(Intent(activity, target))

    override fun home() {
        appsOpen = false
        render()
    }

    override fun openProjection() { if (state.optBoolean("aa")) Dock.openProjection(activity) }

    override fun destroy() {
        scene.release()
        car.destroy()
    }
}
