package app.mg4dash.design

import android.annotation.SuppressLint
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Shader
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.MotionEvent
import android.view.SurfaceView
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import app.mg4dash.BuildConfig
import app.mg4dash.system.Apps
import app.mg4dash.system.Log
import app.mg4dash.system.Prefs
import app.mg4dash.system.Zorst
import app.mg4dash.ui.EmbeddedApp
import app.mg4dash.ui.Toasts
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import org.json.JSONObject
import org.mozilla.geckoview.AllowOrDeny
import org.mozilla.geckoview.ContentBlocking
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoRuntime
import org.mozilla.geckoview.GeckoRuntimeSettings
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoView

/**
 * The home screen of the launcher's own design: the page of design/ itself, drawn by a browser engine that comes with
 * the app (Android's WebView refuses to run with the system uid, and the car's is from 2018). The phone's Android Auto
 * is laid by the app on the field the page keeps for it. An engine that does not come up gives way to MG4Dash's own home.
 */
@SuppressLint("ViewConstructor")
internal class DesignHome(private val a: AppCompatActivity) : DashboardHome {
    override val root = FrameLayout(a)
    private val main = Handler(Looper.getMainLooper())
    private val web = GeckoView(a)
    private lateinit var server: DesignServer
    private val nativeApps = if (BuildConfig.NATIVE_APPS_PILOT) NativeAppsPanel(a, ::nativeAppsTap) else null
    private var nativeAppsState: JSONObject? = null
    private var nativeEntries = emptyList<NativeAppsPanel.Entry>()
    private var nativeAppIds = emptyList<String>()
    private val car = DesignCar(a, { message ->
        server.tell("toast", message)
        if (nativeAppsState?.optBoolean("open") == true) Toasts.show(a, message)
    }) { server.tell("state", it) }
    private val auto = AutoField(a, { car.projection != null }, { event, key -> server.tell(event, key) }, web::capturePixels) { server.tell("tap", "divider") }
    private var session: GeckoSession? = null
    private var alive = false
    private var failures = 0
    private var offAt = 0L

    private val screen = object : BroadcastReceiver() {
        override fun onReceive(c: Context?, i: Intent?) {
            if (i?.action == Intent.ACTION_SCREEN_OFF) offAt = SystemClock.elapsedRealtime()
            // The car wakes up: its opening plays, as at a start; not after a screen switched off for a moment
            else if (offAt > 0 && SystemClock.elapsedRealtime() - offAt > WAKE_MS) { offAt = 0; server.tell("welcome", "") }
        }
    }
    private val link = object : BroadcastReceiver() {
        override fun onReceive(c: Context?, i: Intent?) {
            val connected = i?.getBooleanExtra("connected", false) == true
            val previous = car.linkConnected
            car.linkConnected = connected
            if (!connected && previous == true) auto.sessionLost()
            if (connected && previous == false) server.tell("aaReset", "")
        }
    }

    init {
        root.setBackgroundColor(Color.BLACK)
        root.addView(web, FrameLayout.LayoutParams(-1, -1))
        root.addView(auto, FrameLayout.LayoutParams(-1, -1))
        nativeApps?.let { panel ->
            panel.visibility = View.GONE
            root.addView(panel, FrameLayout.LayoutParams(-1, -1))
        }
        web.coverUntilFirstPaint(Color.BLACK)
        server = DesignServer(a.applicationContext, { m -> main.post { command(m) } }, car::art)
        server.start()
        DashboardHost.ownPanel(a, true)
        open()
        a.registerReceiver(screen, IntentFilter(Intent.ACTION_SCREEN_ON).apply { addAction(Intent.ACTION_SCREEN_OFF) })
        @SuppressLint("UnspecifiedRegisterReceiverFlag")
        a.registerReceiver(link, IntentFilter("${Apps.ANDROID_AUTO.packageName}.SESSION_STATE"), LINK_PERMISSION, null)
        a.lifecycleScope.launch {
            a.repeatOnLifecycle(Lifecycle.State.STARTED) {
                session?.setActive(true)
                a.sendBroadcast(Intent("${Apps.ANDROID_AUTO.packageName}.QUERY_SESSION_STATE").setPackage(Apps.ANDROID_AUTO.packageName))
                Zorst.listen(a, this@DesignHome) {}
                try { coroutineScope { car.run(this) } } finally { Zorst.unlisten(this@DesignHome); session?.setActive(false) }
            }
        }
    }

