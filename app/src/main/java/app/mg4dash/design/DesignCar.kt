package app.mg4dash.design

import android.app.Activity
import android.content.ComponentName
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import app.mg4dash.BuildConfig
import app.mg4dash.car.CarBridge
import app.mg4dash.car.CarProps
import app.mg4dash.car.DriveSettings
import app.mg4dash.car.LaneModes
import app.mg4dash.car.ReadyState
import app.mg4dash.car.VehicleState
import app.mg4dash.energy.ChargeLimit
import app.mg4dash.energy.ConsumptionCurve
import app.mg4dash.energy.ConsumptionEstimator
import app.mg4dash.media.MediaHub
import app.mg4dash.radio.RadioBridgeClient
import app.mg4dash.system.Apps
import app.mg4dash.system.BtAudio
import app.mg4dash.system.Camera360
import app.mg4dash.system.Log
import app.mg4dash.system.Prefs
import app.mg4dash.system.Projection
import app.mg4dash.system.Zorst
import app.mg4dash.ui.ShortcutTiles
import app.mg4dash.ui.Themes
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.roundToInt

/** The car as the design's page knows it: its state as one JSON, and the page's changes sent to the car. */
class DesignCar(private val a: Activity, private val say: (String) -> Unit, private val tell: (String) -> Unit) {
    private val prefs = Prefs(a)
    private val local = LocalMusic
    private var localScan: kotlinx.coroutines.Job? = null
    @Volatile private var radioSelected = false
    @Volatile var linkConnected: Boolean? = null

    /** What is read from the car itself, apart from [CarBridge.state]; read every two seconds, off the main thread. */
    private data class Slow(
        val park: Boolean? = null, val doors: Boolean? = null, val chargeLock: Boolean? = null, val fog: Boolean = false, val limit: Int = 80,
        val current: Int? = null, val packKw: Float? = null, val heat: Boolean = false, val aux: Float? = null, val tyres: List<Int?> = listOf(null, null, null, null),
        val profiles: ProfileKey? = null,
        val power: Int? = null, val phone: Boolean = false, val bt: Boolean = false,
    )
    @Volatile private var slow = Slow()
    @Volatile private var inside: String? = null
    /** The Android Auto (or CarPlay) screen of the phone in session. */
    @Volatile var projection: ComponentName? = null
        private set
    private var last = ""

    suspend fun run(scope: CoroutineScope) {
        RadioBridgeClient.start(a)
        scope.launch { app.mg4dash.climate.CabinTemp.follow(a) { inside = it?.takeIf { t -> t.any(Char::isDigit) } } }
        scope.launch { while (isActive) { slow = withContext(Dispatchers.IO) { readSlow() }; delay(2_000) } }
        scope.launch { while (isActive) { withContext(Dispatchers.IO) { try { CarBridge.readSpeed() } catch (_: Exception) { null } }; push(); delay(350) } }
    }

    /** The state goes to the page only when something in it changed. */
    private suspend fun push() {
        val night = Themes.isNight(a).let { if (prefs.themeMode == 0) it else !Themes.isLight(a) }
        val music = local.snapshot()
        val text = withContext(Dispatchers.Default) { try { state(night, music).toString() } catch (e: Exception) { Log.w(TAG, "state: $e"); null } } ?: return
        if (text != last) { last = text; tell(text) }
    }

    private fun <T> read(what: () -> T?): T? = try { what() } catch (_: Exception) { null }

