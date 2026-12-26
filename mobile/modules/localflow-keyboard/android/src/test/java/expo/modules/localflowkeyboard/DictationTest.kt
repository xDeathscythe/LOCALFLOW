package expo.modules.localflowkeyboard

import expo.modules.localflowkeyboard.link.Refused
import expo.modules.localflowkeyboard.link.Unpaired
import expo.modules.localflowkeyboard.link.Unreachable
import expo.modules.localflowkeyboard.voice.Action
import expo.modules.localflowkeyboard.voice.Dictation
import expo.modules.localflowkeyboard.voice.Field
import expo.modules.localflowkeyboard.voice.Listening
import expo.modules.localflowkeyboard.voice.PhraseStore
import expo.modules.localflowkeyboard.voice.Situation
import expo.modules.localflowkeyboard.voice.Status
import expo.modules.localflowkeyboard.voice.statusOf
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.util.concurrent.Executor

class DictationTest {
  @get:Rule val disk = TemporaryFolder()
  private val written = mutableListOf<String>()
  private val cancelled = mutableListOf<String>()
  /** Work waits here, so each test decides which answer arrives first. */
  private val work = mutableListOf<Runnable>()
  private var offline = false
  private var fieldOpen = true
  private val store by lazy { PhraseStore(disk.root) }

  private fun dictation() = Dictation(
    store, work = { work += it }, main = Executor(Runnable::run),
    transcribe = { _, wav -> if (offline) throw Unreachable() else String(wav) },
    cancel = { cancelled += it }, write = { if (fieldOpen) written.add(it) else false }, changed = {},
  )
  private fun Dictation.say(text: String, private: Boolean = false) = record(text.toByteArray(), field, private).also(::add)
  private fun answer(index: Int = 0) = work.removeAt(index).run()
  private fun answerAll() { while (work.isNotEmpty()) answer() }

  @Test fun `text is written in spoken order whatever arrives first`() = dictation().run {
    say("one"); say("two"); say("three")
    answer(1); assertEquals(emptyList<String>(), written)
    answer(0); assertEquals(listOf("one", "two"), written)
    answerAll(); assertEquals(listOf("one", "two", "three"), written)
    assertEquals(emptyList<String>(), store.ids())
  }

  @Test fun `a phrase without words writes nothing and holds nothing back`() = dictation().run {
    say(""); say("two"); answerAll()
    assertEquals(listOf("two"), written); assertEquals(0, waiting.size)
  }

  @Test fun `a phrase that could not be sent is kept and offered again`() = dictation().run {
    offline = true; say("one"); say("two"); answerAll()
    assertEquals(2, waiting.size); assertEquals(2, store.ids().size); assertEquals(emptyList<String>(), written)
    offline = false; retry(); answer(1); answerAll()
    assertEquals(listOf("one", "two"), written); assertEquals(emptyList<String>(), store.ids())
  }

  @Test fun `an answer after a lost connection sends the held phrases by itself`() = dictation().run {
    offline = true; say("one"); answerAll()
    offline = false; say("two"); answerAll()
    assertEquals(listOf("one", "two"), written)
  }

  @Test fun `text for a field that is gone waits for the person`() = dictation().run {
    say("for the first chat"); leaveField(); answerAll()
    assertEquals(emptyList<String>(), written); assertEquals(1, waiting.size)
    say("for the second chat"); answerAll()
    assertEquals(listOf("for the second chat"), written)
    retry(); assertEquals("for the first chat", written.last())
  }

  @Test fun `text a field refuses is not lost`() = dictation().run {
    fieldOpen = false; say("one"); answerAll()
    assertEquals(1, waiting.size)
    fieldOpen = true; retry(); assertEquals(listOf("one"), written)
  }

  @Test fun `phrases outlive the keyboard and can be thrown away`() {
    offline = true
    val first = dictation().say("one"); answerAll()
    dictation().run {
      assertEquals(1, waiting.size)
      discard(); answerAll()
      assertEquals(0, waiting.size); assertEquals(emptyList<String>(), store.ids()); assertEquals(listOf(first.id), cancelled)
    }
  }

  @Test fun `a private phrase never touches the disk`() = dictation().run {
    offline = true
    val phrase = say("secret", private = true); answerAll()
    assertEquals(emptyList<String>(), store.ids()); assertArrayEquals("secret".toByteArray(), phrase.sound)
    offline = false; retry(); answerAll(); assertEquals(listOf("secret"), written)
  }

  @Test fun `a phrase id is one the computer accepts`() = dictation().run {
    assertTrue(say("one").id.matches(Regex("[A-Za-z0-9_-]{8,100}")))
  }

  @Test fun `the status says what happens and what can be done`() {
    fun says(text: String, vararg actions: Action, now: Situation) = assertEquals(Status(text, actions.toList()), statusOf(now))
    val name = "Eventide"
    says("Hold to talk", now = Situation(Field.OPEN, computer = name))
    says("Listening", now = Situation(Field.OPEN, Listening.HELD, computer = name))
    says("Listening. Tap to stop", now = Situation(Field.OPEN, Listening.LATCHED, computer = name))
    says("Listening. Eventide is not reachable, so phrases are kept", now = Situation(Field.OPEN, Listening.HELD, computer = name, problem = Unreachable()))
    says("Eventide is not reachable", Action.RETRY, now = Situation(Field.OPEN, computer = name, problem = Unreachable()))
    says("Eventide is not reachable. 2 phrases are kept", Action.RETRY, Action.DISCARD, now = Situation(Field.OPEN, computer = name, problem = Unreachable(), waiting = 2))
    says("1 phrase is waiting", Action.INSERT, Action.DISCARD, now = Situation(Field.OPEN, computer = name, waiting = 1))
    says("No speech model.", Action.RETRY, Action.DISCARD, now = Situation(Field.OPEN, computer = name, problem = Refused("No speech model.", "failed"), waiting = 1))
    says("LocalFlow needs the microphone", Action.ALLOW, now = Situation(Field.OPEN, microphone = false, computer = name))
    says("Pair this phone with your computer first", Action.OPEN, now = Situation(Field.OPEN))
    says("Eventide no longer knows this phone", Action.OPEN, now = Situation(Field.OPEN, computer = name, problem = Unpaired()))
    says("Dictation is off in password fields", now = Situation(Field.PASSWORD, computer = name))
    says("Private field. Tap to talk", now = Situation(Field.PRIVATE, computer = name))
  }
}