    private fun open() {
        alive = false
        nativeApps?.visibility = View.GONE
        nativeAppsState = null
        val s = GeckoSession()
        s.contentDelegate = object : GeckoSession.ContentDelegate {
            override fun onCrash(session: GeckoSession) = failed("the page's process crashed")
            override fun onKill(session: GeckoSession) = failed("the page's process was stopped by Android")
        }
        s.navigationDelegate = object : GeckoSession.NavigationDelegate {
            // Only the design itself is ever shown here
            override fun onLoadRequest(session: GeckoSession, request: GeckoSession.NavigationDelegate.LoadRequest): GeckoResult<AllowOrDeny> =
                GeckoResult.fromValue(if (request.uri.startsWith("http://localhost:")) AllowOrDeny.ALLOW else AllowOrDeny.DENY)
        }
        s.permissionDelegate = object : GeckoSession.PermissionDelegate {
            // The page plays its own silent clips and key sound; it asks for nothing else
            override fun onContentPermissionRequest(session: GeckoSession, perm: GeckoSession.PermissionDelegate.ContentPermission): GeckoResult<Int> =
                GeckoResult.fromValue(if (perm.permission == GeckoSession.PermissionDelegate.PERMISSION_AUTOPLAY_INAUDIBLE || perm.permission == GeckoSession.PermissionDelegate.PERMISSION_AUTOPLAY_AUDIBLE)
                    GeckoSession.PermissionDelegate.ContentPermission.VALUE_ALLOW else GeckoSession.PermissionDelegate.ContentPermission.VALUE_DENY)
        }
        s.open(runtime(a))
        web.setSession(s)
        s.loadUri(server.url)
        session = s
        main.removeCallbacks(late); main.postDelayed(late, LATE_MS)
        if (BuildConfig.MOCK) Log.i(TAG, "page at ${server.url}")
    }

    private val late = Runnable { if (!alive) failed("nothing drawn after ${LATE_MS / 1000} s") }

    private fun failed(why: String) {
        if (a.isFinishing || a.isDestroyed) return
        Log.e(TAG, "$why (failure ${failures + 1})")
        main.removeCallbacks(late)
        auto.hide()
        web.releaseSession()?.close(); session = null
        if (++failures < MAX_FAILURES) { open(); return }
        Prefs(a).designHome = false
        Toasts.show(a, "Yeni ekran açılamadı, MG4Dash ekranına dönüldü. Ayarlardan yeniden açabilirsin.", long = true)
        a.recreate()
    }

