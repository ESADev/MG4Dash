package app.mg4dash.design

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.StateListDrawable
import android.view.animation.PathInterpolator
import android.view.View
import android.view.ViewGroup
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.FrameLayout
import androidx.core.graphics.PathParser
import kotlin.math.min

/** Fixed design coordinates, centered and scaled to fit the available screen. */
internal class NativeDesignStage(context: Context) : FrameLayout(context) {
    val content = FrameLayout(context)
    var onButtonPress: (() -> Unit)? = null
    private val inverse = Matrix()
    private val point = FloatArray(2)

    init {
        setBackgroundColor(Color.BLACK)
        clipChildren = true
        content.pivotX = 0f
        content.pivotY = 0f
        addView(content, LayoutParams(1920, 720))
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        val scale = min(w / 1920f, h / 720f)
        content.scaleX = scale
        content.scaleY = scale
        content.translationX = (w - 1920f * scale) / 2f
        content.translationY = (h - 720f * scale) / 2f
    }

    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        if (event.actionMasked == MotionEvent.ACTION_DOWN) buttonAt(content, event.x, event.y)?.let(::buttonPressed)
        return super.dispatchTouchEvent(event)
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0 &&
            (event.keyCode == KeyEvent.KEYCODE_ENTER || event.keyCode == KeyEvent.KEYCODE_DPAD_CENTER)) {
            findFocus()?.takeIf(::isSoundButton)?.let(::buttonPressed)
        }
        return super.dispatchKeyEvent(event)
    }

    private fun isSoundButton(view: View): Boolean =
        view.isEnabled && view.isClickable && view.hasOnClickListeners() && view.tag !== SILENT_CONTROL

    private fun buttonPressed(view: View) {
        view.isSoundEffectsEnabled = false
        onButtonPress?.invoke()
    }

    private fun buttonAt(view: View, x: Float, y: Float): View? {
        if (view.visibility != VISIBLE || view.alpha <= 0f || (view is NativePageLayer && !view.interactive)) return null
        val parent = view.parent as? View
        point[0] = x + (parent?.scrollX ?: 0) - view.left
        point[1] = y + (parent?.scrollY ?: 0) - view.top
        if (!view.matrix.isIdentity) {
            if (!view.matrix.invert(inverse)) return null
            inverse.mapPoints(point)
        }
        val localX = point[0]
        val localY = point[1]
        if (localX < 0f || localX >= view.width || localY < 0f || localY >= view.height) return null
        if (view is ViewGroup) {
            for (i in view.childCount - 1 downTo 0) buttonAt(view.getChildAt(i), localX, localY)?.let { return it }
        }
        return view.takeIf(::isSoundButton)
    }

    companion object { val SILENT_CONTROL = Any() }
}

/** Native rail; selection stays with the caller so rejected navigation does not change it. */
internal class NativeDesignRail(context: Context, private val onPage: (String) -> Unit) : FrameLayout(context) {
    private val ids = listOf("home", "climate", "energy", "vehicle", "phone", "apps")
    private val labels = listOf("Ana ekran", "Klima", "Enerji", "Araç", "Telefon", "Uygulamalar")
    private val thumb = View(context).apply { addView(this, LayoutParams(100, 100).apply { leftMargin = 10; topMargin = 20 }) }
    private var selectedIndex: Int? = null
    private val buttons = ids.mapIndexed { index, id ->
        RailButton(context, index).apply {
            contentDescription = labels[index]
            isClickable = true
            isFocusable = true
            setOnClickListener { onPage(id) }
            addView(this, LayoutParams(100, 100).apply { leftMargin = 10; topMargin = 20 + 116 * index })
        }
    }

