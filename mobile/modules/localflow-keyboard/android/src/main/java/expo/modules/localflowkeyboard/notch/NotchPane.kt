package expo.modules.localflowkeyboard.notch

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.os.Bundle
import android.os.SystemClock
import android.view.MotionEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.Button
import android.widget.FrameLayout
import androidx.core.graphics.PathParser
import expo.modules.localflowkeyboard.notch.Notch.Companion.ON_ACTIVE
import expo.modules.localflowkeyboard.notch.Notch.Companion.RAIL
import expo.modules.localflowkeyboard.notch.Notch.Companion.REST
import expo.modules.localflowkeyboard.notch.Notch.Companion.SLOT
import expo.modules.localflowkeyboard.notch.Notch.Companion.STEP
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/** One of the windows of the [Notch]. The one that is [still] shows the handle, whatever the others do. */
@SuppressLint("ViewConstructor")
internal class NotchPane(context: Context, private val notch: Notch, private val still: Boolean = false) : FrameLayout(context) {
  private val unit = notch.unit
  private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
  private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
  private val shape = Path()
  private val clip = Path()
  private val place = Matrix()
  private var loud = 0f

  /** The size of the window. */
  var wide = 1
  var tall = 1
  /** It has shown a picture since it was turned on. */
  var drawn = false
    private set
  // Gone, not only clear: Android keeps touches from passing through a window that is still there.
  var on = false
    set(value) { if (field == value) return; field = value; visibility = if (value) VISIBLE else GONE; if (!value) drawn = false }
  /** No larger window lies over it. */
  var top = false
    set(value) { if (field == value) return; field = value; importantForAccessibility = if (value) IMPORTANT_FOR_ACCESSIBILITY_YES else IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS; invalidate() }

  init { setWillNotDraw(false); isFocusable = true; visibility = GONE }

  // --- drawing, in the page's pixels: the edge of the screen is at x = 0, the middle of the notch at y = 0 ---

  private val deep get() = if (still) REST.deep else notch.depth.value
  private val high get() = if (still) REST.high else notch.height.value

  /** One line from the handle to the card. Its top and bottom run out to the edge of the screen in one curve. */
  private fun outline() {
    fun mix(from: Float, to: Float, amount: Float) = from + (to - from) * amount.coerceIn(0f, 1f)
    val deep = max(1f, deep); val small = (deep - REST.deep) / (31 - REST.deep); val large = (deep - 31) / 70
    val sweep = mix(10.7f, 18f, small); val round = mix(.4477f, .3f, large)
    val cornerX = min(deep / 2, mix(15.5f, 32f, large)); val cornerY = min(high / 2, mix(mix(10.7f, 18.5f, small), 32f, large)); val sweepX = min(90f, deep - cornerX); val top = -high / 2
    shape.rewind(); shape.moveTo(0f, top - sweep)
    shape.cubicTo(0f, top - sweep * BEND, -sweepX * BEND, top, -sweepX, top); shape.lineTo(cornerX - deep, top)
    shape.cubicTo(cornerX * round - deep, top, -deep, top + cornerY * round, -deep, top + cornerY); shape.lineTo(-deep, -top - cornerY)
    shape.cubicTo(-deep, -top - cornerY * round, cornerX * round - deep, -top, cornerX - deep, -top); shape.lineTo(-sweepX, -top)
    shape.cubicTo(-sweepX * BEND, -top, 0f, sweep * BEND - top, 0f, sweep - top); shape.close()
    // On the left side it is mirrored.
    place.setScale(if (notch.left) -unit else unit, unit); place.postTranslate(if (notch.left) 0f else width.toFloat(), height / 2f); shape.transform(place, clip)
  }

