package app.mg4dash.design

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.View
import android.view.ViewGroup
import android.widget.TextView

/** Pixel palette from design/pixel.css. Applied only to rebuilt native views. */
internal object NativePixelLook {
    enum class Role { INK, SOFT, LINE, FILL, FILL2, ON, ON_INK, HEAT, COOL, GOOD, BAD, GROUND, SHADE, WASH, WASH_INK, EDGE, DROP }

    private var pixelFont: Typeface? = null

    fun font(context: Context): Typeface = pixelFont ?: runCatching {
        Typeface.createFromAsset(context.assets, "design/pixel.ttf")
    }.getOrDefault(Typeface.MONOSPACE).also { pixelFont = it }

    fun color(day: Boolean, role: Role): Int {
        val hex = when (role) {
            Role.INK -> if (day) "#0d0e14" else "#ffffff"
            Role.SOFT -> if (day) "#4a5270" else "#9ca5bb"
            Role.LINE -> if (day) "#9ca5bb" else "#30364b"
            Role.FILL -> if (day) "#ffffff" else "#1d2030"
            Role.FILL2 -> if (day) "#cfd5e1" else "#30364b"
            Role.ON -> if (day) "#0d0e14" else "#ffffff"
            Role.ON_INK -> if (day) "#ffffff" else "#0d0e14"
            Role.HEAT -> if (day) "#6e2f3a" else "#f09a45"
            Role.COOL -> if (day) "#3a7fc4" else "#8ad0f5"
            Role.GOOD -> if (day) "#2c6656" else "#55c07a"
            Role.BAD -> "#d9534a"
            Role.GROUND, Role.SHADE -> if (day) "#cfd5e1" else "#0d0e14"
            Role.WASH -> if (day) "#f09a45" else "#6e2f3a"
            Role.WASH_INK -> if (day) "#0d0e14" else "#f7d56b"
            Role.EDGE -> if (day) "#0d0e14" else "#4a5270"
            Role.DROP -> if (day) "#6e7896" else "#0d0e14"
        }
        return Color.parseColor(hex)
    }

    /** Recolors only known design neutrals; artwork, arbitrary data colors and state drawables stay intact. */
    fun applyTree(view: View, day: Boolean) {
        val pixelFont = font(view.context)
        fun visit(node: View) {
            if (node is TextView && node.typeface !== pixelFont) {
                node.typeface = pixelFont
                node.letterSpacing = 0f
                node.paintFlags = node.paintFlags and Paint.ANTI_ALIAS_FLAG.inv()
                val original = node.textColors
                if (!original.isStateful) neutralRole(original.defaultColor, day)?.let {
                    node.setTextColor(ColorStateList.valueOf(color(day, it)))
                }
            }
            // Restrict changes to clickable controls with a plain solid design shape.
            // Stateful/ripple drawables are deliberately left alone to preserve feedback.
            val bg = node.background
            if (node.isClickable && bg is GradientDrawable) {
                val original = bg.color
                if (bg.cornerRadius != 0f && original != null && !original.isStateful) neutralRole(original.defaultColor, day)?.let { role ->
                    val drawable = bg.mutate() as GradientDrawable
                    drawable.setColor(color(day, role))
                    drawable.cornerRadius = 0f
                    node.background = drawable
                }
            }
            if (node is ViewGroup) for (i in 0 until node.childCount) visit(node.getChildAt(i))
        }
        visit(view)
    }

    private fun neutralRole(value: Int, day: Boolean): Role? {
        if (Color.alpha(value) != 255) return null
        return when (value and 0x00ffffff) {
            0x121212, 0xf3f3f3 -> Role.INK
            0x535353, 0xb2b2b2 -> Role.SOFT
            0x222222 -> if (day) null else Role.FILL
            0xffffff -> if (day) Role.FILL else Role.ON
            0x313131, 0xe4e4e4 -> Role.FILL2
            0x171717 -> if (day) Role.ON else Role.ON_INK
            0xf1f1f1 -> Role.ON
            0xf7f7f7 -> Role.ON_INK
            0x4c2b2b, 0xf4cdc6 -> Role.WASH
            0xffc1b6, 0x8a2519 -> Role.WASH_INK
            else -> null
        }
    }
}
