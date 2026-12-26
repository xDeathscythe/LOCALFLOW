package expo.modules.localflowkeyboard.view

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.Shader
import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import android.widget.Button
import expo.modules.localflowkeyboard.voice.Listening

/** The stone. Hold it to talk, or tap it to start and stop. */
@SuppressLint("ViewConstructor")
internal class StoneView(context: Context, private val palette: Palette, private val touch: Touch) : View(context) {
  interface Touch {
    fun stoneDown()
    fun stoneUp(tap: Boolean)
    /** A click without a touch, which is how a screen reader or a switch presses the stone. */
    fun stoneClick()
  }

  private val density = resources.displayMetrics.density
  private val radius = Sand.STONE * density
  private val brush = Paint(Paint.ANTI_ALIAS_FLAG)
  private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 1.6f; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
  private val face = RadialGradient(0f, -radius * .5f, radius * 1.7f, mix(palette.stone, if (palette.night) palette.ink else palette.stone, .07f), mix(palette.stone, palette.ground, if (palette.night) .35f else .5f), Shader.TileMode.CLAMP)
  private val shadow = RadialGradient(0f, 0f, radius * 1.18f, intArrayOf(if (palette.night) 0x90000000.toInt() else 0x30000000, 0), floatArrayOf(.78f, 1f), Shader.TileMode.CLAMP)
  private var downAt = 0L
  private var touched = false
  private var listening = Listening.NO

  init { isClickable = true; isFocusable = true; contentDescription = "Talk" }

  fun show(listening: Listening, enabled: Boolean) {
    isEnabled = enabled
    if (this.listening != listening) { this.listening = listening; contentDescription = if (listening == Listening.NO) "Talk" else "Stop" }
    invalidate()
  }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> { if (!isEnabled) return true; touched = true; downAt = SystemClock.uptimeMillis(); isPressed = true; touch.stoneDown() }
      MotionEvent.ACTION_UP -> if (touched) {
        val tap = SystemClock.uptimeMillis() - downAt < HOLD
        if (tap) performClick()
        touch.stoneUp(tap); touched = false; isPressed = false
      }
      MotionEvent.ACTION_CANCEL -> if (touched) { touched = false; isPressed = false; touch.stoneUp(false) }
    }
    return true
  }

  override fun performClick(): Boolean {
    super.performClick()
    if (!touched && isEnabled) touch.stoneClick()
    return true
  }

  override fun getAccessibilityClassName(): CharSequence = Button::class.java.name
  override fun dispatchSetPressed(pressed: Boolean) = invalidate()

  override fun onDraw(canvas: Canvas) {
    canvas.translate(width / 2f, height / 2f)
    canvas.save(); canvas.translate(0f, 3 * density); brush.shader = shadow; canvas.drawCircle(0f, 0f, radius * 1.18f, brush); canvas.restore()
    brush.shader = face; canvas.drawCircle(0f, 0f, if (isPressed) radius * .97f else radius, brush)
    if (listening != Listening.NO) {
      // The thumb covers the sign on the stone, so the rim says it too.
      brush.shader = null; brush.color = palette.recording; brush.style = Paint.Style.STROKE; brush.strokeWidth = 2 * density
      canvas.drawCircle(0f, 0f, radius, brush); brush.style = Paint.Style.FILL
    }
    line.color = when { !isEnabled -> mix(palette.stone, palette.soft, .5f); listening == Listening.NO -> palette.ink; else -> palette.recording }
    val scale = density * 1.1f
    canvas.scale(scale, scale); canvas.translate(-12f, -12f)
    canvas.drawPath((if (listening == Listening.LATCHED) Glyph.STOP else Glyph.MICROPHONE).path, line)
  }

  private companion object { const val HOLD = 350 }
}
