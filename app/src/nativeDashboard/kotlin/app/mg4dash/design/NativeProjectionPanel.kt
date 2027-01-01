package app.mg4dash.design

import android.animation.ValueAnimator
import android.content.ComponentName
import android.content.Intent
import android.graphics.Color
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.os.SystemClock
import android.view.PixelCopy
import android.view.MotionEvent
import android.view.SurfaceView
import android.view.View
import android.view.ViewGroup
import android.view.animation.PathInterpolator
import android.widget.FrameLayout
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
            val wide = visualWidth()
            if ((!revealed && !dragged) || wide <= 0f) return
            val gap = visualGap(wide)
            val inner = if (dashboardOnLeft) wide + gap else 1920f - wide - gap
            val direction = if (dashboardOnLeft) 1f else -1f
            val radius = minOf(32f, wide / 4f)
            path.reset()
            for (top in 0..1) {
                val y = if (top == 0) 0f else 720f
                val down = if (top == 0) 1f else -1f
                path.moveTo(inner, y)
                path.lineTo(inner + direction * radius, y)
                path.cubicTo(inner + direction * radius * 0.448f, y, inner, y + down * radius * 0.448f, inner, y + down * radius)
                path.close()
            }
            // Paint the seam and corner cutouts with the same background as the panel.
            val dashboard = adjacent.getChildAt(0) as? NativeProjectionDashboard ?: return
            canvas.save()
            val sideWidth = wide.coerceIn(NARROW.toFloat(), WIDEST.toFloat())
            val seamLeft = if (dashboardOnLeft) wide else inner
            canvas.clipRect(seamLeft, 0f, seamLeft + gap, 720f)
            canvas.translate(if (dashboardOnLeft) 0f else 1920f - sideWidth, 0f)
            dashboard.drawBackdrop(canvas)
            canvas.restore()
            canvas.save()
            canvas.clipPath(path)
            canvas.translate(if (dashboardOnLeft) 0f else 1920f - sideWidth, 0f)
            dashboard.drawBackdrop(canvas)
            canvas.restore()
        }
    }
    private val look = Runnable { lookForFrame(generation) }
    // As in the web design, width and left describe the dashboard region, not projection.
    private var panelWidth = WIDEST
    private var previewWide: Float? = null
    private fun visualWidth() = previewWide ?: panelWidth.toFloat()
    private fun visualGap(wide: Float) = GAP * (wide / NARROW).coerceIn(0f, 1f)
    private fun dragTarget(raw: Float): Float = when {
        raw < 70f -> 0f
        raw > 1850f -> 1900f
        raw < NARROW -> NARROW - (NARROW - raw) * .22f
        raw > WIDEST -> WIDEST + (raw - WIDEST) * .22f
        else -> raw
    }
    private var splitWidth = WIDEST
    private var dashboardOnLeft = false
    private var appearanceDay = false
    private var appearancePlugged = false
    private var appearancePixel = false
    fun setAppearance(day: Boolean, plugged: Boolean, pixel: Boolean) {
        if (appearanceDay != day || appearancePlugged != plugged || appearancePixel != pixel) {
            appearanceDay = day
            appearancePlugged = plugged
            appearancePixel = pixel
            grip.invalidate()
            corners.invalidate()
        }
    }
    fun invalidateBackdrop() { corners.invalidate() }
    private var bubbleVisible = false
        set(visible) {
            if (field == visible) return
            field = visible
            bubbleChangedAt = SystemClock.uptimeMillis()
            grip.invalidate()
        }
    private var bubbleChangedAt = 0L
    private val bubbleIn = PathInterpolator(.3f, 1.5f, .5f, 1f)
    private val bubbleOut = PathInterpolator(.25f, .1f, .25f, 1f)
    private val dismissBubble = Runnable { bubbleVisible = false; grip.invalidate() }
    private fun bubbleCenter(): Float {
        val wide = visualWidth()
        val gap = visualGap(wide)
        val middle = (if (dashboardOnLeft) wide + gap / 2 else 1920f - wide - gap / 2).coerceIn(14f, 1906f)
        return 100f + middle.coerceIn(62f, 1858f) - middle
    }
    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        if (event.actionMasked == MotionEvent.ACTION_DOWN && bubbleVisible) {
            val loc = grip.layoutParams as LayoutParams
            val localX = event.x - loc.leftMargin
            val localY = event.y - loc.topMargin
            val center = bubbleCenter()
            if (localX !in (center - 50f)..(center + 50f) || localY !in 90f..190f) {
                bubbleVisible = false; removeCallbacks(dismissBubble); grip.invalidate()
            }
        }
        return super.dispatchTouchEvent(event)
    }
    private val grip = object : View(activity) {
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        override fun dispatchTouchEvent(event: MotionEvent): Boolean {
            if (event.actionMasked == MotionEvent.ACTION_DOWN) {
                if (bubbleVisible) {
                    val center = bubbleCenter()
                    if (event.x !in (center - 50f)..(center + 50f) || event.y !in 90f..190f) return false
                } else {
                    val min = if (appearancePlugged && dashboardOnLeft) 82f else 60f
                    val max = if (appearancePlugged && !dashboardOnLeft) 118f else 140f
                    if (event.x < min || event.x > max) return false
                }
            }
            return super.dispatchTouchEvent(event)
        }
        override fun onDraw(canvas: Canvas) {
            val duration = if (bubbleVisible) 450f else 220f
            val elapsed = if (ValueAnimator.areAnimatorsEnabled()) SystemClock.uptimeMillis() - bubbleChangedAt else Long.MAX_VALUE
            val fraction = (elapsed / duration).coerceIn(0f, 1f)
            if (!bubbleVisible) {
                paint.color = if (dragged) 0xff53565b.toInt() else 0xbf53565b.toInt()
                val half = if (dragged) 6f else 4f
                val height = if (dragged) 75f else 60f
                canvas.drawRoundRect(100f - half, 140f - height, 100f + half, 140f + height, half, half, paint)
            }
            if (bubbleVisible || fraction < 1f) {
                val center = bubbleCenter()
                val progress = if (bubbleVisible) bubbleIn.getInterpolation(fraction) else 1f - bubbleOut.getInterpolation(fraction)
                val alpha = if (bubbleVisible) (elapsed / 200f).coerceIn(0f, 1f) else 1f - (elapsed / 160f).coerceIn(0f, 1f)
                val scale = .4f + .6f * progress
                canvas.save()
                canvas.scale(scale, scale, center, 140f)
                paint.color = if (appearancePixel) NativePixelLook.color(appearanceDay, NativePixelLook.Role.ON)
                              else if (appearanceDay) 0xff171717.toInt() else 0xfff1f1f1.toInt()
                paint.alpha = (255 * alpha).roundToInt()
                if (appearancePixel) canvas.drawRect(center - 50f, 90f, center + 50f, 190f, paint)
                else canvas.drawCircle(center, 140f, 50f, paint)
                paint.color = if (appearancePixel) NativePixelLook.color(appearanceDay, NativePixelLook.Role.ON_INK)
                              else if (appearanceDay) 0xfff7f7f7.toInt() else 0xff171717.toInt()
                paint.alpha = (255 * alpha).roundToInt()
                paint.style = Paint.Style.STROKE; paint.strokeWidth = 2f; paint.strokeCap = Paint.Cap.ROUND; paint.strokeJoin = Paint.Join.ROUND
                canvas.save(); canvas.translate(center - 20f, 120f); canvas.scale(40f / 24f, 40f / 24f)
                canvas.drawPath(if (panelWidth == 0) PANEL_ICON else SWAP_ICON, paint)
                canvas.restore()
                canvas.restore()
                paint.style = Paint.Style.FILL
                if (fraction < 1f && isShown) postInvalidateOnAnimation()
            }
        }
    }.apply { contentDescription = "Paneli boyutlandır veya yer değiştir"; isClickable = true; isFocusable = true }
    private var downX = 0f
    private var startWidth = 0
    private var dragged = false
    private var gestureActive = false

    init {
        clipChildren = false
        val saved = runCatching { prefs.designAutoLayout?.let(::JSONObject) }.getOrNull()
        if (saved != null && saved.has("width") && saved.has("splitWidth") && saved.has("left")) {
            val w = saved.optInt("width", WIDEST)
            panelWidth = if (w == 0) 0 else w.coerceIn(NARROW, WIDEST)
            splitWidth = saved.optInt("splitWidth", WIDEST).coerceIn(NARROW, WIDEST)
            // Gecko's "left" refers to the projection surface, opposite the dashboard.
            dashboardOnLeft = !saved.optBoolean("left", true)
        }
        addView(adjacent)
        addView(curtain)
        addView(corners, LayoutParams(1920, 720))
        addView(grip)
        grip.setOnTouchListener { _, event ->
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    downX = event.rawX; startWidth = panelWidth; dragged = false; gestureActive = true; true
                }
                MotionEvent.ACTION_MOVE -> {
                    if (!gestureActive) return@setOnTouchListener true
                    val delta = (event.rawX - downX) / screenScale() * if (dashboardOnLeft) 1 else -1
                    if (abs(delta) > 10 && !dragged) {
                        dragged = true; bubbleVisible = false; removeCallbacks(dismissBubble)
                        generation++; removeCallbacks(look); revealed = false
                        placeSurface(false)
                        curtain.setBackgroundColor(if (BuildConfig.MOCK) 0xff253c50.toInt() else if (appearanceDay) 0xffe3e3e3.toInt() else 0xff101010.toInt())
                        curtain.visibility = View.VISIBLE
                    }
                    if (dragged) {
                        previewWide = dragTarget(startWidth + delta)
                        layoutPreview()
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (!gestureActive) return@setOnTouchListener true
                    gestureActive = false
                    if (dragged) {
                        val delta = (event.rawX - downX) / screenScale() * if (dashboardOnLeft) 1 else -1
                        val target = dragTarget(startWidth + delta)
                        val location = IntArray(2).also { getLocationOnScreen(it) }
                        val pointer = (event.rawX - location[0]) / screenScale()
                        if ((dashboardOnLeft && pointer >= 1850f) || (!dashboardOnLeft && pointer <= 70f)) {
                            hide(); onClose(); return@setOnTouchListener true
                        }
                        panelWidth = if (target == 0f) 0 else target.roundToInt().coerceIn(NARROW, WIDEST)
                        if (panelWidth > 0) splitWidth = panelWidth
                        previewWide = null; dragged = false; save(); layoutPanel(); beginTransition()
                    } else if (bubbleVisible) {
                        bubbleVisible = false; removeCallbacks(dismissBubble)
                        if (panelWidth == 0) panelWidth = splitWidth else dashboardOnLeft = !dashboardOnLeft
                        save(); layoutPanel(); beginTransition()
                    } else {
                        bubbleVisible = true; removeCallbacks(dismissBubble); postDelayed(dismissBubble, 4000); grip.invalidate()
                    }
                    true
                }
                MotionEvent.ACTION_CANCEL, MotionEvent.ACTION_POINTER_DOWN -> {
                    if (!gestureActive) return@setOnTouchListener true
                    gestureActive = false
                    previewWide = null
                    if (dragged) { dragged = false; layoutPanel(); beginTransition() } else grip.invalidate()
                    true
                }
                else -> true
            }
        }
        grip.visibility = View.GONE; adjacent.visibility = View.GONE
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
        prefs.designAutoLayout = JSONObject().put("width", panelWidth).put("splitWidth", splitWidth).put("left", !dashboardOnLeft).toString()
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
        open = true; grip.visibility = View.VISIBLE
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
        app?.let { view ->
            place(view, projectionX, projectionWidth)
            if (!BuildConfig.MOCK) view.post { EmbeddedApp.updateTouchLocation(view) }
        }
        place(curtain, projectionX, projectionWidth)
        corners.invalidate()
        layoutPreview()
    }
    private fun layoutPreview() {
        val wide = visualWidth()
        val gap = visualGap(wide)
        val sideWidth = wide.coerceIn(NARROW.toFloat(), WIDEST.toFloat()).roundToInt()
        val adjacentX = if (dashboardOnLeft) 0 else 1920 - sideWidth
        place(adjacent, adjacentX, sideWidth)
        adjacent.visibility = if (wide == 0f) View.GONE else View.VISIBLE
        adjacent.alpha = ((wide - 170f) / 150f).coerceIn(0f, 1f)
        val middle = (if (dashboardOnLeft) wide + gap / 2 else 1920f - wide - gap / 2).coerceIn(14f, 1906f)
        grip.layoutParams = LayoutParams(200, 280).apply { leftMargin = (middle - 100).roundToInt(); topMargin = 220 }
        if (dragged) {
            val projectionWidth = maxOf(720f, 1920f - wide - gap).roundToInt()
            val projectionX = if (dashboardOnLeft) (wide + gap).roundToInt() else (1920f - wide - gap - projectionWidth).roundToInt()
            place(curtain, projectionX, projectionWidth)
        }
        grip.invalidate(); corners.invalidate()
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
        curtain.setBackgroundColor(if (BuildConfig.MOCK) 0xff253c50.toInt() else if (appearanceDay) 0xffe3e3e3.toInt() else 0xff101010.toInt())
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
        dragged = false; gestureActive = false; previewWide = null; bubbleVisible = false; removeCallbacks(dismissBubble)
        generation++
        revealed = false
        removeCallbacks(look)
        curtain.visibility = View.GONE
        corners.invalidate()
        placeSurface(false)
        grip.visibility = View.GONE; adjacent.visibility = View.GONE
    }

    fun sessionLost() {
        hide()
        app?.let(::removeView)
        app = null
        target = null
    }
    companion object {
        private val SWAP_ICON = androidx.core.graphics.PathParser.createPathFromPathData("M8 3 4 7l4 4M4 7h16M16 21l4-4-4-4M20 17H4")
        private val PANEL_ICON = androidx.core.graphics.PathParser.createPathFromPathData("M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM12 3v18")
        private const val NARROW = 340
        private const val GAP = 24
        private const val WIDEST = 1920 - GAP - 720
        private const val FIRST_LOOK_MS = 120L; private const val NEXT_LOOK_MS = 150L
        private const val SETTLE_MS = 230L; private const val MOCK_CURTAIN_MS = 700L
        private const val FRAME_TIMEOUT_MS = 5000L
    }
}