    private fun readSlow(): Slow {
        if (!BuildConfig.MOCK) when (val s = if (linkConnected == true) Projection.Session.Read(Apps.ANDROID_AUTO) else read { Projection.session(a) }) {
            is Projection.Session.Read -> projection = s.target
            else -> if (linkConnected == false && projection == Apps.ANDROID_AUTO) projection = null
        }
        val volt = read { CarProps.getFloat(CarProps.BMS_PACK_VOL) }; val amp = read { CarProps.getFloat(CarProps.BMS_PACK_CRNT) }
        return Slow(
            park = read { ReadyState.inPark() },
            doors = read { CarBridge.doorsLocked() },
            chargeLock = read { CarBridge.chargeLockLocked() },
            fog = read { CarProps.getInt(REAR_FOG) } == 1,
            limit = read { ChargeLimit.shown(a, ChargeLimit.read()) } ?: prefs.chargeLimit,
            current = read { CarProps.getInt(CarProps.ALTNG_CHRG_CRNT) },
            packKw = if (volt != null && amp != null) volt * amp / 1000f else null,
            heat = read { CarProps.getInt(CarProps.DRVNG_PTC_HEAT) } == 0,
            aux = read { CarProps.battery12V() },
            tyres = (0..3).map { i -> read { CarProps.getInt(TYRE_FIRST + i) }?.takeIf { it in 50..600 } },
            power = read { DriveSettings.customPower() },
            profiles = readProfiles(),
            phone = BuildConfig.MOCK || projection != null,
            bt = BuildConfig.MOCK || read { BtAudio.phoneConnected() } == true,
        )
    }

    private fun state(night: Boolean, music: LocalMusic.Snapshot?): JSONObject {
        val s = CarBridge.state.value; val r = slow
        val plugged = VehicleState.isPlugged(s.chargeStatus)
        val charging = plugged && VehicleState.isChargingActive(s)
        val hvac = s.hvacOn == true
        val flow = VehicleState.flowParts(s.fanDirection)
        val speed = s.speedKmh ?: 0f
        val zorst = Zorst.shown()
        fun one(v: Float?) = v?.let { (it * 10).roundToInt() / 10.0 }
        return JSONObject().apply {
            put("night", night)
            put("car", if (plugged) "charge" else if (r.park?.not() ?: (speed > 3f) || speed > 5f) "drive" else "park")
            put("speed", speed.roundToInt()); put("aa", r.phone); put("bt", r.bt)
            put("aaAutoOpen", prefs.designAutoOpen && (BuildConfig.MOCK || projection == Apps.ANDROID_AUTO))
            put("aaLayout", prefs.designAutoLayout?.let { runCatching { JSONObject(it) }.getOrNull() })
            val soc = app.mg4dash.system.TrueSocStore.shown(s) ?: s.batteryPercent?.toFloat()
            put("soc", (soc ?: 0f).toDouble())
            put("socKnown", soc != null)
            put("outsideC", s.outsideTemp?.toDouble())
            put("range", s.rangeKm); put("avg", one(ConsumptionEstimator.average.value))
            put("out", s.outsideTemp?.let { "${it.roundToInt()}°" }); put("inside", inside)
            put("temp", s.driverTemp?.roundToInt() ?: JSONObject.NULL)
            put("fan", if (hvac) s.fanSpeed ?: 0 else 0); put("ac", hvac && s.acOn == true); put("oto", hvac && s.autoOn == true)
            put("air", s.recirc?.takeIf { it in 0..2 } ?: 1); put("arka", s.defrostRear == true)
            put("yuz", hvac && flow?.get(0) == true); put("ayak", hvac && flow?.get(1) == true); put("cam", hvac && (flow?.get(2) == true || s.defrostFront == true))
            put("kd", s.seatHeatL ?: 0); put("ks", s.seatHeatR ?: 0); put("dir", (s.wheelHeat ?: 0) > 0)
            put("mode", MODES.entries.firstOrNull { it.value == s.driveMode }?.key ?: "")
            put("power", r.power?.let { POWER[it] } ?: "")
            put("steer", DriveSettings.customIndex(DriveSettings.Custom.STEERING, s.steeringMode)?.let { COMFORT[it] } ?: "")
            put("pedal", DriveSettings.customIndex(DriveSettings.Custom.PEDAL, s.brakePedalMode)?.let { COMFORT[it] } ?: "")
            put("regen", if (s.onePedal == 1) "" else s.regenLevel?.let { REGEN.getOrNull(it) } ?: ""); put("tek", s.onePedal == 1)
            put("serit", s.lasMode != null && s.lasMode != 1); put("carp", s.fcwState == 2); put("hiz", s.overSpeedSound == 1)
            put("kilit", r.doors == true); put("sis", r.fog)
            put("limit", r.limit); put("current", CURRENT.getOrElse((r.current ?: 4) - 1) { CURRENT.last() })
            put("chargeLock", charging || r.chargeLock == true); put("paused", plugged && !charging)
            put("v2l", VehicleState.isDischarging(s)); put("isit", r.heat)
            put("kw", one(r.packKw?.let { -it }?.takeIf { charging && it > 0.1f })); put("minutes", s.chargeRemainMin?.takeIf { charging && it in 1..2000 })
            put("tyres", JSONArray(r.tyres.map { it ?: "–" })); put("aux", one(r.aux))
            val km = ConsumptionCurve.curves.value.charge.takeLast(50)
            if (km.isNotEmpty()) { put("history", JSONArray(km.chunked(2).map { one(it.average().toFloat()) })); put("historyAvg", one(km.average().toFloat())) }
            put("engine", Zorst.status() == Zorst.Status.RUNNING)
            put("cylinders", ENGINES.entries.firstOrNull { it.value == zorst?.engine }?.key ?: ""); put("engineVol", zorst?.volume?.takeIf { it in 0..200 } ?: 0)
            put("profiles", r.profiles?.let { p -> JSONObject().put("names", JSONArray(p.names)).put("first", p.first ?: "").put("note", p.note) } ?: JSONObject.NULL)
            put("radioBand", RadioBridgeClient.state.value.band)
            put("radioBridge", RadioBridgeClient.state.value.connected)
            put("media", media(music))
        }
    }

