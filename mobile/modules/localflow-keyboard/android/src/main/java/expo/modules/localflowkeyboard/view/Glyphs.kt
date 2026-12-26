package expo.modules.localflowkeyboard.view

import android.graphics.Path
import android.graphics.RectF

/** Line icons on a 24-unit square. */
internal enum class Glyph(val draw: Path.() -> Unit) {
  MICROPHONE({
    addRoundRect(RectF(9f, 3f, 15f, 14f), 3f, 3f, Path.Direction.CW)
    addArc(RectF(5.5f, 4.5f, 18.5f, 17.5f), 10f, 160f)
    line(12f, 17.5f, 12f, 21f)
  }),
  STOP({ addRoundRect(RectF(7.5f, 7.5f, 16.5f, 16.5f), 1.5f, 1.5f, Path.Direction.CW) }),
  KEYBOARD({
    addRoundRect(RectF(2.5f, 6f, 21.5f, 18f), 2f, 2f, Path.Direction.CW)
    for (x in listOf(6.5f, 10.2f, 13.8f, 17.5f)) line(x, 10f, x + .01f, 10f)
    line(8.5f, 14f, 15.5f, 14f)
  }),
  UNDO({
    moveTo(8f, 5f); lineTo(4f, 9f); lineTo(8f, 13f)
    moveTo(4f, 9f); lineTo(14.5f, 9f); arcTo(RectF(9.5f, 9f, 19.5f, 19f), -90f, 180f); lineTo(9f, 19f)
  }),
  SPACE({ moveTo(5f, 10f); lineTo(5f, 14.5f); lineTo(19f, 14.5f); lineTo(19f, 10f) }),
  DELETE({
    moveTo(8.5f, 5.5f); lineTo(21f, 5.5f); lineTo(21f, 18.5f); lineTo(8.5f, 18.5f); lineTo(3f, 12f); close()
    line(12f, 9.5f, 17f, 14.5f); line(17f, 9.5f, 12f, 14.5f)
  }),
  NEW_LINE({ moveTo(19.5f, 5.5f); lineTo(19.5f, 13f); lineTo(4.5f, 13f); moveTo(8.5f, 9f); lineTo(4.5f, 13f); lineTo(8.5f, 17f) }),
  SEND({ moveTo(4f, 4.5f); lineTo(21f, 12f); lineTo(4f, 19.5f); lineTo(6.5f, 12f); close(); line(6.5f, 12f, 12.5f, 12f) }),
  SEARCH({ addOval(RectF(4f, 4f, 16.5f, 16.5f), Path.Direction.CW); line(15f, 15f, 20.5f, 20.5f) }),
  NEXT({ line(4.5f, 12f, 19.5f, 12f); moveTo(13.5f, 6f); lineTo(19.5f, 12f); lineTo(13.5f, 18f) }),
  PREVIOUS({ line(19.5f, 12f, 4.5f, 12f); moveTo(10.5f, 6f); lineTo(4.5f, 12f); lineTo(10.5f, 18f) }),
  DONE({ moveTo(4.5f, 12.5f); lineTo(9.5f, 17.5f); lineTo(19.5f, 7f) });

  val path = Path().apply(draw)
}

private fun Path.line(x1: Float, y1: Float, x2: Float, y2: Float) { moveTo(x1, y1); lineTo(x2, y2) }
