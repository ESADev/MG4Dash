package app.mg4dash.design

import android.view.View
import android.content.Context
import androidx.appcompat.app.AppCompatActivity
import app.mg4dash.system.ConnectionToggle
import app.mg4dash.system.HomeSwitcher
import app.mg4dash.system.Maintenance
import app.mg4dash.system.Log
import app.mg4dash.system.Prefs
import app.mg4dash.ui.ShortcutsPanel
import app.mg4dash.ui.Windows

/** Surface and lifecycle operations that MainActivity needs from the dashboard. */
internal interface DashboardHome {
    val root: View
    fun home()
    fun openProjection()
    fun destroy()
}

internal object DashboardHost {
    private var packedAssets: Boolean? = null

    fun packed(context: Context): Boolean = packedAssets ?: (android.os.Build.FINGERPRINT != "robolectric" &&
        try { DashboardRenderer.hasAssets(context) }
        catch (_: Exception) { false }).also { packedAssets = it }

    fun wanted(context: Context): Boolean = Prefs(context).designHome && packed(context)

    fun ownPanel(context: Context, on: Boolean) {
        try {
            android.provider.Settings.Global.putInt(context.contentResolver, "mg4dash.aa_panel",
                if (on && DashboardRenderer.ownsProjectionPanel) 1 else 0)
        } catch (error: SecurityException) {
            Log.w("Design", "aa_panel: $error")
        }
    }
}

/** SAIC's original home, restored with the same exit path as maintenance mode. */
internal fun showStockHome(activity: AppCompatActivity) = Windows.confirm(
    activity,
    "Orijinal MG ekranı",
    "Orijinal MG ekranına geçilecek. Geri dönmek için ekranın üstünden üç parmağınla aşağı çek ve MG4Dash'e dön düğmesine bas.",
    "Geç",
    danger = false,
) {
    if (HomeSwitcher.switchToStock(activity)) {
        ConnectionToggle.restore(activity)
        ShortcutsPanel.GlobalStrip.update(activity)
        Maintenance.restartLight(activity)
    }
}