    // ── MG4Control's profiles, through its external API (api/ExternalApi.kt there) ──
    private data class ProfileKey(val names: List<String>, val first: String?, val note: String)
    private var profilesAt = 0L
    private var profilesRead: ProfileKey? = null

    private fun control(): String? = listOf("com.mg4.control", "com.mg4.control.offline").firstOrNull { app.mg4dash.system.Firmware.installed(a, it) }

    /** Its provider answers with nothing while the external API is off, as it is until the driver allows it there. */
    private fun readProfiles(): ProfileKey? {
        if (BuildConfig.MOCK) return ProfileKey(listOf("Konfor", "Ekonomi", "Spor", "Kış", "Uzun yol"), "Konfor", "")
        val now = android.os.SystemClock.elapsedRealtime()
        if (profilesRead != null && now - profilesAt < 15_000) return profilesRead
        profilesAt = now
        val pkg = control()
        profilesRead = if (pkg == null) ProfileKey(emptyList(), null, "MG4Control kurulu değil.") else try {
            a.contentResolver.query(android.net.Uri.parse("content://$pkg.state/state"), null, null, null, null)?.use { c ->
                if (!c.moveToFirst()) return@use null
                fun text(name: String) = c.getColumnIndex(name).takeIf { it >= 0 }?.let { c.getString(it) }
                ProfileKey(text("profiles").orEmpty().split('|').filter { it.isNotBlank() }, text("default_profile"), "MG4Control’de kayıtlı profil yok.")
            }
        } catch (e: Exception) { Log.w(TAG, "MG4Control's profiles: $e"); null }
            ?: ProfileKey(emptyList(), null, "MG4Control ayarlarında “Dış API” açılmalı.")
        return profilesRead
    }

    /** MG4Control applies it itself, with its own checks (its speed lock included). */
    fun profile(name: String) {
        val pkg = control() ?: return
        a.sendBroadcast(Intent("com.mg4.control.action.EXECUTE").setComponent(ComponentName(pkg, "com.mg4.control.api.ExternalApiReceiver"))
            .addFlags(Intent.FLAG_INCLUDE_STOPPED_PACKAGES or Intent.FLAG_RECEIVER_FOREGROUND).putExtra("action", "APPLY_PROFILE").putExtra("profile", name))
        Log.i(TAG, "MG4Control asked to apply a profile")
    }

    // ── Media ────────────────────────────────────────────────────────────────
    private var artOf: Bitmap? = null
    @Volatile private var artId = ""
    @Volatile private var artBytes: ByteArray? = null
    private var artColors = listOf<String>()
    private var base = 0L
    private var song = ""

