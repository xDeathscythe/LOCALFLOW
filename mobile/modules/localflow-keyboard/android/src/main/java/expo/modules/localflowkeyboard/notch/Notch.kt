package expo.modules.localflowkeyboard.notch

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Color
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.Choreographer
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import expo.modules.localflowkeyboard.voice.Action
import expo.modules.localflowkeyboard.voice.Status
import kotlin.math.abs
import kotlin.math.max

/** The three buttons, from the top. */
internal enum class Slot(val label: String) { NIWA("Niwa's garden"), TALK("Talk"), TRANSCRIPTS("Recordings") }

/** What the notch shows. [words] opens the card; [mark] says that something still waits. */
internal data class NotchState(val listening: Boolean = false, val writing: Boolean = false, val mark: Boolean = false, val words: Status? = null)

/**
 * The notch from the computer (public/edge-shape.js, spring.js and edge-panel.css) in that page's
 * own pixels, a tenth larger for a finger: one shape that grows from a thin line at the edge to three buttons, and on to a
 * card for words beside them. The green square is the chosen button, and becomes the main button of the card.
 *
 * Each size has a window of its own. Android moves a window at once but shows its new picture a frame later, so one window
 * that grows would show the old picture in the wrong place. The handle always stays; a larger window lies over it while it is
 * needed, and only the largest moves. The app beneath keeps every touch outside of it.
 */
internal class Notch(context: Context, private val hand: Hand) {
  interface Hand {
    fun tap(slot: Slot)
    fun hold()
    fun letGo()
    fun drag(by: Int, done: Boolean)
    /** Null hides the card. */
    fun act(action: Action?)
  }

  val unit = context.resources.displayMetrics.density * 1.1f
  private val slop = ViewConfiguration.get(context).scaledTouchSlop
  private val handler = Handler(Looper.getMainLooper())
  var left = false
    private set
  var surface = 0xFF080A09.toInt()
    private set
  var ink = 0xFF888E89.toInt()
    private set
  var state = NotchState()
    private set
  /** When it began to listen. */
  var since = 0L
    private set
  /** How loud the voice is, from any thread. */
  @Volatile var loudness = 0f

  /** How far the body reaches into the screen and how high it is; the place and size of the green part; and how clearly each thing is seen. */
  val depth = Track(REST.deep)
  val height = Track(REST.high)
  val accent = List(4) { Track(0f) }
  val green = Track(0f)
  val signs = Track(0f)
  val mic = Track(1f)
  val bars = Track(0f)
  val words = Track(0f)
  private val tracks = listOf(depth, height, green, signs, mic, bars, words) + accent

  /** The handle, the buttons, and the card. */
  private val panel = NotchWords(context, this)
  val panes = listOf(NotchPane(context, this, still = true), NotchPane(context, this), NotchPane(context, this).apply { addView(panel) })
  /** The largest of them that is on the screen. */
  private var stage = 0
  /** Nothing is on the screen: LocalFlow itself is open, or the phone is turned. */
  var away = false
    set(value) { if (field != value) { field = value; raise() } }

  /** A finger was here a moment ago. */
  private var awake = false
  private var chosen = Slot.TALK
  private val sleep = Runnable { awake = false; chosen = Slot.TALK; morph() }
  private val open get() = awake || state.listening || state.writing || state.words != null

  init { raise() }
  fun px(css: Float) = (css * unit).toInt()

  fun settle(left: Boolean) {
    this.left = left
    // With the curves above and below the body, and room for a finger or for the springs beside it.
    listOf(REST to 16, RAIL to 6, CARD to 8).zip(panes).forEach { (size, pane) -> pane.wide = px(size.first.deep + size.second); pane.tall = px(size.first.high + 42); pane.invalidate() }
    panel.settle(); morph()
  }
  fun wear(surface: Int, ink: Int) { this.surface = surface; this.ink = ink; panes.forEach(View::invalidate) }
  /** Open for a moment, as if a finger had come near. */
  fun wake() { awake = true; handler.removeCallbacks(sleep); handler.postDelayed(sleep, AWAKE); morph() }

  fun show(next: NotchState) {
    if (next == state) return
    val before = state; state = next
    if (next.listening && !before.listening) since = SystemClock.uptimeMillis()
    if (next.words != before.words && next.words != null) { panel.write(next.words); panel.announceForAccessibility(next.words.text) }
    if (!next.listening) loudness = 0f
    morph()
  }

  fun act(action: Action?) = hand.act(action)
  fun tap(slot: Slot) = hand.tap(slot)
  fun close() { handler.removeCallbacksAndMessages(null); Choreographer.getInstance().removeFrameCallback(frame) }

  // --- motion ---

  private var last = 0L
  private var waited = 0f
  private var moving = false

  private fun morph() {
    val card = state.words; val size = if (card != null) CARD else if (open) RAIL else REST; val busy = state.listening || state.writing
    val spring = if (size.deep == depth.goal) Spring.SELECT else if (size.deep > depth.value) Spring.GROW else Spring.SHRINK
    depth.aim(size.deep, spring); height.aim(size.high, spring)
    val part = if (card == null) floatArrayOf(RAIL.deep / 2 + SLOT / 2, top(chosen), SLOT, SLOT) else floatArrayOf(CONTENT, NotchWords.MAIN, NotchWords.WIDE, SLOT)
    val shown = open && (card == null || card.actions.isNotEmpty())
    // The green part never disappears while the notch is open, it only takes another place and size. It leaves toward the buttons.
    accent.forEachIndexed { i, track -> if (green.value < .01f) track.put(part[i]) else track.aim(part[i], spring) }
    green.see(shown); signs.see(open); words.see(card != null); mic.see(!busy); bars.see(busy)
    if (Build.VERSION.SDK_INT >= 26 && !ValueAnimator.areAnimatorsEnabled()) tracks.forEach(Track::finish)
    if (needed() > stage) { stage = needed(); waited = 0f }
    raise(); panes[0].invalidate()
    if (!moving) { moving = true; last = 0L; Choreographer.getInstance().postFrameCallback(frame) }
  }

