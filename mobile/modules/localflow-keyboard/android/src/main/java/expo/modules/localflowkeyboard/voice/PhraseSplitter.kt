package expo.modules.localflowkeyboard.voice

import kotlin.math.ceil
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.sqrt

/**
 * Turns live microphone samples into phrases: one per pause. Works on loudness alone, in any language.
 * A port of src/lib/phrases.mjs; a change there belongs here too.
 */
internal class PhraseSplitter(
  sampleRate: Int,
  private val pause: Double = .75,
  private val onPhrase: (FloatArray) -> Unit,
  private val onLevel: (Float) -> Unit = {},
) {
  private val size = (sampleRate * FRAME).roundToInt()
  private val keep = ceil(PREROLL / FRAME).toInt()
  private var rest = FloatArray(0)
  private var frames = ArrayList<FloatArray>()
  private var floor = .004
  private var voiced = 0
  private var quiet = 0
  private var talking = false

  fun push(samples: FloatArray) {
    val data = if (rest.isEmpty()) samples else rest + samples
    var at = 0
    while (at + size <= data.size) { take(data.copyOfRange(at, at + size)); at += size }
    rest = data.copyOfRange(at, data.size)
  }

  /** Ends the last phrase without waiting for a pause. */
  fun flush() { finish(); rest = FloatArray(0); frames.clear() }

  private fun take(frame: FloatArray) {
    val level = loudness(listOf(frame))
    // The floor follows the room: quickly down, slowly up, and hardly at all during speech.
    floor = max(.0008, if (level < floor) floor * .8 + level * .2 else floor * (if (talking) .9995 else .985) + level * (if (talking) .0005 else .015))
    val loud = level > max(.006, floor * (if (talking) 2.2 else 3.0))
    onLevel(((20 * log10(level + 1e-6) + 58) / 46).coerceIn(0.0, 1.0).toFloat())
    frames.add(frame)
    if (loud) { voiced++; quiet = 0; talking = true } else quiet++
    if (!talking) { if (frames.size > keep) frames.removeAt(0); return }
    // A click or a cough shorter than a syllable is not a phrase.
    if (quiet * FRAME >= pause) finish() else if (frames.size * FRAME >= MAX_PHRASE) cutLong()
  }

  private fun finish() {
    // Trailing silence beyond a short tail only slows the model down.
    val end = frames.size - max(0, quiet - ceil(TAIL / FRAME).toInt())
    if (talking && voiced * FRAME >= MIN_SPEECH) onPhrase(join(frames.subList(0, end)))
    frames = ArrayList(frames.takeLast(keep)); voiced = 0; quiet = 0; talking = false
  }

  private fun cutLong() {
    // Nobody paused: cut at the quietest moment of the last few seconds instead of inside a word.
    var at = frames.size - 1
    var lowest = Double.POSITIVE_INFINITY
    for (i in frames.size - (4 / FRAME).roundToInt() until frames.size - 5) {
      val value = loudness(frames.subList(i, i + 5))
      if (value < lowest) { lowest = value; at = i + 2 }
    }
    val later = ArrayList(frames.subList(at, frames.size))
    onPhrase(join(frames.subList(0, at)))
    frames = later; voiced = later.size; quiet = 0
  }

  private fun join(list: List<FloatArray>) = FloatArray(list.size * size).also { out -> list.forEachIndexed { i, frame -> frame.copyInto(out, i * size) } }

  private fun loudness(list: List<FloatArray>): Double {
    var sum = 0.0
    for (frame in list) for (value in frame) sum += value.toDouble() * value
    return sqrt(sum / (list.size * size))
  }

  private companion object {
    const val FRAME = .02
    const val PREROLL = .24
    const val TAIL = .3
    const val MIN_SPEECH = .16
    const val MAX_PHRASE = 28
  }
}
