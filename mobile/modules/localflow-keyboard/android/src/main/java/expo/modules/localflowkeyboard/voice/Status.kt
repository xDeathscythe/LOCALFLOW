package expo.modules.localflowkeyboard.voice

import expo.modules.localflowkeyboard.link.Refused
import expo.modules.localflowkeyboard.link.Unpaired
import expo.modules.localflowkeyboard.link.Unreachable

internal enum class Action(val label: String) {
  ALLOW("Allow"), OPEN("Open LocalFlow"), RETRY("Retry"), INSERT("Insert"), DISCARD("Discard"), SAVE("Save to a page")
}

/** The one line above the stone and what can be done about it. */
internal data class Status(val text: String, val actions: List<Action> = emptyList())

internal enum class Listening { NO, HELD, LATCHED }

internal class Situation(
  val field: Field,
  val listening: Listening = Listening.NO,
  val microphone: Boolean = true,
  /** The computer's name; null while the phone is not paired. */
  val computer: String? = null,
  val problem: Throwable? = null,
  val waiting: Int = 0,
  val writing: Boolean = false,
  val notice: String? = null,
)

internal fun statusOf(now: Situation): Status {
  val computer = now.computer.orEmpty().ifEmpty { "Your computer" }
  val phrases = if (now.waiting == 1) "1 phrase is" else "${now.waiting} phrases are"
  val away = "$computer is not reachable"
  return when {
    now.listening != Listening.NO && now.problem is Unreachable -> Status("Listening. $away, so phrases are kept")
    now.listening == Listening.HELD -> Status("Listening")
    now.listening == Listening.LATCHED -> Status("Listening. Tap to stop")
    now.field == Field.PASSWORD -> Status("Dictation is off in password fields")
    !now.microphone -> Status("LocalFlow needs the microphone", listOf(Action.ALLOW))
    now.computer == null -> Status("Pair this phone with your computer first", listOf(Action.OPEN))
    now.problem is Unpaired -> Status("$computer no longer knows this phone", listOf(Action.OPEN))
    now.waiting > 0 && now.problem == null -> Status("$phrases waiting", listOf(Action.INSERT, Action.DISCARD))
    now.waiting > 0 -> Status(if (now.problem is Unreachable) "$away. $phrases kept" else reason(now.problem), listOf(Action.RETRY, Action.DISCARD))
    now.problem != null -> Status(if (now.problem is Unreachable) away else reason(now.problem), listOf(Action.RETRY))
    now.writing -> Status("Writing")
    now.notice != null -> Status(now.notice)
    now.field == Field.PRIVATE -> Status("Private field. Tap to talk")
    else -> Status("Hold to talk")
  }
}

/** The computer explains itself in a sentence; anything else is our own fault. */
private fun reason(problem: Throwable?) = (problem as? Refused)?.message?.ifEmpty { null } ?: "That phrase could not be written"