  /** What appears has a spring; what leaves is gone at once. */
  private fun Track.see(seen: Boolean) = aim(if (seen) 1f else 0f, if (seen) Spring.REVEAL else null)

  private fun needed() = if (depth.goal > RAIL.deep) 2 else if (depth.goal > REST.deep) 1 else 0

  private fun raise() = panes.forEachIndexed { size, pane ->
    // Under the card the buttons wait where they are, unless it is about to shrink past them.
    pane.on = !away && (size == 0 || size == stage || size < stage && pane.on && needed() >= size); pane.top = size == stage
  }

  /** The smaller window has its picture before the larger one goes. */
  private val lower = object : Runnable {
    var tries = 0
    override fun run() {
      val next = needed()
      if (moving || next >= stage) return
      if (!away && !panes[next].drawn && tries++ < 15) { handler.postDelayed(this, 16); return }
      stage = next; raise()
    }
  }

  private val frame = object : Choreographer.FrameCallback {
    override fun doFrame(now: Long) {
      var seconds = if (last == 0L) 0f else (now - last) / 1e9f; last = now
      // A window that was just shown takes a moment to appear, and the movement starts from its first picture. Some apps hide all such windows; nothing waits for them.
      if (!away && !panes[stage].drawn && waited < PATIENCE) { waited += seconds; seconds = 0f }
      moving = tracks.count { it.step(seconds) } > 0
      panel.alpha = words.value.coerceIn(0f, 1f); // The words ride on the edge of the card.
      panel.translationX = (CARD.deep - depth.value) * unit * if (left) -1 else 1
      panes[stage].invalidate()
      if (moving) Choreographer.getInstance().postFrameCallback(this)
      else if (needed() < stage) { panes[needed()].run { on = !away; invalidate() }; lower.tries = 0; handler.postDelayed(lower, 50) }
    }
  }

  // --- the finger ---

  private var downX = 0f
  private var downY = 0f
  private var lastY = 0f
  private var down = false
  private var held = false
  private var moved = false
  private var wasOpen = false
  private val holding = Runnable { held = true; chosen = Slot.TALK; hand.hold() }

  fun touch(event: MotionEvent, pane: View) {
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        // The words themselves are only for reading.
        if (depth.value > RAIL.deep + 1 && (if (left) event.x else pane.width - event.x) > (RAIL.deep + 6) * unit) { down = false; return }
        down = true; held = false; moved = false; downX = event.rawX; downY = event.rawY; lastY = downY; wasOpen = depth.value > RAIL.deep / 2
        if (wasOpen && !state.listening) { chosen = Slot.entries[(((event.y - pane.height / 2f) / unit + STEP * 1.5f) / STEP).toInt().coerceIn(0, 2)]; wake() }
        if (!state.listening && (!wasOpen || chosen == Slot.TALK)) handler.postDelayed(holding, HOLD)
      }
      MotionEvent.ACTION_MOVE -> if (down && !held) {
        if (!moved && max(abs(event.rawX - downX), abs(event.rawY - downY)) > slop) { moved = true; handler.removeCallbacks(holding) }
        if (moved) { hand.drag((event.rawY - lastY).toInt(), done = false); lastY = event.rawY }
      }
      MotionEvent.ACTION_UP -> {
        handler.removeCallbacks(holding)
        when {
          held -> hand.letGo()
          !down -> Unit
          moved -> hand.drag(0, done = true)
          // The first touch opens it, the next one chooses. While it listens, any touch ends that.
          !wasOpen -> wake()
          else -> hand.tap(if (state.listening) Slot.TALK else chosen)
        }
        down = false
      }
      MotionEvent.ACTION_CANCEL -> { handler.removeCallbacks(holding); if (held) hand.letGo(); down = false }
    }
  }

  companion object {
    /** The body, without the curves that run out to the edge of the screen above and below it. */
    val REST = Size(3.35f, 63f)
    val RAIL = Size(48f, 148f)
    val CARD = Size(244f, 196f)
    /** The buttons are squares of SLOT, one STEP apart. */
    const val SLOT = 34f
    const val STEP = 40f
    /** What stands on a card begins this far from the edge of the screen and ends at the buttons. */
    const val CONTENT = 226f
    /** The top of a button, from the middle of the notch. */
    fun top(slot: Slot) = (slot.ordinal - 1) * STEP - SLOT / 2
    private const val HOLD = 320L
    private const val AWAKE = 3500L
    private const val PATIENCE = .25f
    const val ON_ACTIVE = 0xFF18372B.toInt()
  }
  class Size(val deep: Float, val high: Float)

  /** The other colours of the computer's notch follow from its surface, dark or light. */
  private val light get() = Color.luminance(surface) > .5f
  val active get() = if (light) 0xFF97E3C1.toInt() else 0xFFABF0D1.toInt()
  val bright get() = if (light) 0xFF18231C.toInt() else 0xFFE9EFEB.toInt()
  val told get() = if (light) 0xFF1D7A50.toInt() else 0xFFABF0D1.toInt()
  val ghost get() = if (light) 0x120E241A else 0x12FFFFFF
  val rim get() = if (light) 0x1F0E241A else 0x14FFFFFF
}
