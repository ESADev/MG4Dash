package app.mg4dash.design

import android.annotation.SuppressLint
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.graphics.drawable.BitmapDrawable
import android.os.SystemClock
import android.view.View
import androidx.activity.OnBackPressedCallback
import android.widget.FrameLayout
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import app.mg4dash.BuildConfig
import app.mg4dash.system.Apps
import app.mg4dash.system.Zorst
import app.mg4dash.ui.Toasts
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private data class SceneState(val pose: String, val day: Boolean, val charging: Boolean, val pixel: Boolean)

/** Native launcher dashboard hosted in MainActivity. */
internal class NativeDashboard(hostActivity: AppCompatActivity) : DashboardHome {
    private val activity = hostActivity
    override val root = NativeDesignStage(activity)
    private val tapSound = NativeDashboardTapSound()
    private val scene = NativeScene(activity)
    private val pixelScene by lazy {
        NativePixelScene(activity).also { root.content.addView(it, 1, FrameLayout.LayoutParams(1920, 720)) }
    }
    private val cards = NativeHomeCards(activity, ::homeAction)
    private val controls = NativeHomeControls(activity, ::controlAction)
    private val charge = NativeChargeControls(activity, ::chargeAction)
    private val climate = NativeClimatePage(activity, ::pageAction)
    private val energy = NativeEnergyPage(activity, ::pageAction)
    private val vehicle = NativeVehiclePage(activity, ::pageAction)
    private val music = NativeMusicPage(activity, ::mediaAction)
    private val preferences = NativeDashboardPreferences(activity)
    private var settings = preferences.read()
    private var profileChoices = preferences.profiles()
    private val settingsPanel = NativeSettingsPanel(activity, {
        val reload = settings.pixel != it.pixel
        settings = it
        preferences.update(it)
        if (reload) activity.recreate() else render()
    }, ::settingsShortcut)
    private val profilesPanel = NativeDashboardProfilesPanel(activity, {
        profileChoices = it
        preferences.saveProfiles(it)
    }) { openPage("settings") }
    private val rail = NativeDesignRail(activity, ::navigate)
    private val apps = NativeAppsPanel(activity, ::appsAction)
    private val pageMotion = mutableMapOf<View, NativePageMotion>()
    private val projection = NativeProjectionPanel(activity, ::home)
    private val projectionDashboard = NativeProjectionDashboard(activity) { action ->
        when (action) {
            "home" -> home()
            "music", "previous", "play", "next" -> homeAction(action)
            else -> when (action.substringBefore(':')) {
                "startCharge", "stopCharge", "chargeLock", "limit", "heat" -> chargeAction(action)
                else -> controlAction(action)
            }
        }
    }
    private val car = DesignCar(activity, { Toasts.show(activity, it) }, ::carState)
    private var state = JSONObject()
    private var page = "home"
    private var appsOpen = false
    private var allApps = false
    private var installed = emptyList<NativeAppsPanel.Entry>()
    private var appIds = emptyList<String>()
    private var shownScene: SceneState? = null
    private var lastMovingAt = 0L
    private var moving = false
    private var fast = false
    private var opening = true
    private var projectionOpen = false
    private var pixelView: NativePixelScene? = null
    private var autoWasEligible = false
    private var offAt = 0L
    private val receiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            when (intent.action) {
                Intent.ACTION_SCREEN_OFF -> offAt = SystemClock.elapsedRealtime()
                Intent.ACTION_SCREEN_ON -> if (offAt != 0L) {
                    val elapsed = SystemClock.elapsedRealtime() - offAt
                    offAt = 0L
                    if (elapsed > 60_000L) welcome()
                }
                SESSION_STATE -> {
                    val connected = intent.getBooleanExtra("connected", false)
                    car.linkConnected = connected
                    if (!connected) {
                        state.put("aa", false).put("aaAutoOpen", false)
                        autoWasEligible = false
                        projection.sessionLost()
                        if (projectionOpen) home()
                    }
                }
            }
        }
    }
    private val back = object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() { if (page == "profiles") openPage("settings") else home() }
    }
    private var artKey: String? = null
    private var cover: BitmapDrawable? = null
    private var profileIndex = 1
    private val clock = SimpleDateFormat("HH:mm", Locale.forLanguageTag("tr-TR"))
    private val date = SimpleDateFormat("d MMMM EEEE", Locale.forLanguageTag("tr-TR"))

    @SuppressLint("UnspecifiedRegisterReceiverFlag")
    private fun registerReceivers() {
        activity.registerReceiver(receiver, IntentFilter(SESSION_STATE), "com.allgo.app.androidauto.permission.SESSION_STATE", null)
        activity.registerReceiver(receiver, IntentFilter(Intent.ACTION_SCREEN_OFF).apply { addAction(Intent.ACTION_SCREEN_ON) })
    }

    init {
        root.onButtonPress = { if (settings.sound) tapSound.play() }
        root.content.addView(scene, FrameLayout.LayoutParams(1920, 720))
        for (view in listOf(cards, controls, charge)) addPageLayer(view, NativePageMotion.Kind.HOME)
        for (view in listOf(climate, energy, vehicle, music, settingsPanel, profilesPanel)) addPageLayer(view, NativePageMotion.Kind.PAGE)
        root.content.addView(rail, FrameLayout.LayoutParams(120, 720))
        addPageLayer(apps, NativePageMotion.Kind.APPS)
        projection.adjacent.addView(projectionDashboard, FrameLayout.LayoutParams(-1, -1))
        projectionDashboard.setBackdropInvalidator { projection.invalidateBackdrop() }
        root.content.addView(projection, FrameLayout.LayoutParams(1920, 720))
        activity.onBackPressedDispatcher.addCallback(activity, back)
        registerReceivers()
        welcome()
        activity.lifecycleScope.launch {
            activity.repeatOnLifecycle(Lifecycle.State.STARTED) {
                scene.resume()
                if (settings.pixel) pixelScene.resume()
                activity.sendBroadcast(Intent("${Apps.ANDROID_AUTO.packageName}.QUERY_SESSION_STATE").setPackage(Apps.ANDROID_AUTO.packageName))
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
                    if (settings.pixel) pixelScene.pause()
                }
            }
        }
    }

    private fun addPageLayer(view: View, kind: NativePageMotion.Kind) {
        val layer = NativePageLayer(activity)
        layer.addView(view, FrameLayout.LayoutParams(1920, 720))
        root.content.addView(layer, FrameLayout.LayoutParams(1920, 720))
        pageMotion[view] = NativePageMotion(layer, kind)
    }

    private fun welcome() {
        opening = true
        profileIndex = 1
        shownScene = null
        home()
        showScene("home", dayMode(), "welcome") { opening = false; render() }
    }

    private fun showScene(pose: String, day: Boolean, clip: String?, loop: Boolean = false, done: (() -> Unit)? = null) {
        if (settings.pixel) {
            scene.visibility = View.INVISIBLE
            scene.pause()
            pixelView = pixelScene
            pixelScene.visibility = View.VISIBLE
            pixelScene.resume()
            pixelScene.show(pose, day, clip, loop, done)
        } else {
            pixelView?.pause()
            pixelView?.visibility = View.INVISIBLE
            scene.visibility = View.VISIBLE
            scene.resume()
            scene.show(pose, day, clip, loop, done)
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
        val day = dayMode()
        renderScene(day)
        val now = Date()
        val media = state.optJSONObject("media") ?: JSONObject()
        val station = activeRadioStation(media)
        val playing = media.optBoolean("playing")
        val duration = media.optLong("seconds")
        val position = if (playing) (now.time - media.optLong("base", now.time)) / 1000f else media.optLong("at").toFloat()
        val progress = if (duration > 0) (position / duration).coerceIn(0f, 1f) else 0f
        val profile = profileSlot(profileIndex)
        state.put("profileKey", settings.profileKey).put("engineKey", settings.engineKey)
            .put("profileIcon", profile.icon).put("profileName", profile.name ?: "Profil")
            .put("pixel", settings.pixel).put("heatAt", settings.heatAt).put("outsideAt", settings.outsideAt)
        val homeVisible = page == "home" && !appsOpen && !opening && !projectionOpen
        if (homeVisible) {
            cards.render(day, clock.format(now), date.format(now), state.optInt("range", -1).takeIf { it >= 0 },
                state.optInt("soc").takeIf { state.optBoolean("socKnown") }, state.optBoolean("aa"),
                station?.optString("name") ?: media.optString("title", "Çalan bir şey yok"),
                station?.optString("detail") ?: media.optString("artist"), playing, progress, cover,
                settings.pixel, station?.optJSONArray("colors") ?: media.optJSONArray("colors"), media.optString("src"))
            controls.render(day, state)
            charge.render(day, state)
        }
        for (view in listOf(cards, controls, charge)) showLayer(view, homeVisible)
        if (projectionOpen) {
            projection.setAppearance(day, state.optString("car") == "charge", settings.pixel)
            projectionDashboard.render(day, state, clock.format(now), cover, progress, settings.pixel, station)
        }
        climate.display("climate") { climate.render(day, state) }
        energy.display("energy") { energy.render(day, state) }
        vehicle.display("vehicle") { vehicle.render(day, state) }
        music.display("music") { music.render(day, media, cover, progress) }
        settingsPanel.display("settings") { settingsPanel.render(day, settings) }
        profilesPanel.display("profiles") { profilesPanel.render(day, state.optJSONObject("profiles"), profileChoices) }
        rail.visibility = if (opening || projectionOpen) View.GONE else View.VISIBLE
        rail.render(if (appsOpen || page == "settings" || page == "profiles") "apps" else if (page == "music") "home" else page, day, settings.pixel)
        if (appsOpen) apps.render(true, day, state.optBoolean("aa"), allApps, installed, settings.pixel)
        showLayer(apps, appsOpen && !opening && !projectionOpen)
        if (settings.pixel) {
            for (view in listOf(controls, charge, climate, energy, vehicle, music, settingsPanel, profilesPanel, apps, projectionDashboard)) {
                if (view.isShown) NativePixelLook.applyTree(view, day)
            }
        }
        back.isEnabled = appsOpen || page != "home" || projectionOpen
        val autoEligible = projectionAvailable() && state.optBoolean("aaAutoOpen")
        if (!opening) {
            val autoOpen = autoEligible && !autoWasEligible
            autoWasEligible = autoEligible
            if (autoOpen && !projectionOpen) openProjection()
        }
    }

    private fun activeRadioStation(media: JSONObject): JSONObject? {
        if (media.optString("src") != "radio") return null
        val stations = media.optJSONArray("stations") ?: return null
        for (i in 0 until stations.length()) {
            val station = stations.optJSONObject(i)
            if (station?.optBoolean("on") == true) return station
        }
        return null
    }

    private fun dayMode(): Boolean = when (settings.theme) {
        "Açık" -> true
        "Koyu" -> false
        else -> !state.optBoolean("night", app.mg4dash.ui.Themes.isNight(activity))
    }

    private inline fun View.display(name: String, update: () -> Unit) {
        val show = page == name && !appsOpen && !opening && !projectionOpen
        if (show) update()
        showLayer(this, show)
    }

    private fun showLayer(view: View, visible: Boolean) =
        pageMotion.getValue(view).show(visible, immediate = opening || projectionOpen)

    private fun renderScene(day: Boolean) {
        if (opening) return
        val status = state.optString("car")
        val speed = state.optInt("speed")
        val now = SystemClock.elapsedRealtime()
        if (speed > 3) lastMovingAt = now
        moving = status == "drive" && (speed > 8 || (moving && now - lastMovingAt < 800))
        fast = moving && (speed > settings.fastAt || (fast && speed > settings.fastAt - 5))
        val pose = when {
            page == "home" && moving && settings.scene -> if (fast) "fast" else "drive"
            page in listOf("climate", "energy", "vehicle", "settings") -> page
            page == "profiles" -> "settings"
            else -> "home"
        }
        val chargeLit = status == "charge" && !state.optBoolean("paused")
        val next = SceneState(pose, day, chargeLit, settings.pixel)
        val old = shownScene
        if (old == next) return
        shownScene = next
        val loop = when {
            pose == "drive" || pose == "fast" -> pose
            chargeLit -> "lit-$pose"
            else -> null
        }
        val transition = old?.takeIf { it.pose != pose && it.day == day && it.pixel == next.pixel }?.let {
            "${if (it.charging && chargeLit) "lit-" else ""}${it.pose}-$pose"
        }
        if (transition == null) showScene(pose, day, loop, loop != null)
        else showScene(pose, day, transition) {
            if (shownScene == next) showScene(pose, day, loop, loop != null)
        }
    }

    private fun navigate(page: String) {
        when (page) {
            "home" -> home()
            "apps" -> {
                if (this.page == "settings") this.page = "home"
                appsOpen = !appsOpen
                if (appsOpen && allApps) refreshApps()
                render()
            }
            "climate", "energy", "vehicle" -> openPage(page)
            "phone" -> car.open("Telefon")
        }
    }

    private fun openPage(name: String) {
        if (projectionOpen) {
            projectionOpen = false
            projection.hide()
        }
        page = name
        appsOpen = false
        render()
    }

    private fun settingsShortcut(action: String) {
        when (action) {
            "profiles" -> openPage("profiles")
            "apps" -> navigate("apps")
            "system" -> car.open("MG4Dash ayarları")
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
            "page" -> openPage("settings")
            "stock" -> showStockHome(activity)
            "split" -> openProjection()
            "src" -> mediaAction("source", value)
            "music" -> homeAction("music")
        }
    }

    private fun homeAction(action: String) {
        when (action) {
            "auto" -> openProjection()
            "music" -> openPage("music")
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
            "fan" -> action.substringAfter(':', "").toIntOrNull()?.takeIf { it in 0..11 } ?: run { openPage("climate"); return }
            "profile" -> {
                applyNextProfile()
                return
            }
            else -> return
        }
        car.set(JSONObject().put(key, value), activity.lifecycleScope)
    }

    private data class ProfileSlot(val name: String?, val icon: String)

    private fun profileSlot(index: Int): ProfileSlot {
        val source = state.optJSONObject("profiles")
        val array = source?.optJSONArray("names")
        val names = array?.let { (0 until it.length()).mapNotNull { index -> it.opt(index) as? String } }.orEmpty()
        fun assigned(slot: Int) = profileChoices?.optJSONObject(slot)?.optString("name")?.takeIf { it in names }
        val second = assigned(1) ?: source?.optString("first")?.takeIf { it in names } ?: names.firstOrNull()
        val first = assigned(0) ?: names.firstOrNull { it != second }
        val fallbackIcon = if (index == 0) "leaf" else "rocket"
        val icon = profileChoices?.optJSONObject(index)?.optString("icon", fallbackIcon) ?: fallbackIcon
        return ProfileSlot(if (index == 0) first else second, icon)
    }

    private fun applyNextProfile() {
        val next = 1 - profileIndex
        val slot = profileSlot(next)
        val name = slot.name
        if (name == null) {
            val profiles = state.optJSONObject("profiles")
            val message = if ((profiles?.optJSONArray("names")?.length() ?: 0) > 0) "İkinci profil seçilmedi"
                else profiles?.optString("note") ?: "MG4Control kurulu değil"
            Toasts.show(activity, message)
            return
        }
        profileIndex = next
        car.profile(name)
        if (slot.icon.isNotEmpty()) Toasts.show(activity, "Profil: $name")
        render()
    }

    private fun pageAction(key: String, value: Any) {
        when (key) {
            "kam" -> car.open("360° kamera")
            "stopCharge" -> car.stopCharge()
            "startCharge" -> chargeAction("startCharge")
            "chargeLock" -> {
                val update = JSONObject().put("chargeLock", value)
                if (value == false) update.put("paused", true)
                car.set(update, activity.lifecycleScope)
            }
            else -> car.set(JSONObject().put(key, value), activity.lifecycleScope)
        }
    }

    private fun chargeAction(action: String) {
        when (action.substringBefore(':')) {
            "startCharge" -> car.set(JSONObject().put("chargeLock", true).put("paused", false), activity.lifecycleScope)
            "stopCharge" -> car.stopCharge()
            "chargeLock" -> pageAction("chargeLock", !state.optBoolean("chargeLock"))
            "heat" -> pageAction("isit", !state.optBoolean("isit"))
            "limit" -> action.substringAfter(':').toIntOrNull()?.let { pageAction("limit", it) }
        }
    }

    private fun mediaAction(key: String, value: Any) {
        when (key) {
            "play" -> car.play(value as Boolean)
            "skip" -> car.skip(value as Int)
            "source" -> { openPage("music"); car.source(value as String, activity.lifecycleScope) }
            "seek" -> car.seek((value as Number).toDouble())
            "localTrack" -> car.localTrack(value as Int)
            "tune", "favourite" -> car.tune(value as String, key == "favourite")
            "frequency" -> (value as JSONObject).let { car.tuneFrequency(it.getString("band"), it.getDouble("value")) }
            "home" -> home()
        }
    }

    override fun home() {
        openPage("home")
    }

    override fun openProjection() {
        if (!projectionAvailable() || opening) return
        if (projectionOpen) { home(); return }
        val component = car.projection ?: Apps.ANDROID_AUTO.takeIf { BuildConfig.MOCK } ?: return
        if (!projection.show(component)) {
            Toasts.show(activity, "Android Auto bu cihazda yerleşik panelde açılamadı.")
            return
        }
        page = "home"
        appsOpen = false
        projectionOpen = true
        render()
    }

    private fun projectionAvailable(): Boolean = state.optBoolean("aa") &&
        !(car.linkConnected == false && car.projection == Apps.ANDROID_AUTO)

    override fun destroy() {
        back.remove()
        activity.unregisterReceiver(receiver)
        projection.sessionLost()
        projectionDashboard.release()
        scene.release()
        pixelView?.release()
        root.onButtonPress = null
        tapSound.release()
        car.destroy()
    }

    private companion object { val SESSION_STATE = "${Apps.ANDROID_AUTO.packageName}.SESSION_STATE" }
}