    fun art(id: String): ByteArray? = if (id.startsWith("app-")) icon(id.removePrefix("app-").toIntOrNull()) else artBytes.takeIf { id == artId }

    @Volatile private var icons = emptyList<ComponentName>()

    /** An installed app's own icon, drawn when the page asks for it. */
    private fun icon(index: Int?): ByteArray? {
        val component = icons.getOrNull(index ?: return null) ?: return null
        return try {
            val drawable = a.packageManager.getActivityIcon(component)
            val bitmap = Bitmap.createBitmap(96, 96, Bitmap.Config.ARGB_8888)
            drawable.setBounds(0, 0, 96, 96); drawable.draw(android.graphics.Canvas(bitmap))
            java.io.ByteArrayOutputStream().also { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
        } catch (e: Exception) { Log.w(TAG, "icon of $component: $e"); null }
    }

    private fun media(music: LocalMusic.Snapshot?): JSONObject {
        val m = music?.now ?: MediaHub.now.value
        val r = RadioBridgeClient.state.value.takeIf { it.connected }
        val picked = when {
            music != null -> "local"
            radioSelected && (BuildConfig.MOCK || r?.source == true) -> RADIO
            else -> MediaHub.currentSource() ?: m.packageName.orEmpty()
        }
        val src = when {
            picked.startsWith(RADIO) -> "radio"
            picked == USB -> "usb"
            picked == "local" -> "local"
            MediaHub.isAndroidAuto(picked) || picked.startsWith("com.allgo.") -> "aa"
            else -> "bt"
        }
        if (m.art !== artOf) {
            artOf = m.art
            val small = m.art?.let { b -> try { Bitmap.createScaledBitmap(b, 420, maxOf(1, 420 * b.height / maxOf(1, b.width)), true) } catch (_: Exception) { null } }
            artBytes = small?.let { b -> java.io.ByteArrayOutputStream().also { b.compress(Bitmap.CompressFormat.JPEG, 90, it) }.toByteArray() }
            artId = artBytes?.let { it.contentHashCode().toUInt().toString(16) } ?: ""
            artColors = small?.let { colors(it) } ?: emptyList()
        }
        val length = if (src == "radio") 0 else m.durationMs
        // The start of the track on the clock: steady while it plays, so that the state does not change every second
        val from = System.currentTimeMillis() - m.positionMs
        val name = "$src\n${m.title}\n${m.artist}"
        if (name != song || kotlin.math.abs(from - base) > 1_800) base = from
        song = name
        return JSONObject().apply {
            put("src", src)
            val radio = r?.takeIf { src == "radio" }
            put("title", radio?.name?.ifBlank { "Radyo" } ?: m.title.ifEmpty { if (m.available) m.source else "Çalan bir şey yok" })
            put("artist", radio?.rt ?: m.artist)
            put("playing", radio?.playing ?: m.playing)
            put("seconds", length / 1000)
            if (length > 0) { if (m.playing) put("base", base) else put("at", m.positionMs / 1000) }
            put("colors", JSONArray(artColors.ifEmpty { PALETTE[Math.floorMod(name.hashCode(), PALETTE.size)] }))
            if (artId.isNotEmpty() && !m.artLogo) put("art", "car/art/$artId")
            val known = picked.isEmpty() || src != "bt" || picked == BT
            put("from", if (known) JSONObject.NULL else "${m.source} uygulamasından çalıyor")
            put("stations", if (radio != null) stations() else JSONArray())
            if (music != null) {
                put("tracks", music.tracks)
                put("track", music.index)
            }
        }
    }

    private fun stations(): JSONArray {
        val r = RadioBridgeClient.state.value
        val all = r.lists[RadioBridgeClient.listTypeFor(r.band, false)].orEmpty()
        val fav = r.favListForBand()
        val current = RadioBridgeClient.StationItem(band = r.band, khz = r.khz, sid = r.sid, eid = r.eid,
            index = r.index, name = r.name, ensemble = r.ensemble, favorite = r.favorite)
        val list = (fav + all + listOfNotNull(current.takeIf { r.khz > 0 || r.sid > 0 }))
            .distinctBy { listOf(it.band.toLong(), it.khz.toLong(), it.sid, it.eid.toLong()) }
        val tr = java.util.Locale("tr", "TR")
        return JSONArray(list.map { i ->
            val freq = if (i.sid > 0L) i.ensemble.ifEmpty { "DAB" } else if (i.khz > 0) (if (i.khz >= 30_000) String.format(tr, "%.1f MHz", i.khz / 1000f) else "${i.khz} kHz") else i.ensemble
            JSONObject().put("name", i.name.ifEmpty { freq }).put("detail", freq).put("fav", i.favorite).put("on", i.matchesCurrent(r))
                .put("id", "${i.band}:${i.khz}:${i.sid}:${i.eid}:${i.index}").put("colors", JSONArray(PALETTE[Math.floorMod((i.name + i.khz).hashCode(), PALETTE.size)]))
        })
    }

    /** The cover's own colours: its upper left, its lower right a little darker, and its brightest place. */
    private fun colors(b: Bitmap): List<String> {
        val t = Bitmap.createScaledBitmap(b, 4, 4, true); val hsv = FloatArray(3)
        fun hex(c: Int, light: Float) = Color.colorToHSV(c, hsv).let { hsv[2] = (hsv[2] * light).coerceIn(0.12f, 0.95f); "#%06x".format(Color.HSVToColor(hsv) and 0xFFFFFF) }
        val all = (0..15).map { t.getPixel(it % 4, it / 4) }
        fun lum(c: Int) = Color.red(c) * 0.3f + Color.green(c) * 0.6f + Color.blue(c) * 0.1f
        return listOf(hex(t.getPixel(0, 0), 1f), hex(t.getPixel(3, 3), 0.7f), hex(all.maxByOrNull(::lum) ?: Color.GRAY, 1.15f))
    }

    // ── Commands ─────────────────────────────────────────────────────────────

    /** The page's changes, on the main thread as every touch of MG4Dash's own screens. */
    fun set(v: JSONObject, scope: CoroutineScope) {
        val s = CarBridge.state.value
        fun io(what: () -> Unit) { scope.launch(Dispatchers.IO) { try { what() } catch (e: Exception) { Log.w(TAG, "$v: $e") } } }
        fun has(k: String) = v.has(k)
        fun on(k: String) = v.optBoolean(k)
        Log.i(TAG, "from the page: $v")
        if (has("temp") && !v.isNull("temp")) CarBridge.setTempValue(v.getInt("temp").toFloat())
        // The fan by hand leaves Auto by itself; "Auto off" alone brings the last manual settings back
        if (has("fan")) { val f = v.getInt("fan"); if (f <= 0) CarBridge.setHvac(false) else if (s.hvacOn != true) { CarBridge.setHvac(true); scope.launch { delay(900); CarBridge.setFanLevel(f) } } else CarBridge.setFanLevel(f) }
        else if (has("oto")) { if (on("oto")) { if (s.hvacOn == true) { if (s.autoOn != true) CarBridge.toggleAuto() } else CarBridge.startInAuto() } else if (s.autoOn == true) CarBridge.toggleAuto() }
        if (has("ac")) {
            if (on("ac") && s.hvacOn != true) { CarBridge.setHvac(true); scope.launch { delay(900); if (CarBridge.state.value.acOn != true) CarBridge.toggleAc() } }
            else if (on("ac") != (s.acOn == true)) CarBridge.toggleAc()
        }
        if (has("air")) CarBridge.setRecirc(v.getInt("air"))
        if (has("arka") && on("arka") != (s.defrostRear == true)) CarBridge.toggleDefrostRear()
        if (has("yuz") || has("ayak") || has("cam")) {
            val now = VehicleState.flowParts(s.fanDirection) ?: BooleanArray(3)
            if (has("cam") && !on("cam") && s.defrostFront == true) CarBridge.toggleDefrostFront()
            val next = booleanArrayOf(if (has("yuz")) on("yuz") else now[0], if (has("ayak")) on("ayak") else now[1], if (has("cam")) on("cam") else now[2])
            VehicleState.flowDirection(next)?.let { if (it != s.fanDirection) CarBridge.setFanDirection(it) }
        }
        for ((k, left) in listOf("kd" to true, "ks" to false)) if (has(k)) {
            // The car only knows a step down (off, 3, 2, 1, off)
            val steps = Math.floorMod(((if (left) s.seatHeatL else s.seatHeatR) ?: 0) - v.getInt(k), 4)
            scope.launch { repeat(steps) { CarBridge.stepSeatHeat(left); delay(350) } }
        }
        if (has("dir") && on("dir") != ((s.wheelHeat ?: 0) > 0)) CarBridge.toggleWheelHeat()
        if (has("mode")) MODES[v.getString("mode")]?.let { CarBridge.setDriveMode(it) }
        if (has("power")) POWER.indexOf(v.getString("power")).takeIf { it >= 0 }?.let { i -> io { if (!BuildConfig.MOCK) DriveSettings.setCustomPower(i) } }
        if (has("steer")) COMFORT.indexOf(v.getString("steer")).takeIf { it >= 0 }?.let { CarBridge.setSteering(it) }
        if (has("pedal")) COMFORT.indexOf(v.getString("pedal")).takeIf { it >= 0 }?.let { CarBridge.setBrakePedal(it) }
        if (has("regen")) REGEN.indexOf(v.getString("regen")).takeIf { it >= 0 }?.let { CarBridge.setRegenLevel(it) }
        if (has("tek") && on("tek") != (s.onePedal == 1)) CarBridge.toggleOnePedal()
        if (has("serit")) CarBridge.setLaneMode(if (on("serit")) LaneModes.equivalent(prefs.shortcutLaneMode) else 1)
        if (has("carp")) CarBridge.setFcw(if (on("carp")) 2 else 0)
        if (has("hiz")) CarBridge.setOverSpeedSound(on("hiz"))
        if (has("kilit")) { val lock = on("kilit"); io { CarBridge.setDoors(lock) } }
        if (has("sis")) { val want = on("sis"); scope.launch {
            val shown = withContext(Dispatchers.IO) { ShortcutTiles.read(a, ShortcutTiles.Tile.FOG) }
            if (shown.disabled || shown.inverted != want) ShortcutTiles.act(a, ShortcutTiles.Tile.FOG, shown)
        } }
        if (has("limit")) { val p = v.getInt("limit"); io { ChargeLimit.set(a, p) } }
        if (has("current")) CURRENT.indexOf(v.getString("current")).takeIf { it >= 0 }?.let { i -> io { CarProps.setInt(CarProps.ALTNG_CHRG_CRNT, i + 1, "AC current") } }
        // Unlocking the gun first ends the charge, starting it first locks the gun
        val paused = if (has("paused")) on("paused") else null; val lock = if (has("chargeLock")) on("chargeLock") else null
        if (paused != null || lock != null) {
            pendingChargeChange?.cancel()
            if (paused == true) stopPluggedCharge()
            pendingChargeChange = scope.launch {
                if (lock != null) {
                    if (paused == true) delay(700)
                    CarBridge.setChargeLock(lock)
                }
                if (paused == false) {
                    if (lock == true) delay(700)
                    CarBridge.startCharge()
                }
            }
        }
        if (has("v2l")) if (on("v2l")) CarBridge.startV2L() else CarBridge.stopV2L()
        if (has("isit")) { val heat = on("isit"); io { CarProps.setInt(CarProps.DRVNG_PTC_HEAT, if (heat) 1 else 2, "battery heating $heat") } }
        if ((has("engine") || has("cylinders") || has("engineVol")) && !Zorst.offered(a)) { say("Motor sesi için MG4Zorst kurulu olmalı") }
        else {
            if (has("engine") && on("engine") != (Zorst.status() == Zorst.Status.RUNNING)) Zorst.toggle(a)
            if (has("cylinders")) ENGINES[v.getString("cylinders")]?.let { Zorst.setEngine(a, it) }
            if (has("engineVol")) Zorst.setVolume(a, v.getInt("engineVol"))
        }
    }

    private var pendingChargeChange: kotlinx.coroutines.Job? = null

    fun stopCharge() {
        pendingChargeChange?.cancel()
        stopPluggedCharge()
    }

    private fun stopPluggedCharge() {
        if (VehicleState.isPlugged(CarBridge.state.value.chargeStatus)) CarBridge.stopCharge()
    }

    fun play(want: Boolean) {
        if (local.selected) local.play(want)
        else if (radioSelected && RadioBridgeClient.state.value.connected) { if (want) RadioBridgeClient.play() else RadioBridgeClient.pause() }
        else if (MediaHub.now.value.playing != want) MediaHub.playPause()
    }

    fun source(src: String, scope: CoroutineScope) {
        localScan?.cancel()
        radioSelected = src == "radio"
        RadioBridgeClient.viewing(radioSelected)
        if (radioSelected) RadioBridgeClient.refreshActiveLists()
        if (src == "local") {
            local.select(a, say)
            localScan = scope.launch { local.setTracks(withContext(Dispatchers.IO) { local.scan() }) }
            return
        }
        local.close()
        MediaHub.switchTo(when (src) {
            "radio" -> MediaHub.menuSources().firstOrNull { it.startsWith(RADIO) } ?: RADIO
            "usb" -> USB
            "aa" -> AA
            else -> BT
        })
    }

    fun skip(step: Int) {
        if (local.selected) local.skip(step)
        else if (radioSelected && RadioBridgeClient.state.value.connected) { if (step > 0) RadioBridgeClient.next() else RadioBridgeClient.previous() }
        else if (step > 0) MediaHub.next() else MediaHub.previous()
    }

    fun localTrack(index: Int) { if (local.selected) local.pick(index) }

    /** A rebuilt screen keeps the music; without this home there is nothing left to stop it with. */
    fun destroy() { localScan?.cancel(); if (radioSelected) RadioBridgeClient.viewing(false); if (!prefs.designHome) local.close() }

    fun tuneFrequency(band: String, value: Double) {
        if (!RadioBridgeClient.state.value.connected) {
            say("Frekans girmek için MG4Radio bağlantısı gerekli.")
            return
        }
        when {
            band == "fm" && value in 87.5..108.0 && value * 10 % 1 == 0.0 ->
                RadioBridgeClient.tune(RadioBridgeClient.BAND_FM, (value * 1000).roundToInt())
            band == "am" && value in 522.0..1620.0 && value % 9 == 0.0 ->
                RadioBridgeClient.tune(RadioBridgeClient.BAND_AM, value.toInt())
        }
    }

    fun tune(id: String, favourite: Boolean) {
        val p = id.split(':'); if (p.size != 5) return
        val band = p[0].toIntOrNull() ?: return; val khz = p[1].toIntOrNull() ?: 0; val sid = p[2].toLongOrNull() ?: 0L; val eid = p[3].toIntOrNull() ?: 0
        when {
            favourite -> RadioBridgeClient.toggleFavorite(band, khz, sid, eid)
            sid > 0L -> RadioBridgeClient.tuneDab(sid, eid, p[4].toIntOrNull() ?: 0)
            else -> RadioBridgeClient.tune(band, khz)
        }
    }

    fun seek(part: Double) {
        if (local.selected) local.seek(part) else MediaHub.seekTo((MediaHub.now.value.durationMs * part.coerceIn(0.0, 1.0)).toLong())
    }

    private var launchable = emptySet<ComponentName>()

    fun apps() = JSONArray().also { list ->
        val pm = a.packageManager
        val entries = pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
            .map { ComponentName(it.activityInfo.packageName, it.activityInfo.name) to it.loadLabel(pm).toString() }
            .distinctBy { it.first }
            .sortedWith(compareBy(String.CASE_INSENSITIVE_ORDER) { it.second })
        launchable = entries.mapTo(mutableSetOf()) { it.first }
        icons = entries.map { it.first }
        for ((component, label) in entries) list.put(JSONObject().put("id", component.flattenToShortString()).put("label", label))
    }

    fun launch(id: String) {
        val component = ComponentName.unflattenFromString(id)?.takeIf { it in launchable } ?: return
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setComponent(component)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
        app.mg4dash.system.CallScreenGuard.openedOnPurpose(component.packageName)
        try { a.startActivity(intent) } catch (_: android.content.ActivityNotFoundException) { say("Uygulama artık kurulu değil") }
    }

    /** The tiles of the design's app page that are other screens of the car. */
    fun open(name: String) {
        fun screen(c: Class<out Activity>) = a.startActivity(Intent(a, c))
        fun first(vararg pkgs: String): Boolean = pkgs.firstNotNullOfOrNull { a.packageManager.getLaunchIntentForPackage(it) }
            ?.let { a.startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); true } ?: false
        /** An app of the head unit known only by a part of its package name. */
        fun like(vararg words: String): Boolean = a.packageManager.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
            .map { it.activityInfo.packageName }.firstOrNull { p -> words.any { it in p.lowercase() } }?.let { first(it) } ?: false
        val opened = when (name) {
            "Telefon" -> { screen(app.mg4dash.pages.PhoneActivity::class.java); true }
            "Yolculuklar" -> { screen(app.mg4dash.pages.TripsActivity::class.java); true }
            "MG4Dash ayarları", "MG4Dash" -> { screen(app.mg4dash.settings.SettingsActivity::class.java); true }
            "Tüm uygulamalar" -> { screen(app.mg4dash.apps.AppsActivity::class.java); true }
            "360° kamera", "Park yardımı" -> Camera360.installed(a)?.let { Camera360.open(a, it) } ?: false
            "MG4 Control" -> first("com.mg4.control", "com.mg4.control.offline")
            "Navigasyon" -> prefs.mapApp?.let { ComponentName.unflattenFromString(it) }?.let { first(it.packageName) } == true ||
                like("navi", "telenav", "tomtom", "waze", "maps", "here.app")
            "Dosyalar" -> first("com.android.documentsui", "com.saicmotor.filemanager") || like("filemanager", "fileexplorer", "documentsui")
            "Kılavuz" -> like("manual", "guide", "handbook")
            "Sesli komut" -> first("com.saicmotor.voicevui") || like("voicevui", "voiceassist", "assistant")
            else -> false
        }
        if (!opened) { say("$name bu araçta bulunamadı"); screen(app.mg4dash.apps.AppsActivity::class.java) }
    }

