package expo.modules.localflowkeyboard.view

import android.graphics.Canvas
import android.graphics.Paint

/** Rings around the stone that travel outward and rise with the voice. */
internal class Sand(private val palette: Palette, private val density: Float) {
  private val brush = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
  // A ridge catches the light on its far side and throws a shadow on the near one.
  private val light = if (palette.night) mix(palette.ground, palette.ink, .4f) else palette.stone
  private val shade = if (palette.night) 0xFF000000.toInt() else mix(palette.groove, palette.soft, .45f)

  private val gap = GAP * density
  private val reach = REACH * density

  /** [phase] runs from 0 to 1 while a ring moves one gap outward; [level] is the loudness, 0 to 1. */
  fun rings(canvas: Canvas, x: Float, y: Float, phase: Float, level: Float) {
    val rise = level * 3f * density
    brush.strokeWidth = (1.5f + level) * density
    var ring = STONE * density + phase * gap
    while (ring < reach + gap) {
      // A ring grows out of the stone and settles into the grooves at the edge.
      val strength = minOf(1f, (ring - STONE * density) / gap, (reach + gap - ring) / gap)
      brush.color = shade; brush.alpha = (255 * strength * level).toInt()
      canvas.drawCircle(x, y + rise / 2, ring, brush)
      brush.color = mix(palette.groove, light, level); brush.alpha = (255 * strength).toInt()
      canvas.drawCircle(x, y - rise / 2, ring, brush)
      ring += gap
    }
  }

  companion object {
    const val GAP = 12f
    const val REACH = 72f
    const val STONE = 36f
  }
}
