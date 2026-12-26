package expo.modules.localflowkeyboard.notch

import android.content.Context

/** What the person chose: whether the notch is on, its side and where it was dragged. And what the app's own notch looks like, and its height on the screen. */
internal class NotchPlace(context: Context) {
  private val saved = context.getSharedPreferences("localflow-notch", Context.MODE_PRIVATE)
  private val usual = (context.resources.displayMetrics.density * 180).toInt()
  var on get() = saved.getBoolean("on", false); set(value) = saved.edit().putBoolean("on", value).apply()
  var left get() = saved.getBoolean("left", false); set(value) = saved.edit().putBoolean("left", value).apply()
  var surface get() = saved.getInt("surface", 0xFF080A09.toInt()); set(value) = saved.edit().putInt("surface", value).apply()
  var ink get() = saved.getInt("ink", 0xFF888E89.toInt()); set(value) = saved.edit().putInt("ink", value).apply()
  /** Pixels from the top of the screen to the middle of the notch: where the app has it, and where it was dragged. */
  var high get() = saved.getInt("high", usual); set(value) = saved.edit().putInt("high", value).apply()
  var dragged: Int? get() = if (saved.contains("dragged")) saved.getInt("dragged", 0) else null; set(value) = saved.edit().run { if (value == null) remove("dragged") else putInt("dragged", value) }.apply()
}
