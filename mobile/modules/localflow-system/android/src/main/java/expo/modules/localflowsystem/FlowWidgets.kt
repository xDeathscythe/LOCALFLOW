package expo.modules.localflowsystem

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.appwidget.AppWidgetProviderInfo
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject

class FlowPage : FlowWidget("page", R.string.flow_page)
class FlowFavorites : FlowWidget("favorites", R.string.flow_favorites)
class FlowRecent : FlowWidget("recent", R.string.flow_recent)
class FlowActions : FlowWidget("actions", R.string.flow_actions)
class FlowQuick : FlowWidget("quick", R.string.flow_quick)

abstract class FlowWidget(private val key: String, private val title: Int) : AppWidgetProvider() {
  companion object {
    private const val STORE = "localflow.widgets"
    fun publish(context: Context, data: String) {
      val prefs = context.getSharedPreferences(STORE, Context.MODE_PRIVATE)
      prefs.edit().putString("display", data).apply()
      val manager = AppWidgetManager.getInstance(context)
      for (widget in listOf(FlowPage(), FlowFavorites(), FlowRecent(), FlowActions(), FlowQuick())) {
        widget.onUpdate(context, manager, manager.getAppWidgetIds(ComponentName(context, widget.javaClass)))
      }
    }
  }

  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
    onUpdate(context, manager, intArrayOf(id))
  }

  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val data = JSONObject(context.getSharedPreferences(STORE, Context.MODE_PRIVATE).getString("display", "{}") ?: "{}")
    fun tap(path: String): PendingIntent {
      val intent = Intent(Intent.ACTION_VIEW, Uri.parse("localflow://$path"))
        .setClassName(context, context.packageName + ".MainActivity")
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    for (id in ids) {
      val widget = RemoteViews(context.packageName, R.layout.flow_widget)
      val host = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_HOST_CATEGORY)
      val show = host == AppWidgetProviderInfo.WIDGET_CATEGORY_HOME_SCREEN || data.optBoolean("showLocked")
      val entries = data.optJSONObject("groups")?.optJSONArray(key)
      val rows = when (key) {
        "quick" -> listOf("+  New note" to "quick/new", "Add text" to "quick/append")
        "actions" -> listOf("+  New note" to "quick/new", "Dictate" to "quick/dictate", "Ask Niwa" to "quick/ask")
        else -> if (entries == null || entries.length() == 0) listOf("Open LocalFlow" to "computer")
        else List(entries.length()) { i ->
          val page = entries.getJSONObject(i)
          (if (show) page.getString("label") else "Open page") to "page/${Uri.encode(page.getString("id"))}"
        }
      }
      widget.setTextViewText(R.id.heading, context.getString(title).uppercase())
      widget.setOnClickPendingIntent(R.id.panel, tap(rows.first().second))
      for ((index, view) in listOf(R.id.first, R.id.second, R.id.third).withIndex()) {
        widget.setViewVisibility(view, if (index in rows.indices) View.VISIBLE else View.GONE)
        rows.getOrNull(index)?.let { (label, route) ->
          widget.setTextViewText(view, label)
          widget.setOnClickPendingIntent(view, tap(route))
        }
      }
      manager.updateAppWidget(id, widget)
    }
  }
}