  override fun onDraw(canvas: Canvas) {
    drawn = true; outline(); fill.color = notch.surface; canvas.drawPath(clip, fill); line.color = notch.rim; line.strokeWidth = unit; canvas.drawPath(clip, line)
    val side = if (notch.left) -1f else 1f
    canvas.save(); canvas.translate(if (notch.left) 0f else width.toFloat(), height / 2f); canvas.scale(unit, unit)
    val rest = 1 - (deep - REST.deep) / 7
    if (rest > 0) { fill.color = if (notch.state.mark) MARK else notch.ink; fill.alpha = (rest.coerceAtMost(1f) * if (notch.state.mark) 255 else 140).toInt(); canvas.save(); canvas.scale(side, 1f); canvas.drawRoundRect(-2f, -19f, 3f, 19f, 3f, 3f, fill); canvas.restore() }
    canvas.restore()
    val seen = if (still) 0f else notch.signs.value.coerceIn(0f, 1f)
    if (seen > 0) {
      // Everything on the notch keeps its place, and is seen only as far as the shape has grown.
      canvas.save(); canvas.clipPath(clip); canvas.translate(if (notch.left) 0f else width.toFloat(), height / 2f); canvas.scale(unit, unit)
      val (from, above, wide, tall) = notch.accent.map { it.value }; val round = min(11f, min(wide, tall) / 2)
      fill.color = notch.active; fill.alpha = (notch.green.value.coerceIn(0f, 1f) * 255).toInt(); canvas.save(); canvas.scale(side, 1f)
      canvas.drawRoundRect(-from, above, wide - from, above + tall, round, round, fill); canvas.restore()
      canvas.translate(-RAIL.deep / 2 * side, 0f)
      sign(canvas, Slot.NIWA, FLOWER, null, seen); sign(canvas, Slot.TALK, MICROPHONE, STAND, seen * notch.mic.value.coerceIn(0f, 1f)); sign(canvas, Slot.TRANSCRIPTS, SPEECH, null, seen)
      if (notch.bars.value > 0) waves(canvas, SystemClock.uptimeMillis(), seen * notch.bars.value.coerceIn(0f, 1f))
      if (notch.state.mark) { fill.color = MARK; canvas.drawCircle(12f, -12f, 3f, fill) }
      canvas.restore(); if (top && notch.bars.value > 0) postInvalidateOnAnimation()
    }
  }

  /** The words are seen only as far as the shape under them has grown. */
  override fun dispatchDraw(canvas: Canvas) { canvas.save(); canvas.clipPath(clip); super.dispatchDraw(canvas); canvas.restore() }

  /** Each sign takes the chosen colour as far as the green square covers it. On a card the microphone has the colour of its words. */
  private fun tint(slot: Slot): Int {
    val (from, top, wide) = notch.accent.map { it.value }; val square = abs(from - RAIL.deep / 2 - SLOT / 2) < 2 && abs(wide - SLOT) < 2
    val on = if (square) max(0f, 1 - abs(top - Notch.top(slot)) / STEP) * notch.green.value.coerceIn(0f, 1f) else 0f; val plain = if (notch.state.words != null && slot == Slot.TALK) notch.told else notch.ink
    fun part(shift: Int) = ((plain shr shift and 0xFF) + ((ON_ACTIVE shr shift and 0xFF) - (plain shr shift and 0xFF)) * on).toInt() shl shift
    return 0xFF shl 24 or part(16) or part(8) or part(0)
  }

  private fun sign(canvas: Canvas, slot: Slot, solid: Path, lines: Path?, seen: Float) {
    canvas.save(); canvas.translate(0f, (slot.ordinal - 1) * STEP); canvas.scale(19f / 24, 19f / 24); canvas.translate(-12f, -12f)
    fill.color = tint(slot); fill.alpha = (seen * 255).toInt(); canvas.drawPath(solid, fill)
    if (lines != null) { line.color = tint(slot); line.alpha = (seen * 255).toInt(); line.strokeWidth = 2.2f; canvas.drawPath(lines, line) }
    canvas.restore()
  }