    companion object {
        private const val TAG = "Design"
        private const val REAR_FOG = 557880115
        private const val TYRE_FIRST = 0x21401553
        private const val RADIO = "com.saicmotor.radio"
        private const val USB = "com.saicmotor.media"
        private const val BT = "com.android.bluetooth"
        private const val AA = "com.allgo.remoteui.mediabrowserservice"
        internal val MODES = mapOf("Kar" to 6, "Eko" to 2, "Normal" to 3, "Spor" to 4, "Özel" to 7)
        internal val POWER = listOf("Eko", "Normal", "Spor")
        internal val COMFORT = listOf("Konfor", "Normal", "Spor")
        internal val REGEN = listOf("Düşük", "Orta", "Yüksek", "Oto")
        internal val CURRENT = listOf("6 A", "8 A", "16 A", "Maksimum")
        internal val ENGINES = mapOf("4 silindir" to "r4t", "6 silindir" to "r6", "V8" to "v8")
        /** Cover colours for what has no picture: those of the design. */
        private val PALETTE = listOf(listOf("#d8553a", "#7d2350", "#f3b25c"), listOf("#2b6f8f", "#1c2c5e", "#9fe0d2"), listOf("#6b7f3a", "#234a3c", "#f0d77a"),
            listOf("#8a5a44", "#3b2a3f", "#e9c7a0"), listOf("#7f95ab", "#33456b", "#eef3f6"), listOf("#a8476f", "#3d2560", "#ffb38a"), listOf("#2f8a7a", "#173f55", "#d7ec9a"),
            listOf("#c9803a", "#6a2f3c", "#ffe1a6"), listOf("#4a5fa8", "#241f4d", "#f2a0b5"), listOf("#8c6bb0", "#36285a", "#f0c4de"))
    }
}
