package expo.modules.localflowkeyboard.view

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import android.widget.Button

/** One key around the stone. A [repeats] key acts at once and again while it is held; the others act when let go. */
@SuppressLint("ViewConstructor")
internal class KeyView(context: Context, private val palette: Palette, glyph: Glyph, label: String, private val repeats: Boolean = false, private val press: () -> Unit) : View(context) {
  private val density = resources.displayMetrics.density
  private val brush = Paint(Paint.ANTI_ALIAS_FLAG).apply { strokeWidth = 1.6f; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
  private val again = object : Runnable {
    override fun run() { press(); postDelayed(this, 55) }
  }
  private var glyph = glyph

  init {
    contentDescription = label
    isClickable = true
    isFocusable = true
    setOnClickListener { press() }
  }

  fun show(glyph: Glyph, label: String) {
    if (glyph == this.glyph && label == contentDescription) return
    this.glyph = glyph; contentDescription = label; invalidate()
  }

  @SuppressLint("ClickableViewAccessibility") // A screen reader clicks, and a click deletes once.
  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (event.actionMasked == MotionEvent.ACTION_DOWN) performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
    if (!repeats) return super.onTouchEvent(event)
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> { isPressed = true; press(); postDelayed(again, 420) }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> { isPressed = false; removeCallbacks(again) }
    }
    return true
  }

  override fun onDetachedFromWindow() { removeCallbacks(again); super.onDetachedFromWindow() }
  override fun dispatchSetPressed(pressed: Boolean) = invalidate()
  override fun getAccessibilityClassName(): CharSequence = Button::class.java.name

  override fun onDraw(canvas: Canvas) {
    val scale = density
    // The grooves stop short of a sign, as they do of the stone.
    val half = (if (isPressed) 24 else 10) * density
    val reach = if (isPressed) width / 2f - 4 * density else 18 * density
    brush.style = Paint.Style.FILL; brush.color = if (isPressed) palette.stone else palette.ground
    canvas.drawRoundRect(width / 2f - reach, height / 2f - half, width / 2f + reach, height / 2f + half, half, half, brush)
    brush.style = Paint.Style.STROKE; brush.color = palette.ink
    canvas.translate(width / 2f - 12 * scale, height / 2f - 12 * scale)
    canvas.scale(scale, scale)
    canvas.drawPath(glyph.path, brush)
  }
}