  /** The five bars of the computer's notch, as tall as the voice is loud, and the time below them. */
  private fun waves(canvas: Canvas, now: Long, seen: Float) {
    loud += (notch.loudness - loud) * .3f
    fill.color = ON_ACTIVE; fill.alpha = (seen * if (notch.state.listening) 255 else 150).toInt()
    val middle = if (notch.state.listening) -2f else 0f
    for (i in 0 until 5) {
      val beat = (.5f + .5f * sin(now / 1050.0 * 2 * Math.PI + i * 1.26).toFloat()) * if (notch.state.listening) .25f + .75f * loud else .6f
      val half = 7 * (.25f + .65f * beat); val x = -7.8f + i * 3.9f
      canvas.drawRoundRect(x - 1.2f, middle - half, x + 1.2f, middle + half, 1.2f, 1.2f, fill)
    }
    if (notch.state.listening) { val seconds = (now - notch.since) / 1000; fill.textSize = 7.5f; fill.textAlign = Paint.Align.CENTER; canvas.drawText("%d:%02d".format(java.util.Locale.ROOT, seconds / 60, seconds % 60), 0f, 14.2f, fill) }
  }

  // --- the finger ---

  @SuppressLint("ClickableViewAccessibility") // The buttons are described to screen readers below.
  override fun onTouchEvent(event: MotionEvent): Boolean { notch.touch(event, this); return true }

  override fun onInitializeAccessibilityNodeInfo(info: AccessibilityNodeInfo) {
    super.onInitializeAccessibilityNodeInfo(info)
    info.className = Button::class.java.name; info.contentDescription = if (notch.state.listening) "Stop" else Slot.TALK.label; info.isClickable = true
    info.addAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_CLICK)
    for (slot in listOf(Slot.NIWA, Slot.TRANSCRIPTS)) info.addAction(AccessibilityNodeInfo.AccessibilityAction(MORE + slot.ordinal, slot.label))
  }
  override fun performAccessibilityAction(action: Int, arguments: Bundle?): Boolean = when (action) {
    AccessibilityNodeInfo.ACTION_CLICK -> { notch.tap(Slot.TALK); true }
    MORE, MORE + 2 -> { notch.tap(Slot.entries[action - MORE]); true }
    else -> super.performAccessibilityAction(action, arguments)
  }

  private companion object {
    const val BEND = .4477f
    const val MORE = 0x01000000
    const val MARK = 0xFFFB826F.toInt()
    val FLOWER: Path = PathParser.createPathFromPathData("M12 11.3C8.2 10.2 6.9 5.3 12 1.7C17.1 5.3 15.8 10.2 12 11.3ZM12.7 12C13.8 8.2 18.7 6.9 22.3 12C18.7 17.1 13.8 15.8 12.7 12ZM12 12.7C15.8 13.8 17.1 18.7 12 22.3C6.9 18.7 8.2 13.8 12 12.7ZM11.3 12C10.2 15.8 5.3 17.1 1.7 12C5.3 6.9 10.2 8.2 11.3 12Z")
    val MICROPHONE: Path = PathParser.createPathFromPathData("M8.3 6.2a3.7 3.7 0 0 1 7.4 0v4.9a3.7 3.7 0 0 1 -7.4 0Z")
    val STAND: Path = PathParser.createPathFromPathData("M4.9 11.6a7.1 7.1 0 0 0 14.2 0M12 18.7v2.8")
    val SPEECH: Path = PathParser.createPathFromPathData("M6.7 3.2h10.6a4.5 4.5 0 0 1 4.5 4.5v5.8a4.5 4.5 0 0 1 -4.5 4.5h-4.6l-4.5 3.5a1 1 0 0 1 -1.6 -.8V18a4.5 4.5 0 0 1 -4.4 -4.5V7.7a4.5 4.5 0 0 1 4.5 -4.5ZM7.6 7.2a1.05 1.05 0 0 0 0 2.1h8.8a1.05 1.05 0 0 0 0 -2.1ZM7.6 11.7a1.05 1.05 0 0 0 0 2.1h5.3a1.05 1.05 0 0 0 0 -2.1Z").apply { fillType = Path.FillType.EVEN_ODD }
  }
}
