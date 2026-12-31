package app.mg4dash.design

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import androidx.core.graphics.PathParser
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.StateListDrawable
import android.text.TextUtils
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.ScrollView
import android.widget.TextView
import app.mg4dash.R
import kotlin.math.abs
import kotlin.math.min
import kotlin.math.roundToInt

/** Native counterpart of the design's apps page. Coordinates use the 1920 × 720 design stage. */
internal class NativeAppsPanel(context: Context, private val dispatch: (String) -> Unit) : FrameLayout(context) {
    data class Entry(val label: String, val icon: Drawable?)
    private val stage = FrameLayout(context)
    private var day = false
    private var pixel = false
    private var connected = false
    private var all = false
    private var entries: List<Entry> = emptyList()
    private var stageScale = 1f
    private var stageLeft = 0f
    private var stageTop = 0f
    private var touchX = 0f
    private var touchY = 0f
    private var swiping = false
    private val regular by lazy { resources.getFont(R.font.barlow_500) }
    private val semibold by lazy { resources.getFont(R.font.barlow_600) }
    private val labels = listOf("Android Auto", "Radyo", "Müzik", "Telefon", "360° kamera", "MG4 Control", "Navigasyon", "Dosyalar", "Ayarlar", "Park yardımı", "Yolculuklar", "Kılavuz", "Sesli komut", "Orijinal MG ekranı")
    private val actions = listOf("split", "src:radio", "music", "none:Telefon", "none:360° kamera", "none:MG4 Control", "none:Navigasyon", "none:Dosyalar", "page:settings", "none:Park yardımı", "none:Yolculuklar", "none:Kılavuz", "none:Sesli komut", "stock")
    private val ink get() = Color.parseColor(if (day) "#121212" else "#f3f3f3")
    private val fill get() = Color.parseColor(if (day) "#ffffff" else "#222222")
    private val on get() = Color.parseColor(if (day) "#171717" else "#f1f1f1")
    private val onInk get() = Color.parseColor(if (day) "#f7f7f7" else "#171717")

    init {
        clipChildren = false
        addView(stage, LayoutParams(1800, 720))
        stage.isClickable = true
        stage.pivotX = 0f
        stage.pivotY = 0f
        visibility = GONE
    }

