package expo.modules.localflowkeyboard.notch

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.sin
import kotlin.math.sqrt

/** The springs of the notch on the computer (public/spring.js): response in seconds, damping as a share of critical. */
internal enum class Spring(val response: Double, val damping: Double) { GROW(.36, .8), SHRINK(.3, .94), SELECT(.22, .86), REVEAL(.28, .92) }

/** A number on its way to its goal. An interrupted movement goes on from its place and speed. */
internal class Track(var value: Float) {
  var velocity = 0f
    private set
  var goal = value
    private set
  private var spring: Spring? = null
  private var from = value
  private var left = 0f

  /** Without a spring it is something that leaves: gone after [HIDE] seconds. */
  fun aim(goal: Float, spring: Spring?) { if (goal == this.goal) return; this.goal = goal; this.spring = spring; from = value; left = 1f }

  fun finish() { value = goal; velocity = 0f }
  /** Moves something that is not visible. */
  fun put(value: Float) { goal = value; finish() }

  /** The exact solution, so the length of a frame does not change the movement. True while it moves. */
  fun step(seconds: Float): Boolean {
    val spring = spring
    if (value == goal && velocity == 0f) return false
    if (spring == null) {
      left = max(0f, left - seconds / HIDE); value = goal + (from - goal) * left * left; velocity = -2 * (from - goal) * left / HIDE
      if (left == 0f) finish()
      return left > 0
    }
    val natural = 2 * PI / spring.response; val a = spring.damping * natural; val w = natural * sqrt(1 - spring.damping * spring.damping)
    val offset = (value - goal).toDouble(); val fade = exp(-a * seconds); val cos = cos(w * seconds); val sin = sin(w * seconds) / w
    val next = fade * (offset * cos + (velocity + a * offset) * sin); val speed = fade * (velocity * cos - (a * velocity + natural * natural * offset) * sin)
    if (hypot(next, (speed + a * next) / w) <= PRECISION) { finish(); return false }
    value = goal + next.toFloat(); velocity = speed.toFloat(); return true
  }

  companion object { const val HIDE = .09f; private const val PRECISION = .001 }
}
