package app.mg4dash.design

import android.content.Context
import androidx.appcompat.app.AppCompatActivity

internal object DashboardRenderer {
    const val ownsProjectionPanel = true
    fun hasAssets(context: Context): Boolean = context.assets.list("design/media/pixel").orEmpty().any { it.endsWith(".png") }
    fun create(activity: AppCompatActivity): DashboardHome = DesignHome(activity)
}