    fun render(open: Boolean, day: Boolean, connected: Boolean, all: Boolean, installed: List<Entry>, pixel: Boolean = false) {
        visibility = if (open) VISIBLE else GONE
        if (!open) return
        if (stage.childCount != 0 && this.day == day && this.connected == connected && this.all == all && entries == installed && this.pixel == pixel) return
        this.day = day
        this.connected = connected
        this.all = all
        this.pixel = pixel
        this.entries = installed.toList()
        buildPanel()
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        stageScale = min(w / 1920f, h / 720f)
        stageLeft = (w - 1920f * stageScale) / 2f + 120f * stageScale
        stageTop = (h - 720f * stageScale) / 2f
        stage.scaleX = stageScale
        stage.scaleY = stageScale
        stage.translationX = stageLeft
        stage.translationY = stageTop
    }

    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        if (event.actionMasked == MotionEvent.ACTION_DOWN) {
            if (event.x < stageLeft || event.x >= stageLeft + 1800 * stageScale || event.y < stageTop || event.y >= stageTop + 720 * stageScale) return false
            touchX = event.x
            touchY = event.y
            swiping = false
        }
        if (event.actionMasked == MotionEvent.ACTION_MOVE && !swiping && abs(event.x - touchX) > 60 * stageScale && abs(event.x - touchX) > 1.5f * abs(event.y - touchY)) {
            swiping = true
            val cancel = MotionEvent.obtain(event)
            cancel.action = MotionEvent.ACTION_CANCEL
            super.dispatchTouchEvent(cancel)
            cancel.recycle()
        }
        if (swiping) {
            if (event.actionMasked == MotionEvent.ACTION_UP) dispatch(if (all) "appTab:pinned" else "appTab:all")
            return true
        }
        return super.dispatchTouchEvent(event)
    }

    private fun place(parent: FrameLayout, view: View, x: Int, y: Int, w: Int, h: Int) {
        parent.addView(view, LayoutParams(w, h).apply { leftMargin = x; topMargin = y })
    }
    private fun shape(color: Int, radius: Float) = GradientDrawable().apply { setColor(color); cornerRadius = if (pixel) 0f else radius }
    private fun interactive(color: Int, radius: Float): Drawable = StateListDrawable().apply {
        addState(intArrayOf(android.R.attr.state_pressed), shape(if (day) 0xffcccccc.toInt() else 0xff444444.toInt(), radius))
        addState(intArrayOf(android.R.attr.state_focused), shape(if (day) 0xffcccccc.toInt() else 0xff555555.toInt(), radius))
        addState(intArrayOf(), shape(color, radius))
    }
    private fun text(value: String, size: Float, color: Int = ink, bold: Boolean = false) = TextView(context).apply {
        this.text = value
        setTextColor(color)
        setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, size)
        typeface = if (bold) semibold else regular
        gravity = Gravity.CENTER
        includeFontPadding = false
    }
    private fun buildPanel() {
        stage.removeAllViews()
        stage.setBackgroundColor(Color.parseColor(if (pixel) {
            if (day) "#cfd5e1" else "#0d0e14"
        } else if (day) "#e3e3e3" else "#101010"))
        place(stage, text("Uygulamalar", 34f, bold = true).apply { gravity = Gravity.CENTER_VERTICAL or Gravity.LEFT }, 64, 48, 500, 76)
        listOf("Kısayollar", "Tümü").forEachIndexed { index, label ->
            val selected = (index == 1) == all
            val tab = text(label, 24f, if (selected) onInk else ink).apply {
                background = interactive(if (selected) on else fill, 24f)
                isFocusable = true
                contentDescription = label
                isSelected = selected
                setOnClickListener { dispatch(if (index == 0) "appTab:pinned" else "appTab:all") }
            }
            place(stage, tab, 1368 + 188 * index, 48, 180, 76)
        }
        val scroll = ScrollView(context).apply { isFillViewport = true; isVerticalScrollBarEnabled = false; overScrollMode = View.OVER_SCROLL_NEVER }
        val grid = FrameLayout(context)
        val count = if (all) entries.size else labels.size
        val rowHeight = if (all) 208 else 248
        val rows = (count + 6) / 7
        scroll.addView(grid, LayoutParams(1672, maxOf(490, rows * rowHeight)))
        place(stage, scroll, 64, 160, 1672, 490)
        if (all && entries.isEmpty()) place(grid, text("Açılabilir uygulama bulunamadı.", 24f), 0, 0, 400, 60)
        for (index in 0 until count) {
            val col = index % 7
            val row = index / 7
            val columnWidth = (1672f - 120f) / 7f
            val x = ((columnWidth + 20f) * col).roundToInt()
            val width = columnWidth.roundToInt()
            val label = if (all) entries[index].label else labels[index]
            val cell = FrameLayout(context).apply {
                isClickable = true; isFocusable = true; contentDescription = label
                foreground = interactive(Color.TRANSPARENT, 24f)
                if (!all && index == 0 && !connected) { isEnabled = false; alpha = .5f }
                setOnClickListener { dispatch(if (all) "launch:$index" else actions[index]) }
            }
            val iconBox = FrameLayout(context).apply { background = shape(fill, 30f) }
            if (all) {
                val icon = ImageView(context).apply { setImageDrawable(entries[index].icon); scaleType = ImageView.ScaleType.FIT_CENTER }
                place(iconBox, icon, 18, 18, 68, 68)
            } else {
                val size = if (pixel) 48 else 46
                place(iconBox, AppIcon(context, index, ink, pixel), (104 - size) / 2, (104 - size) / 2, size, size)
            }
            val iconY = if (all) 15 else 35
            place(cell, iconBox, (width - 104) / 2, iconY, 104, 104)
            place(cell, text(label, 24f).apply { maxLines = 1; ellipsize = TextUtils.TruncateAt.END }, 0, iconY + 122, width, 30)
            place(grid, cell, x, row * rowHeight, width, if (all) 180 else 220)
        }
    }

    // These paths and primitive coordinates are copied from lucide-static v1.96.0 (ISC).
    private class AppIcon(context: Context, private val index: Int, private val color: Int, private val pixel: Boolean) : View(context) {
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            this.color = this@AppIcon.color
            style = Paint.Style.STROKE
            strokeWidth = 2f
            strokeCap = Paint.Cap.ROUND
            strokeJoin = Paint.Join.ROUND
        }
        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)
            val glyph = when (index) { 0 -> "smartphone"; 3 -> "phone"; 8 -> "settings"; else -> null }
            if (pixel && glyph != null && NativePixelIcons.draw(canvas, glyph, 0f, 0f, width.toFloat(), color)) return
            if (pixel) {
                NativePixelIcons.drawPaths(canvas, shapes[index], width.toFloat(), color)
                return
            }
            canvas.save()
            canvas.scale(width / 24f, height / 24f)
            shapes[index].forEach { canvas.drawPath(it, paint) }
            canvas.restore()
        }
        companion object {
            private fun path(data: String): Path = requireNotNull(PathParser.createPathFromPathData(data))
            private fun circle(x: Float, y: Float, radius: Float) = Path().apply { addCircle(x, y, radius, Path.Direction.CW) }
            private fun rect(left: Float, top: Float, right: Float, bottom: Float, radius: Float) = Path().apply {
                addRoundRect(left, top, right, bottom, radius, radius, Path.Direction.CW)
            }
            private val shapes: List<List<Path>> by lazy { listOf(
                listOf(rect(6.0f, 2.0f, 18.0f, 22.0f, 2.0f), path("M12 18h.01")), // smartphone
                listOf(path("M16.247 7.761a6 6 0 0 1 0 8.478"), path("M19.075 4.933a10 10 0 0 1 0 14.134"), path("M4.925 19.067a10 10 0 0 1 0-14.134"), path("M7.753 16.239a6 6 0 0 1 0-8.478"), circle(12f, 12f, 2f)), // radio
                listOf(path("M21 16V3a1 1 0 0 0-1.28-.96l-10 2.917a1 1 0 0 0-.72.96V19"), circle(18f, 16f, 3f), circle(6f, 19f, 3f)), // music
                listOf(path("M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384")), // phone
                listOf(path("M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z"), circle(12f, 13f, 3f)), // camera
                listOf(path("m12 14 4-4"), path("M3.34 19a10 10 0 1 1 17.32 0")), // gauge
                listOf(path("M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z"), path("M15 5.764v15"), path("M9 3.236v15")), // map
                listOf(path("M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z")), // folder
                listOf(path("M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"), circle(12f, 12f, 3f)), // settings
                listOf(path("M9 12h4a2 2 0 0 0 0-4H9.5a.5.5 0 0 0-.5.5V16"), rect(3.0f, 3.0f, 21.0f, 21.0f, 2.0f)), // square-parking
                listOf(path("M3 3v16a2 2 0 0 0 2 2h16"), path("M18 17V9"), path("M13 17V5"), path("M8 17v-3")), // chart-column
                listOf(circle(12f, 12f, 10f), path("m4.93 4.93 4.24 4.24"), path("m14.83 9.17 4.24-4.24"), path("m14.83 14.83 4.24 4.24"), path("m9.17 14.83-4.24 4.24"), circle(12f, 12f, 4f)), // life-buoy
                listOf(path("M12 19v3"), path("M19 10v2a7 7 0 0 1-14 0v-2"), rect(9.0f, 2.0f, 15.0f, 15.0f, 3.0f)), // mic
                listOf(rect(3.0f, 3.0f, 21.0f, 21.0f, 2.0f), path("M3 9h18"), path("M9 21V9")), // panels-top-left
            ) }
        }
    }
}