    fun render(selected: String, day: Boolean, pixel: Boolean = false) {
        val index = ids.indexOf(selected).coerceAtLeast(0)
        thumb.background = GradientDrawable().apply {
            setColor(if (pixel) NativePixelLook.color(day, NativePixelLook.Role.ON) else Color.parseColor(if (day) "#171717" else "#f1f1f1"))
            cornerRadius = if (pixel) 0f else 24f
        }
        if (selectedIndex != index) {
            val first = selectedIndex == null
            selectedIndex = index
            thumb.animate().cancel()
            if (first || !ValueAnimator.areAnimatorsEnabled()) thumb.translationY = index * 116f
            else thumb.animate().translationY(index * 116f).setDuration(550).setInterpolator(PathInterpolator(.16f, 1f, .3f, 1f)).start()
        }
        buttons.forEachIndexed { i, button -> button.update(i == index, day, pixel) }
    }

    private class RailButton(context: Context, private val index: Int) : View(context) {
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = 2f
            strokeCap = Paint.Cap.ROUND
            strokeJoin = Paint.Join.ROUND
        }

        private var pixel = false

        fun update(selected: Boolean, day: Boolean, pixel: Boolean) {
            this.pixel = pixel
            isSelected = selected
            paint.color = Color.parseColor(if (selected) {
                if (day) "#f7f7f7" else "#171717"
            } else if (day) "#535353" else "#b2b2b2")
            if (pixel) paint.color = NativePixelLook.color(day, if (selected) NativePixelLook.Role.ON_INK else NativePixelLook.Role.SOFT)
            fun shape(color: Int) = GradientDrawable().apply { setColor(color); cornerRadius = if (pixel) 0f else 24f }
            val normal = if (selected) {
                if (pixel) NativePixelLook.color(day, NativePixelLook.Role.ON)
                else Color.parseColor(if (day) "#171717" else "#f1f1f1")
            } else Color.TRANSPARENT
            background = StateListDrawable().apply {
                addState(intArrayOf(android.R.attr.state_pressed), shape(if (day) 0xffaaaaaa.toInt() else 0xff666666.toInt()))
                addState(intArrayOf(android.R.attr.state_focused), shape(if (day) 0xffcccccc.toInt() else 0xff555555.toInt()))
                addState(intArrayOf(), shape(normal))
            }
            invalidate()
        }

        override fun onInitializeAccessibilityNodeInfo(info: AccessibilityNodeInfo) {
            super.onInitializeAccessibilityNodeInfo(info)
            info.className = android.widget.Button::class.java.name
            info.isSelected = isSelected
        }

        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)
            if (pixel) {
                NativePixelIcons.draw(canvas, pixelIcons[index], 30f, 30f, 40f, paint.color)
                return
            }
            canvas.save()
            canvas.translate(30f, 30f)
            canvas.scale(40f / 24f, 40f / 24f)
            icons[index].forEach { canvas.drawPath(it, paint) }
            canvas.restore()
        }

        companion object {
            private val pixelIcons = listOf("house", "fan", "zap", "car", "phone", "layout-grid")
            // Paths from lucide-static v1.96.0, ISC (see licenses/lucide-ISC.txt).
            private fun path(d: String): Path = requireNotNull(PathParser.createPathFromPathData(d))
            private fun circle(x: Float, y: Float, r: Float) = Path().apply { addCircle(x, y, r, Path.Direction.CW) }
            private fun rect(x: Float, y: Float) = Path().apply { addRoundRect(x, y, x + 7, y + 7, 1f, 1f, Path.Direction.CW) }
            private val icons by lazy { listOf(
                listOf(path("M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"), path("M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z")),
                listOf(path("M10.827 16.379a6.082 6.082 0 0 1-8.618-7.002l5.412 1.45a6.082 6.082 0 0 1 7.002-8.618l-1.45 5.412a6.082 6.082 0 0 1 8.618 7.002l-5.412-1.45a6.082 6.082 0 0 1-7.002 8.618z"), path("M12 12v.01")),
                listOf(path("M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z")),
                listOf(path("M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"), circle(7f, 17f, 2f), path("M9 17h6"), circle(17f, 17f, 2f)),
                listOf(path("M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384")),
                listOf(rect(3f, 3f), rect(14f, 3f), rect(14f, 14f), rect(3f, 14f))
            ) }
        }
    }
}
