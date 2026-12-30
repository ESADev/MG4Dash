package app.mg4dash.design

import android.content.Context
import androidx.appcompat.app.AppCompatActivity

internal object DashboardRenderer {
    const val ownsProjectionPanel = false
    fun hasAssets(context: Context): Boolean = context.assets.list("design/media").orEmpty().toSet()
        .containsAll(listOf("home-day.webp", "home-night.webp"))
    fun create(activity: AppCompatActivity): DashboardHome = NativeDashboard(activity)
}
