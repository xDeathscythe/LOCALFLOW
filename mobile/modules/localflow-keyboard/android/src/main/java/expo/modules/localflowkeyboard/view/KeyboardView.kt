package expo.modules.localflowkeyboard.view

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.Typeface
import android.os.Build
import android.os.SystemClock
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import expo.modules.localflowkeyboard.voice.Action
import expo.modules.localflowkeyboard.voice.Listening
import expo.modules.localflowkeyboard.voice.Status

/** The whole keyboard: a stone in raked sand, the keys dictation needs, and one line of words. */
@SuppressLint("ViewConstructor")
internal class KeyboardView(context: Context, private val palette: Palette, private val keys: Keys) : ViewGroup(context) {
  interface Keys : StoneView.Touch {
    fun switchKeyboard()
    fun pickKeyboard()
    fun undo()
    fun space()
    fun delete()
    fun enter()
    fun act(action: Action)
  }

  private val density = resources.displayMetrics.density
  private val sand = Sand(palette, density)
  private val smooth = Paint().apply { color = palette.ground }
  private val stone = StoneView(context, palette, keys)
  private val words = TextView(context).apply {
    textSize = 15f; setPadding(dp(8), 0, dp(8), 0); maxLines = 3; ellipsize = TextUtils.TruncateAt.END
  }
  private val buttons = LinearLayout(context)
  private val strip = LinearLayout(context).apply { gravity = Gravity.CENTER; setPadding(dp(8), 0, dp(8), 0); minimumHeight = dp(KEY); addView(words); addView(buttons) }
  private val switch = KeyView(context, palette, Glyph.KEYBOARD, "Switch keyboard", press = keys::switchKeyboard).apply { setOnLongClickListener { keys.pickKeyboard(); true } }
  private val undo = KeyView(context, palette, Glyph.UNDO, "Undo last phrase", press = keys::undo)
  private val space = KeyView(context, palette, Glyph.SPACE, "Space", press = keys::space)
  private val delete = KeyView(context, palette, Glyph.DELETE, "Delete", repeats = true, press = keys::delete)
  private val enter = KeyView(context, palette, Glyph.NEW_LINE, "New line", press = keys::enter)

  private var listening = Listening.NO
  private var status: Status? = null
  @Volatile private var loudness = 0f
  private var level = 0f
  private var phase = 0f
  private var drawnAt = 0L
  private val inset = Rect()
  private val low get() = resources.configuration.screenHeightDp < 480

  init {
    setWillNotDraw(false)
    setBackgroundColor(palette.ground)
    // Reading order for a screen reader: words, stone, then the keys.
    for (view in listOf(strip, stone, undo, delete, switch, space, enter)) addView(view)
  }

