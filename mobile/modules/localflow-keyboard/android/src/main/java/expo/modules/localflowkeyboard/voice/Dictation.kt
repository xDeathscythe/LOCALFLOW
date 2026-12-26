package expo.modules.localflowkeyboard.voice

import expo.modules.localflowkeyboard.link.LinkCrypto
import expo.modules.localflowkeyboard.link.Unreachable
import java.io.IOException
import java.util.concurrent.Executor

/** One phrase between the microphone and the field. [sound] is set only when it must not touch the disk. */
internal class Phrase(val id: String, var field: Int, val sound: ByteArray?) {
  var text: String? = null
  var sending = false
  var problem: Throwable? = null
}

/**
 * Sends phrases while the person keeps talking and writes their text in spoken order. A phrase belongs to the
 * field it was spoken into: when that field is gone it waits until the person asks for it somewhere else.
 * Everything except [record] runs on the main thread.
 */
internal class Dictation(
  private val store: PhraseStore,
  private val work: Executor,
  private val main: Executor,
  private val transcribe: (id: String, wav: ByteArray) -> String,
  private val cancel: (id: String) -> Unit,
  private val write: (String) -> Boolean,
  private val changed: () -> Unit,
) {
  private val phrases = store.ids().mapTo(ArrayList()) { Phrase(it, field = -1, sound = null) }
  var field = 0
    private set

  /** Phrases that go nowhere until the person decides. */
  val waiting get() = phrases.filter { !it.sending && (it.problem != null || it.field != field) }
  val writing get() = phrases.any { it.sending && it.field == field }

  fun leaveField() { field++ }

  /** Any thread. A [private] phrase, or one the disk refuses, stays in memory. */
  fun record(wav: ByteArray, field: Int, private: Boolean): Phrase {
    val id = "${System.currentTimeMillis()}-${LinkCrypto.encode(LinkCrypto.random(9))}"
    val kept = !private && try { store.keep(id, wav); true } catch (_: IOException) { false }
    return Phrase(id, field, if (kept) null else wav)
  }

  fun add(phrase: Phrase) { phrases += phrase; send(phrase); changed() }

  /** Sends or writes everything that waits, into the field that is open now. */
  fun retry() {
    for (phrase in waiting) { phrase.field = field; if (phrase.text == null) send(phrase) }
    deliver(); changed()
  }

  fun discard() {
    for (phrase in waiting) {
      forget(phrase)
      // The computer may still be working on a phrase whose answer was lost.
      if (phrase.text == null) work.execute { runCatching { cancel(phrase.id) } }
    }
    deliver(); changed()
  }

  private fun send(phrase: Phrase) {
    phrase.sending = true; phrase.problem = null
    work.execute {
      val result = runCatching { transcribe(phrase.id, phrase.sound ?: store.read(phrase.id)) }
      main.execute { finish(phrase, result) }
    }
  }

  private fun finish(phrase: Phrase, result: Result<String>) {
    phrase.sending = false
    phrase.text = result.getOrNull()
    phrase.problem = result.exceptionOrNull()
    // The computer answers again, so whatever the lost connection held back can go too.
    if (result.isSuccess) phrases.filter { it.field == field && it.problem is Unreachable }.forEach(::send)
    deliver(); changed()
  }

  private fun deliver() {
    for (phrase in phrases.filter { it.field == field }) {
      val text = phrase.text ?: return
      if (text.isNotEmpty() && !write(text)) return leaveField()
      forget(phrase)
    }
  }

  private fun forget(phrase: Phrase) { phrases -= phrase; store.forget(phrase.id) }
}
