package app.mg4dash.design

import android.content.ComponentName
import android.content.Intent
import android.graphics.Color
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.os.SystemClock
import android.view.PixelCopy
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.MotionEvent
import android.view.SurfaceView
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import app.mg4dash.BuildConfig
import app.mg4dash.system.Prefs
import app.mg4dash.ui.EmbeddedApp
import org.json.JSONObject
import kotlin.math.abs
import kotlin.math.roundToInt

/** A projection view plus one adjacent dashboard region, in 1920 x 720 stage coordinates. */
internal class NativeProjectionPanel(private val activity: AppCompatActivity, private val onClose: () -> Unit) : FrameLayout(activity) {
    /** Place a dashboard view here; its bounds change whenever the divider moves. */
    val adjacent = FrameLayout(activity)
    private val prefs = Prefs(activity)
    private var app: View? = null
    private var target: ComponentName? = null
    private var open = false
    private var revealed = false
    private var generation = 0
    private var copyInFlight = false
    private var coveredAt = 0L
    private val sample = Bitmap.createBitmap(48, 18, Bitmap.Config.ARGB_8888)
    private val curtain = View(activity).apply { setBackgroundColor(0xff101010.toInt()); visibility = View.GONE }
    private val corners = object : View(activity) {
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xff101010.toInt() }
        private val path = Path()
        override fun onDraw(canvas: Canvas) {
            if (!revealed || panelWidth == 0) return
            val inner = if (dashboardOnLeft) panelWidth + GAP.toFloat() else 1920f - panelWidth - GAP
            val direction = if (dashboardOnLeft) 1f else -1f
            val radius = 32f
            path.reset()
            for (top in 0..1) {
                val y = if (top == 0) 0f else 720f
                val down = if (top == 0) 1f else -1f
                path.moveTo(inner, y)
                path.lineTo(inner + direction * radius, y)
                path.cubicTo(inner + direction * radius * 0.448f, y, inner, y + down * radius * 0.448f, inner, y + down * radius)
                path.close()
            }
            canvas.drawPath(path, paint)
        }
    }
    private val look = Runnable { lookForFrame(generation) }
    // As in the web design, width and left describe the dashboard region, not projection.
    private var panelWidth = 640
    private var splitWidth = 640
    private var dashboardOnLeft = true
    private val grip = TextView(activity).apply {
        text = "⋮"; textSize = 32f; gravity = Gravity.CENTER; setTextColor(Color.WHITE)
        background = GradientDrawable().apply { setColor(0xff333333.toInt()); cornerRadius = 22f }
        contentDescription = "Panelin yerini değiştir; sürükleyerek boyutlandır"
        isClickable = true; isFocusable = true
    }
    private val close = TextView(activity).apply {
        text = "×"; textSize = 32f; gravity = Gravity.CENTER; setTextColor(Color.WHITE)
        background = GradientDrawable().apply { setColor(0xaa252b33.toInt()); cornerRadius = 44f }
        contentDescription = "Android Auto görünümünü kapat"
        isClickable = true; isFocusable = true; setOnClickListener { hide(); onClose() }
    }
    private var downX = 0f
    private var startWidth = 0
    private var dragged = false

    init {
        clipChildren = false
        val saved = runCatching { prefs.designAutoLayout?.let(::JSONObject) }.getOrNull()
        if (saved != null && saved.has("width") && saved.has("splitWidth") && saved.has("left")) {
            val w = saved.optInt("width", WIDEST)
            panelWidth = if (w == 0) 0 else w.coerceIn(NARROW, WIDEST)
            splitWidth = saved.optInt("splitWidth", WIDEST).coerceIn(NARROW, WIDEST)
            dashboardOnLeft = saved.optBoolean("left", true)
        }
        addView(adjacent)
        addView(curtain)
        addView(corners, LayoutParams(1920, 720))
        addView(grip)
        addView(close)
        grip.setOnTouchListener { _, event ->
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> { downX = event.rawX; startWidth = panelWidth; dragged = false; true }
                MotionEvent.ACTION_MOVE -> {
                    val scale = screenScale()
                    val delta = (event.rawX - downX) / scale * if (dashboardOnLeft) 1 else -1
                    if (abs(delta) > 8) dragged = true
                    if (dragged) {
                        val proposed = startWidth + delta.roundToInt()
                        panelWidth = if (proposed < NARROW / 2) 0 else proposed.coerceIn(NARROW, WIDEST)
                        // Resize only on release: ActivityView moving can interrupt captured touch.
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (dragged) {
                        if (panelWidth > 0) splitWidth = panelWidth
                    } else if (panelWidth == 0) panelWidth = splitWidth else dashboardOnLeft = !dashboardOnLeft
                    save(); layoutPanel(); beginTransition(); true
                }
                MotionEvent.ACTION_CANCEL -> { panelWidth = startWidth; layoutPanel(); true }
                else -> false
            }
        }
        grip.visibility = View.GONE; close.visibility = View.GONE; adjacent.visibility = View.GONE
    }
    private fun screenScale(): Float {
        var scale = scaleX
        var container = parent as? View
        while (container != null) {
            scale *= container.scaleX
            container = container.parent as? View
        }
        return abs(scale).takeIf { it > 0f } ?: 1f
    }
    private fun save() {
        prefs.designAutoLayout = JSONObject().put("width", panelWidth).put("splitWidth", splitWidth).put("left", dashboardOnLeft).toString()
    }
    /** Returns false if this firmware cannot create an ActivityView. */
    fun show(component: ComponentName): Boolean {
        if (app == null || target != component) {
            app?.let { removeView(it) }; app = null; target = null
            val launch = Intent(Intent.ACTION_MAIN)
                .putExtra("app.mg4dash.extra.PROJECTION_PANEL", true)
                .putExtra("app.mg4dash.extra.PROJECTION_PANEL_FULL_WIDTH", 1920)
                .putExtra("app.mg4dash.extra.PROJECTION_PANEL_FULL_HEIGHT", 720)
            val view = if (BuildConfig.MOCK) View(activity).apply { setBackgroundColor(0xff253c50.toInt()) }
                else EmbeddedApp.create(activity, component, launch) ?: return false
            (view as? ViewGroup)?.let { group ->
                (0 until group.childCount).map(group::getChildAt).filterIsInstance<SurfaceView>().forEach { it.setZOrderMediaOverlay(true) }
            }
            app = view; target = component
            addView(view, 0)
        }
        open = true; grip.visibility = View.VISIBLE; close.visibility = View.VISIBLE
        layoutPanel()
        beginTransition()
        return true
    }
    private fun place(view: View, x: Int, w: Int) {
        view.layoutParams = LayoutParams(w, 720).apply { leftMargin = x }
    }
    private fun layoutPanel() {
        if (!open) return
        val gap = if (panelWidth == 0) 0 else GAP
        val projectionWidth = 1920 - panelWidth - gap
        val projectionX = if (dashboardOnLeft) panelWidth + gap else 0
        val adjacentX = if (dashboardOnLeft) 0 else 1920 - panelWidth
        app?.let { view ->
            place(view, projectionX, projectionWidth)
            if (!BuildConfig.MOCK) view.post { EmbeddedApp.updateTouchLocation(view) }
        }
        place(curtain, projectionX, projectionWidth)
        corners.invalidate()
        place(adjacent, adjacentX, panelWidth)
        adjacent.visibility = if (panelWidth == 0) View.GONE else View.VISIBLE
        val middle = if (dashboardOnLeft) panelWidth + gap / 2 else 1920 - panelWidth - gap / 2
        grip.layoutParams = LayoutParams(48, 112).apply { leftMargin = (middle - 24).coerceIn(0, 1872); topMargin = 304 }
        close.layoutParams = LayoutParams(72, 72).apply { leftMargin = (projectionX + projectionWidth - 84).coerceAtLeast(0); topMargin = 20 }
    }
    private fun placeSurface(on: Boolean) {
        app?.let { view ->
            view.translationX = if (on) 0f else EmbeddedApp.AWAY_PX
            EmbeddedApp.surfaceShown(view, on)
            if (!BuildConfig.MOCK) EmbeddedApp.updateTouchLocation(view)
        }
    }

    private fun beginTransition() {
        if (!open) return
        generation++
        revealed = false
        coveredAt = SystemClock.uptimeMillis()
        curtain.visibility = View.VISIBLE
        corners.invalidate()
        placeSurface(false)
        removeCallbacks(look)
        postDelayed(look, FIRST_LOOK_MS)
        val token = generation
        postDelayed({ reveal(token) }, FRAME_TIMEOUT_MS)
    }

    private fun lookForFrame(token: Int) {
        if (!open || revealed || token != generation) return
        val elapsed = SystemClock.uptimeMillis() - coveredAt
        if (elapsed >= FRAME_TIMEOUT_MS || (BuildConfig.MOCK && elapsed >= MOCK_CURTAIN_MS)) {
            reveal(token)
            return
        }
        val group = app as? ViewGroup
        var surface: SurfaceView? = null
        if (group != null) for (i in 0 until group.childCount) {
            val child = group.getChildAt(i)
            if (child is SurfaceView) { surface = child; break }
        }
        val callbackHandler = handler
        if (surface == null || !surface.holder.surface.isValid || copyInFlight || callbackHandler == null) {
            postDelayed(look, NEXT_LOOK_MS)
            return
        }
        try {
            copyInFlight = true
            PixelCopy.request(surface, sample, { result ->
                copyInFlight = false
                if (token != generation || !open || revealed) return@request
                var low = 255
                var high = 0
                if (result == PixelCopy.SUCCESS) {
                    for (y in 0 until sample.height) for (x in 0 until sample.width) {
                        val green = Color.green(sample.getPixel(x, y))
                        if (green < low) low = green
                        if (green > high) high = green
                    }
                }
                if (high - low > 24) postDelayed({ reveal(token) }, SETTLE_MS)
                else postDelayed(look, NEXT_LOOK_MS)
            }, callbackHandler)
        } catch (_: IllegalArgumentException) {
            copyInFlight = false
            postDelayed(look, NEXT_LOOK_MS)
        }
    }

    private fun reveal(token: Int) {
        if (!open || token != generation || revealed) return
        revealed = true
        curtain.visibility = View.GONE
        corners.invalidate()
        placeSurface(true)
    }

    /** Keep the embedded surface attached and move it off screen, like AutoField. */
    fun hide() {
        open = false
        generation++
        revealed = false
        removeCallbacks(look)
        curtain.visibility = View.GONE
        corners.invalidate()
        placeSurface(false)
        grip.visibility = View.GONE; close.visibility = View.GONE; adjacent.visibility = View.GONE
    }

    fun sessionLost() {
        hide()
        app?.let(::removeView)
        app = null
        target = null
    }
    companion object {
        private const val NARROW = 340; private const val WIDEST = 1156; private const val GAP = 24
        private const val FIRST_LOOK_MS = 120L; private const val NEXT_LOOK_MS = 150L
        private const val SETTLE_MS = 230L; private const val MOCK_CURTAIN_MS = 700L
        private const val FRAME_TIMEOUT_MS = 5000L
    }
}