    private fun command(m: JSONObject) {
        if (a.isDestroyed) return
        if (!alive) { alive = true; main.removeCallbacks(late); main.postDelayed({ if (alive) failures = 0 }, 120_000); Log.i(TAG, "the page draws") }
        try {
            m.optJSONObject("set")?.let { car.set(it, a.lifecycleScope); return }
            when (m.optString("do")) {
                "place" -> place(m.getJSONObject("value"))
                "stopCharge" -> car.stopCharge()
                "aaLayout" -> {
                    val layout = m.getJSONObject("value")
                    val width = layout.getInt("width")
                    val splitWidth = layout.getInt("splitWidth")
                    require(width in 0..1920 && splitWidth in 1..1920)
                    val left = layout.getBoolean("left")
                    Prefs(a).designAutoLayout = JSONObject().put("width", width).put("splitWidth", splitWidth).put("left", left).toString()
                }
                "log" -> Log.i(TAG, "clip ${m.getString("value").take(200)}")
                "play" -> car.play(m.getBoolean("value"))
                "skip" -> car.skip(m.getInt("value"))
                "src" -> car.source(m.getString("value"), a.lifecycleScope)
                "localTrack" -> car.localTrack(m.getInt("value"))
                "tune" -> car.tune(m.getString("value"), favourite = false)
                "frequency" -> m.getJSONObject("value").let { car.tuneFrequency(it.getString("band"), it.getDouble("value")) }
                "fav" -> car.tune(m.getString("value"), favourite = true)
                "profile" -> car.profile(m.getString("value"))
                "seek" -> car.seek(m.getDouble("value"))
                "open" -> car.open(m.getString("value"))
                "apps" -> {
                    val entries = car.apps()
                    server.tell("apps", entries.toString())
                    if (nativeApps != null) {
                        nativeAppIds = List(entries.length()) { entries.getJSONObject(it).getString("id") }
                        nativeEntries = List(entries.length()) { index ->
                            val entry = entries.getJSONObject(index)
                            val component = android.content.ComponentName.unflattenFromString(nativeAppIds[index])
                            val icon = component?.let {
                                try { a.packageManager.getActivityIcon(it) }
                                catch (_: android.content.pm.PackageManager.NameNotFoundException) { null }
                            }
                            NativeAppsPanel.Entry(entry.getString("label"), icon)
                        }
                        renderNativeApps()
                    }
                }
                "nativeApps" -> if (nativeApps != null) {
                    nativeAppsState = m.getJSONObject("value")
                    renderNativeApps()
                }
                "launch" -> car.launch(m.getString("value"))
                "stock" -> stock()
            }
        } catch (e: Exception) { Log.w(TAG, "command $m: $e") }
    }

    private fun renderNativeApps() {
        val state = nativeAppsState ?: return
        nativeApps?.render(state.optBoolean("open"), state.optBoolean("day"), state.optBoolean("connected"),
            state.optBoolean("all"), nativeEntries)
    }

    private fun nativeAppsTap(action: String) {
        if (action.startsWith("launch:")) {
            val index = action.substringAfter(':').toIntOrNull() ?: return
            nativeAppIds.getOrNull(index)?.let(car::launch)
        } else {
            server.tell("nativeAppsTap", action)
        }
    }

    private fun place(v: JSONObject) {
        if (!v.getBoolean("on")) { auto.hide(); return }
        if (!auto.show(car.projection, v)) {
            server.tell("tap", "split")
            server.tell("toast", "Android Auto penceresi açılamadı.")
        }
    }

    /** SAIC's own home, as MG4Dash's maintenance mode gives it back. */
    private fun stock() = showStockHome(a)

    /** The Home key while home is shown. */
    override fun home() = server.tell("home", "")

    override fun openProjection() = server.tell("tap", "openAuto")

    override fun destroy() {
        main.removeCallbacksAndMessages(null)
        auto.hide()
        car.destroy()
        try { a.unregisterReceiver(screen) } catch (_: Exception) {}
        a.unregisterReceiver(link)
        web.releaseSession()?.close(); session = null
        server.stop()
    }

    companion object {
        private const val TAG = "Design"
        private const val LATE_MS = 60_000L
        private const val WAKE_MS = 60_000L
        private const val LINK_PERMISSION = "com.allgo.app.androidauto.permission.SESSION_STATE"
        private const val MAX_FAILURES = 3
        @SuppressLint("StaticFieldLeak") private var runtime: GeckoRuntime? = null

        /** One engine for the whole process. Nothing of it asks the network: no safe browsing lists, no reports. */
        private fun runtime(c: Context): GeckoRuntime = runtime ?: GeckoRuntime.create(c.applicationContext, GeckoRuntimeSettings.Builder()
            .consoleOutput(true).remoteDebuggingEnabled(false).aboutConfigEnabled(false).webManifest(false)
            .contentBlocking(ContentBlocking.Settings.Builder().safeBrowsing(ContentBlocking.SafeBrowsing.NONE).antiTracking(ContentBlocking.AntiTracking.NONE).build())
            .build()).also { runtime = it }
    }
}

