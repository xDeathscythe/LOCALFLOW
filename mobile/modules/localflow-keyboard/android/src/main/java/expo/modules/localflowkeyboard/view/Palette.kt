package expo.modules.localflowkeyboard.view

import android.content.res.Configuration

internal class Palette(val night: Boolean, val ground: Int, val groove: Int, val stone: Int, val ink: Int, val soft: Int, val recording: Int) {
  companion object {
    fun of(configuration: Configuration) =
      if (configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES) {
        Palette(true, 0xFF000000.toInt(), 0xFF141516.toInt(), 0xFF19191B.toInt(), 0xFFE4E5E7.toInt(), 0xFF96999F.toInt(), 0xFFF0764F.toInt())
      } else {
        Palette(false, 0xFFF1F2F0.toInt(), 0xFFDFE2DE.toInt(), 0xFFFFFFFF.toInt(), 0xFF1A1E1C.toInt(), 0xFF59615C.toInt(), 0xFFC94F28.toInt())
      }
  }
}

internal fun mix(from: Int, to: Int, amount: Float): Int {
  fun part(shift: Int): Int { val a = from ushr shift and 255; return (a + ((to ushr shift and 255) - a) * amount).toInt() shl shift }
  return part(24) or part(16) or part(8) or part(0)
}
