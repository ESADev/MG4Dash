package app.mg4dash.design

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.content.Context
import android.view.MotionEvent
import android.view.View
import android.view.animation.LinearInterpolator
import android.view.animation.PathInterpolator
import android.widget.FrameLayout

/** Outgoing content stays drawable during its exit but passes input to the new page. */
internal class NativePageLayer(context: Context) : FrameLayout(context) {
    var interactive = false

    override fun dispatchTouchEvent(event: MotionEvent): Boolean =
        interactive && super.dispatchTouchEvent(event)
}

/** Bounded transitions: render calls with the same target never restart an animation. */
internal class NativePageMotion(private val view: View, private val kind: Kind = Kind.PAGE) {
    enum class Kind { PAGE, HOME, APPS }
    private var target: Boolean? = null
    private var generation = 0
    private var translation: ValueAnimator? = null
    private val out = PathInterpolator(.16f, 1f, .3f, 1f)
    private val exit = PathInterpolator(.5f, 0f, .9f, .4f)

    fun show(visible: Boolean, immediate: Boolean = false) {
        if (target == visible && (!immediate || view.visibility == if (visible) View.VISIBLE else View.GONE)) return
        val first = target == null
        target = visible
        (view as? NativePageLayer)?.interactive = visible
        if (!visible) view.findFocus()?.clearFocus()
        val token = ++generation
        view.animate().cancel()
        view.animate().setListener(null)
        translation?.cancel()
        view.importantForAccessibility = if (visible) View.IMPORTANT_FOR_ACCESSIBILITY_AUTO else View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
        if (immediate || first || !ValueAnimator.areAnimatorsEnabled()) {
            view.visibility = if (visible) View.VISIBLE else View.GONE
            view.alpha = 1f
            view.translationX = 0f
            view.translationY = 0f
            return
        }
        val x = if (kind == Kind.PAGE) 60f else 0f
        val y = if (kind == Kind.APPS) 0f else 16f
        if (visible) {
            if (view.visibility != View.VISIBLE) {
                view.alpha = 0f
                view.translationX = x
                view.translationY = y
            }
            view.visibility = View.VISIBLE
            val delay = if (kind == Kind.APPS) 0L else 280L
            view.animate().alpha(1f).setDuration(if (kind == Kind.APPS) 160 else 500)
                .setStartDelay(delay).setInterpolator(LinearInterpolator()).start()
            // Translation has a different duration/curve from opacity.
            val startX = view.translationX
            val startY = view.translationY
            translation = ValueAnimator.ofFloat(0f, 1f).apply {
                duration = if (kind == Kind.APPS) 160 else 900
                startDelay = delay
                interpolator = out
                addUpdateListener { if (generation == token) {
                    val t = it.animatedValue as Float
                    view.translationX = startX * (1f - t)
                    view.translationY = startY * (1f - t)
                } }
                start()
            }
        } else {
            view.animate().alpha(0f).translationX(x).translationY(y)
                .setStartDelay(0).setDuration(if (kind == Kind.APPS) 160 else 300)
                .setInterpolator(exit).setListener(object : AnimatorListenerAdapter() {
                    override fun onAnimationEnd(animation: Animator) {
                        if (generation == token && target == false) {
                            view.visibility = View.GONE
                            view.alpha = 1f
                            view.translationX = 0f
                            view.translationY = 0f
                        }
                    }
                }).start()
        }
    }
}
