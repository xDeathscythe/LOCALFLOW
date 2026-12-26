package expo.modules.localflowkeyboard

import expo.modules.localflowkeyboard.link.Link
import expo.modules.localflowkeyboard.link.LinkClient
import expo.modules.localflowkeyboard.link.Refused
import expo.modules.localflowkeyboard.link.Unpaired
import expo.modules.localflowkeyboard.link.Unreachable
import expo.modules.localflowkeyboard.voice.SAMPLE_RATE
import expo.modules.localflowkeyboard.voice.wav
import org.json.JSONArray
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit

/** The keyboard's client against the real host in host/link, with a pretend speech model (tests/keyboard-host.mjs). */
class LinkHostTest {
  private val host = ProcessBuilder("node", "tests/keyboard-host.mjs").directory(repository).redirectError(ProcessBuilder.Redirect.INHERIT).start()
  private val lines = host.inputStream.bufferedReader()
  private val link = Link.parse(lines.readLine())
  private val phrase = wav(FloatArray(SAMPLE_RATE))
  private fun tell(command: String): String { host.outputStream.run { write("$command\n".toByteArray()); flush() }; return lines.readLine() }

  @After fun stop() {
    runCatching { host.outputStream.run { write("quit\n".toByteArray()); flush() } }
    if (!host.waitFor(5, TimeUnit.SECONDS)) host.destroyForcibly()
  }

  @Test fun `a phrase comes back as text, once`() {
    val client = LinkClient(Link(link.deviceId, link.hostId, link.hostKey, link.privateKey, link.endpoints, link.computer, "sr", "light"))
    assertEquals("Dobar dan, ovo je prva rečenica.", client.transcribe("phrase-0001", phrase))
    assertEquals("Sent again, it is not transcribed again", "Dobar dan, ovo je prva rečenica.", client.transcribe("phrase-0001", phrase))
    val calls = JSONArray(tell("calls"))
    assertEquals(1, calls.length())
    calls.getJSONObject(0).run {
      assertEquals(1.0, getDouble("seconds"), 0.0); assertEquals(16000, getInt("rate")); assertEquals("sr", getString("language")); assertEquals("light", getString("cleanup"))
    }
  }

  @Test fun `the first address that is the paired computer wins`() {
    var kept = emptyList<String>()
    val client = LinkClient(link.at(listOf("not an address", "http://127.0.0.1:9", "http://192.0.2.1:47811") + link.endpoints)) { kept = it }
    val start = System.nanoTime()
    client.connect()
    assertTrue("Dead addresses do not hold it up", System.nanoTime() - start < TimeUnit.SECONDS.toNanos(3))
    assertTrue("The address in use stays known: $kept", link.endpoints.single() in kept && kept.size > 1)
    assertEquals(kept, client.link.endpoints)
  }

  @Test fun `another computer at the address is not used`() {
    val other = Link(link.deviceId, "someone-else", link.hostKey, link.privateKey, link.endpoints, link.computer, "", "")
    assertThrows(Unreachable::class.java) { LinkClient(other).connect() }
  }

  @Test fun `a restarted computer gets a new session by itself`() {
    val client = LinkClient(link)
    client.transcribe("phrase-0001", phrase)
    tell("restart")
    assertEquals("A ovo je druga.", client.transcribe("phrase-0002", phrase))
  }

  @Test fun `a model slower than one answer is waited for`() {
    tell("slow 21000")
    assertEquals("Dobar dan, ovo je prva rečenica.", LinkClient(link).transcribe("phrase-0001", phrase))
  }

  @Test fun `a cancelled phrase stops there`() {
    val client = LinkClient(link)
    tell("slow 15000")
    val text = CompletableFuture.supplyAsync { runCatching { client.transcribe("phrase-0001", phrase) }.exceptionOrNull() }
    Thread.sleep(700); client.cancel("phrase-0001")
    assertTrue((text.get(5, TimeUnit.SECONDS) as Refused).code == "cancelled")
  }

  @Test fun `a removed phone hears it and a stopped computer is unreachable`() {
    val client = LinkClient(link)
    client.connect(); tell("remove")
    assertThrows(Unpaired::class.java) { client.transcribe("phrase-0001", phrase) }
    stop()
    assertThrows(Unreachable::class.java) { LinkClient(link).connect() }
  }
}
