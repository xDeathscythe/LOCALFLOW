package expo.modules.localflowkeyboard

import expo.modules.localflowkeyboard.link.LinkCrypto
import org.json.JSONObject
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import java.io.File

/** The frames everyone agreed on: tests/fixtures/link-vectors.json. */
class LinkCryptoTest {
  private val vectors = JSONObject(File(repository, "tests/fixtures/link-vectors.json").readText())
  private val host = vectors.getJSONObject("host")
  private val phone = vectors.getJSONObject("phone")
  private val session = vectors.getJSONObject("session")
  private fun JSONObject.bytes(name: String) = LinkCrypto.decode(getString(name))
  private val shared = LinkCrypto.ecdh(phone.bytes("privateKey"), host.bytes("publicKey"))

  @Test fun `both sides reach the same secret`() {
    assertArrayEquals(vectors.bytes("ecdh"), shared)
    assertArrayEquals(vectors.bytes("ecdh"), LinkCrypto.ecdh(host.bytes("privateKey"), phone.bytes("publicKey")))
  }

  @Test fun `keys are derived as documented`() {
    assertArrayEquals(vectors.getJSONObject("pair").getJSONObject("request").bytes("key"), LinkCrypto.hkdf(shared, vectors.bytes("secret"), "localflow/pair/1"))
    assertArrayEquals(session.getJSONObject("request").bytes("key"), LinkCrypto.hkdf(shared, ByteArray(32), "localflow/device/1"))
    assertArrayEquals(session.bytes("sessionKey"), LinkCrypto.hkdf(shared, session.bytes("clientNonce") + session.bytes("hostNonce"), "localflow/session/1"))
  }

  @Test fun `every frame seals and opens byte for byte`() {
    val frames = listOf("pair" to "request", "pair" to "response", "session" to "request", "session" to "response", "call" to "request", "call" to "response", "call" to "empty")
    for ((group, name) in frames) {
      val frame = vectors.getJSONObject(group).getJSONObject(name)
      val sealed = LinkCrypto.seal(frame.bytes("key"), frame.getString("aad"), frame.getString("headerJson"), frame.bytes("payload"), frame.bytes("nonce"))
      assertArrayEquals("$group $name", frame.bytes("frame"), sealed)
      val opened = LinkCrypto.open(frame.bytes("key"), frame.getString("aad"), sealed)
      assertEquals(JSONObject(frame.getString("headerJson")).toString(), opened.header.toString())
      assertArrayEquals(frame.bytes("payload"), opened.payload)
    }
  }

  @Test fun `a frame changed or moved to another request does not open`() {
    val frame = vectors.getJSONObject("call").getJSONObject("response")
    val key = frame.bytes("key")
    val bytes = frame.bytes("frame")
    assertThrows(Exception::class.java) { LinkCrypto.open(key, "reply:call-0009", bytes) }
    assertThrows(Exception::class.java) { LinkCrypto.open(key, frame.getString("aad"), bytes.copyOf().also { it[20] = (it[20] + 1).toByte() }) }
    assertThrows(Exception::class.java) { LinkCrypto.open(key, frame.getString("aad"), bytes.copyOf(10)) }
  }

  @Test fun `a point off the curve is refused`() {
    val broken = host.bytes("publicKey").also { it[64] = (it[64] + 1).toByte() }
    assertThrows(Exception::class.java) { LinkCrypto.ecdh(phone.bytes("privateKey"), broken) }
  }
}