/** Holds the projection surface off-screen until it has drawn at the requested size. */
@SuppressLint("ViewConstructor")
private class AutoField(
    private val a: AppCompatActivity,
    private val phone: () -> Boolean,
    private val tell: (String, String) -> Unit,
    private val captureBackdrop: () -> GeckoResult<Bitmap>,
    private val swap: () -> Unit,
) : FrameLayout(a) {
    private var app: View? = null
    private var shown: android.content.ComponentName? = null
    private var sessionEnded = false
    private val over = Over(a)
    private val drop = Runnable { app?.let { removeView(it) }; app = null; shown = null }
    private var want: JSONObject? = null
    private var open = false
    private var copyInFlight = false
    private var covered = 0L
    private val sample = Bitmap.createBitmap(48, 18, Bitmap.Config.ARGB_8888)
    private val look = Runnable { look() }

    init { addView(over, LayoutParams(-1, -1)) }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        val rect = want ?: return
        if (w > 0 && h > 0) post { if (want === rect) show(shown, rect) }
    }

    /** False when another app's screen cannot be shown inside this one. */
    fun show(target: android.content.ComponentName?, v: JSONObject): Boolean {
        removeCallbacks(drop)
        if (app == null || sessionEnded || (target != null && target != shown)) {
            app?.let { removeView(it) }
            sessionEnded = false
            app = if (BuildConfig.MOCK) View(a).apply { setBackgroundColor(Color.rgb(37, 60, 80)) }
                else target?.let {
                    val launch = Intent(Intent.ACTION_MAIN)
                        .putExtra("app.mg4dash.extra.PROJECTION_PANEL", true)
                        .putExtra("app.mg4dash.extra.PROJECTION_PANEL_FULL_WIDTH", width)
                        .putExtra("app.mg4dash.extra.PROJECTION_PANEL_FULL_HEIGHT", height)
                    // Leave the projection display's surface attached while its viewport changes.
                    // Recreating it drops the video sink even when only the side of the panel changes.
                    EmbeddedApp.create(a, it, launch)
                }
            shown = target
            val view = app ?: return false
            // Above the page's own surface; the window's other views stay above both
            (view as? ViewGroup)?.let { g -> (0 until g.childCount).map(g::getChildAt).filterIsInstance<SurfaceView>().forEach { it.setZOrderMediaOverlay(true) } }
            addView(view, 0)
        }
        val bounds = bounds(v)
        want = v
        val p = LayoutParams(bounds.width(), bounds.height()).apply { leftMargin = bounds.left }
        val now = app!!.layoutParams as? LayoutParams
        val moved = now == null || now.width != p.width || now.height != p.height || now.leftMargin != p.leftMargin
        if (moved) app!!.layoutParams = p
        if (open && !moved) { draw(); tell("auto", v.getString("key")); return true }
        if (moved || open) covered = android.os.SystemClock.uptimeMillis()
        open = false; over.hide(); place(app!!, false)
        removeCallbacks(look); postDelayed(look, FIRST_LOOK_MS)
        return true
    }

    private fun scale(): Float = minOf(width / 1920f, height / 720f)

    private fun bounds(v: JSONObject): android.graphics.Rect {
        if (v.getInt("w") == 1920) return android.graphics.Rect(0, 0, width, height)
        val k = scale()
        val x = v.getInt("x")
        return android.graphics.Rect((x * k).toInt(), 0, ((x + v.getInt("w")) * k).toInt(), (720 * k).toInt())
    }

    private fun draw() {
        val v = want ?: return
        val k = scale()
        // The embedded full-screen Activity receives touches before Gecko. Keep the restore
        // control in the native overlay so it can bring the launcher back over that Activity.
        val button = if (v.getInt("w") == 1920) "panel" else v.optString("bubble")
        over.show(RectF(bounds(v)), v.getBoolean("left"), v.getInt("round") * k, v.getBoolean("day"), v.optString("backdrop"), button, k)
    }

    /** Is there a picture yet? A surface without one gives nothing back, or one plain colour. */
    private fun look() {
        val v = want ?: return
        if (open) return
        val surface = (app as? ViewGroup)?.let { g -> (0 until g.childCount).map(g::getChildAt).filterIsInstance<SurfaceView>().firstOrNull() }
        if (surface == null && BuildConfig.MOCK && android.os.SystemClock.uptimeMillis() - covered >= CURTAIN_MS) { uncover(v.getString("key")); return }
        val again = { removeCallbacks(look); postDelayed(look, NEXT_LOOK_MS); Unit }
        if (surface == null || !surface.holder.surface.isValid || copyInFlight) { again(); return }
        val callbackHandler = handler ?: return
        try {
            copyInFlight = true
            android.view.PixelCopy.request(surface, sample, { result ->
                copyInFlight = false
                if (want !== v || open) return@request
                // The phone lays its screen out for the new size a moment after the first picture
                if (result == android.view.PixelCopy.SUCCESS && drawn()) postDelayed({ if (want === v && !open) uncover(v.getString("key")) }, SETTLE_MS) else again()
            }, callbackHandler)
        } catch (_: IllegalArgumentException) { copyInFlight = false; again() }
    }

    private fun drawn(): Boolean {
        var low = 255; var high = 0
        for (y in 0 until sample.height) for (x in 0 until sample.width) { val g = Color.green(sample.getPixel(x, y)); if (g < low) low = g; if (g > high) high = g }
        return high - low > 24
    }

    private fun uncover(key: String) {
        val v = want ?: return
        if (open || v.getString("key") != key) return
        open = true
        draw(); app?.let { place(it, true) }
        tell("auto", key)
    }

    /** Its surface goes out of sight but stays: the app inside keeps running at its size. */
    fun hide() {
        want = null; open = false; removeCallbacks(look)
        over.hide()
        app?.let { place(it, false) }
        if (shown?.packageName == Apps.ANDROID_AUTO.packageName && (sessionEnded || !phone())) {
            removeCallbacks(drop)
            postDelayed(drop, 3_000)
        }
    }

    fun sessionLost() {
        if (shown?.packageName != Apps.ANDROID_AUTO.packageName) return
        // Link finishes its projection Activity on disconnect, even if we already put it away.
        sessionEnded = true
        hide()
    }

    private fun place(v: View, on: Boolean) {
        val x = if (on) 0f else EmbeddedApp.AWAY_PX
        val moved = v.translationX != x
        v.translationX = x
        EmbeddedApp.surfaceShown(v, on)
        if (moved && !BuildConfig.MOCK) EmbeddedApp.updateTouchLocation(v)
    }

    private inner class Over(c: Context) : View(c) {
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        private val field = RectF(); private var left = false; private var round = 0f; private var day = false; private var scene = ""; private var bubble = ""; private var k = 1f
        private var on = false
        private var pressed = false
        private var dragging = false
        private val corners = Path(); private val button = RectF(); private val grip = RectF()
        private var backdrop: Shader? = null
        private var captureGeneration = 0
        private val capture = Runnable {
            val generation = captureGeneration
            captureBackdrop().accept({ bitmap ->
                if (bitmap != null && on && captureGeneration == generation) {
                    backdrop = BitmapShader(bitmap, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
                    invalidate()
                }
            }, { Log.w("Design", "projection corner backdrop: ${it?.message}") })
        }

        fun show(r: RectF, left: Boolean, round: Float, day: Boolean, scene: String, bubble: String, k: Float) {
            val backgroundChanged = !on || field != r || left != this.left || day != this.day || scene != this.scene || round != this.round
            on = true; field.set(r); this.left = left; this.round = round; this.day = day; this.scene = scene; this.bubble = bubble; this.k = k
            if (backgroundChanged) {
                captureGeneration++
                removeCallbacks(capture)
                backdrop = null
                // Gecko paints behind the separate ActivityView surface. Use its actual pixels on
                // the corners so the active skin and the music backdrop continue through the edge.
                if (round > 0f) postDelayed(capture, 720L)
            }
            val inner = if (left) r.right else r.left; val way = if (left) -1 else 1
            corners.reset()
            for (top in listOf(true, false)) {
                val y = if (top) r.top else r.bottom; val down = if (top) 1 else -1
                corners.moveTo(inner, y); corners.lineTo(inner + way * round, y)
                corners.cubicTo(inner + way * round * 0.448f, y, inner, y + down * round * 0.448f, inner, y + down * round); corners.close()
            }
            val middle = if (left) r.right + 12 * k else r.left - 12 * k; val x = (middle - 50 * k).coerceIn(12 * k, 1808 * k)
            grip.set(middle - 12 * k, 220 * k, middle + 12 * k, 500 * k)
            if (bubble == "panel") {
                button.set(r.right - 88 * k, r.centerY() - 44 * k, r.right, r.centerY() + 44 * k)
            } else {
                button.set(x, 310 * k, x + 100 * k, 410 * k)
            }
            invalidate()
        }

        fun hide() {
            on = false; pressed = false; dragging = false; bubble = ""
            captureGeneration++
            removeCallbacks(capture)
            backdrop = null
            invalidate()
        }

        override fun onDraw(c: Canvas) {
            if (!on) return
            paint.style = Paint.Style.FILL
            paint.color = if (day) 0xFFE3E3E3.toInt() else 0xFF101010.toInt()
            paint.shader = backdrop
            c.drawPath(corners, paint)
            paint.shader = null
            if (bubble.isEmpty()) return
            val restore = bubble == "panel"
            paint.color = if (restore) 0x99252B33.toInt() else if (day) 0xFF171717.toInt() else 0xFFF1F1F1.toInt()
            c.drawCircle(button.centerX(), button.centerY(), (if (restore) 26 else 50) * k, paint)
            paint.color = if (!restore && !day) 0xFF171717.toInt() else 0xEEF7F7F7.toInt()
            paint.style = Paint.Style.STROKE; paint.strokeWidth = 2f; paint.strokeCap = Paint.Cap.ROUND; paint.strokeJoin = Paint.Join.ROUND
            val icon = (if (restore) 28 else 40) * k
            c.save(); c.translate(button.centerX() - icon / 2, button.centerY() - icon / 2); c.scale(icon / 24, icon / 24)
            c.drawPath(if (bubble == "swap") SWAP else PANEL, paint)
            c.restore()
        }

        @SuppressLint("ClickableViewAccessibility")
        override fun onTouchEvent(e: MotionEvent): Boolean {
            if (e.actionMasked == MotionEvent.ACTION_DOWN) {
                pressed = on && bubble.isNotEmpty() && button.contains(e.x, e.y)
                dragging = !pressed && on && round > 0f && grip.contains(e.x, e.y)
                if (dragging) tell("dividerDrag", "down ${e.x / k}")
                return pressed || dragging
            }
            if (dragging) {
                val phase = when (e.actionMasked) {
                    MotionEvent.ACTION_MOVE -> "move"
                    MotionEvent.ACTION_UP -> "up"
                    MotionEvent.ACTION_CANCEL, MotionEvent.ACTION_POINTER_DOWN -> "cancel"
                    else -> return true
                }
                tell("dividerDrag", "$phase ${e.x / k}")
                if (phase != "move") dragging = false
                return true
            }
            if (!pressed) return false
            if (e.actionMasked == MotionEvent.ACTION_UP) {
                pressed = false
                if (button.contains(e.x, e.y)) swap()
            } else if (e.actionMasked == MotionEvent.ACTION_CANCEL) {
                pressed = false
            }
            return true
        }
    }

    private companion object {
        const val FIRST_LOOK_MS = 120L
        const val NEXT_LOOK_MS = 150L
        const val SETTLE_MS = 230L
        /** The stand-in has no picture to wait for: its curtain stays this long, about as long as a phone takes. */
        const val CURTAIN_MS = 700L
        // Lucide's arrow-left-right and columns-2, as on the page
        val SWAP: Path = androidx.core.graphics.PathParser.createPathFromPathData("M8 3 4 7l4 4M4 7h16M16 21l4-4-4-4M20 17H4")
        val PANEL: Path = androidx.core.graphics.PathParser.createPathFromPathData("M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM12 3v18")
    }
}