  fun show(status: Status, listening: Listening, enabled: Boolean) {
    // A spoken status would be recorded, so the start is felt instead of read aloud.
    words.accessibilityLiveRegion = if (listening == Listening.NO) ACCESSIBILITY_LIVE_REGION_POLITE else ACCESSIBILITY_LIVE_REGION_NONE
    if (status != this.status) {
      this.status = status
      words.text = status.text
      buttons.removeAllViews()
      for (action in status.actions) buttons.addView(button(action))
      // Large type leaves no room for words beside the buttons.
      val stacked = resources.configuration.fontScale > 1.3f
      strip.orientation = if (stacked) LinearLayout.VERTICAL else LinearLayout.HORIZONTAL
      words.gravity = if (stacked || status.actions.isEmpty()) Gravity.CENTER else Gravity.CENTER_VERTICAL
      words.layoutParams = if (stacked) LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT) else LinearLayout.LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f)
    }
    words.setTextColor(if (listening == Listening.NO) palette.soft else palette.ink)
    keepScreenOn = listening != Listening.NO
    if (listening == Listening.NO) loudness = 0f
    this.listening = listening
    stone.show(listening, enabled)
    invalidate()
  }

  fun showEnter(glyph: Glyph, label: String) = enter.show(glyph, label)
  fun hear(level: Float) { loudness = level }

  private fun button(action: Action) = Button(context).apply {
    text = action.label; textSize = 15f; typeface = Typeface.DEFAULT_BOLD; isAllCaps = false
    background = null; stateListAnimator = null
    setTextColor(palette.ink); minHeight = dp(KEY); minWidth = dp(KEY); setPadding(dp(10), 0, dp(10), 0)
    setOnClickListener { keys.act(action) }
  }

  // Android puts this view into a window that already handed out its insets.
  override fun onAttachedToWindow() { super.onAttachedToWindow(); requestApplyInsets() }

  override fun onApplyWindowInsets(insets: WindowInsets): WindowInsets {
    if (Build.VERSION.SDK_INT >= 30) {
      val bars = insets.getInsets(WindowInsets.Type.navigationBars() or WindowInsets.Type.displayCutout())
      // With gestures Android reports a 24 dp bar here, then lays its own 48 dp row of keyboard buttons over it.
      inset.set(bars.left, 0, bars.right, if (bars.bottom > 0) maxOf(bars.bottom, dp(KEY)) else 0)
    } else {
      @Suppress("DEPRECATION")
      inset.set(insets.systemWindowInsetLeft, 0, insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
    }
    requestLayout()
    return insets
  }

  override fun onMeasure(widthSpec: Int, heightSpec: Int) {
    val width = MeasureSpec.getSize(widthSpec)
    val inner = width - inset.left - inset.right
    strip.measure(exactly(if (low) inner / 2 - dp(REACH) else inner), MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED))
    stone.measure(exactly(dp(STONE)), exactly(dp(STONE)))
    for (key in listOf(switch, undo, delete, enter)) key.measure(exactly(dp(WIDE)), exactly(dp(KEY)))
    space.measure(exactly(if (low) dp(WIDE) else inner - 2 * dp(WIDE + 8)), exactly(dp(KEY)))
    setMeasuredDimension(width, (if (low) dp(LOW) else strip.measuredHeight + dp(TALL - KEY)) + inset.bottom)
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    val start = inset.left + dp(4)
    val end = width - inset.right - dp(4)
    val floor = height - inset.bottom
    val middle = (inset.left + width - inset.right) / 2
    if (low) {
      // A phone on its side has width to spare and no height: the words sit beside the stone.
      place(stone, middle, floor / 2)
      strip.layout(inset.left, dp(8), inset.left + strip.measuredWidth, dp(8) + strip.measuredHeight)
      val row = floor - dp(KEY) / 2 - dp(8)
      place(switch, start + dp(WIDE) / 2, row); place(undo, start + dp(WIDE) * 3 / 2, row)
      place(enter, end - dp(WIDE) / 2, row); place(delete, end - dp(WIDE) * 3 / 2, row); place(space, end - dp(WIDE) * 5 / 2, row)
    } else {
      strip.layout(inset.left, 0, width - inset.right, strip.measuredHeight)
      val row = floor - dp(KEY) / 2
      val centre = strip.measuredHeight + dp(REACH)
      place(stone, middle, centre)
      place(undo, start + dp(WIDE) / 2, centre); place(delete, end - dp(WIDE) / 2, centre)
      place(switch, start + dp(WIDE) / 2, row); place(space, middle, row); place(enter, end - dp(WIDE) / 2, row)
    }
  }

  private fun place(view: View, x: Int, y: Int) =
    view.layout(x - view.measuredWidth / 2, y - view.measuredHeight / 2, x + view.measuredWidth / 2, y + view.measuredHeight / 2)

  override fun onDraw(canvas: Canvas) {
    val now = SystemClock.uptimeMillis()
    val passed = minOf(64L, now - drawnAt) / 1000f
    drawnAt = now
    level += (loudness - level) * minOf(1f, passed * if (loudness > level) 18 else 5)
    val still = Build.VERSION.SDK_INT >= 26 && !ValueAnimator.areAnimatorsEnabled()
    val moving = listening != Listening.NO || level > .01f || phase > 0f
    if (!moving) level = 0f
    if (still) phase = 0f else if (moving) {
      phase += passed * (.35f + level * .9f)
      // The last ring finishes its way before the sand rests.
      if (phase >= 1f) phase = if (listening == Listening.NO) 0f else phase % 1f
    }
    val x = stone.x + stone.width / 2f
    val y = stone.y + stone.height / 2f
    canvas.drawRect(strip.x, strip.y, strip.x + strip.width, strip.y + strip.height, smooth)
    sand.rings(canvas, x, y, phase, level)
    if (moving && (!still || listening != Listening.NO || level > .01f)) postInvalidateOnAnimation()
  }

  private fun exactly(size: Int) = MeasureSpec.makeMeasureSpec(maxOf(0, size), MeasureSpec.EXACTLY)
  private fun dp(value: Int) = (value * density).toInt()

  private companion object {
    const val TALL = 240
    const val LOW = 164
    const val KEY = 48
    const val WIDE = 64
    const val STONE = 92
    const val REACH = 72
  }
}
