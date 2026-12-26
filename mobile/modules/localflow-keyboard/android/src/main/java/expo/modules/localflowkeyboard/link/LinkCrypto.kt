package expo.modules.localflowkeyboard.link

import org.json.JSONObject
import java.math.BigInteger
import java.nio.ByteBuffer
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.SecureRandom
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPrivateKeySpec
import java.security.spec.ECPublicKeySpec
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlin.io.encoding.Base64

internal class Frame(val header: JSONObject, val payload: ByteArray)

/** Keys and frames from docs/link-protocol.md. */
internal object LinkCrypto {
  private const val NONCE = 12
  private const val TAG_BITS = 128
  private val base64 = Base64.UrlSafe.withPadding(Base64.PaddingOption.ABSENT_OPTIONAL)
  private val random = SecureRandom()
  // AlgorithmParameters knows curves by name only from Android 8, so the numbers come from a throwaway key.
  private val curve by lazy {
    val pair = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
    (pair.public as ECPublicKey).params
  }

  fun encode(bytes: ByteArray) = base64.encode(bytes)
  fun decode(text: String) = base64.decode(text)
  fun random(size: Int) = ByteArray(size).also(random::nextBytes)

  fun ecdh(privateKey: ByteArray, publicKey: ByteArray): ByteArray {
    require(privateKey.size == 32 && publicKey.size == 65 && publicKey[0].toInt() == 4) { "Not a P-256 key" }
    val point = ECPoint(BigInteger(1, publicKey.copyOfRange(1, 33)), BigInteger(1, publicKey.copyOfRange(33, 65)))
    val keys = KeyFactory.getInstance("EC")
    return KeyAgreement.getInstance("ECDH").run {
      init(keys.generatePrivate(ECPrivateKeySpec(BigInteger(1, privateKey), curve)))
      doPhase(keys.generatePublic(ECPublicKeySpec(point, curve)), true)
      generateSecret()
    }
  }

  /** HKDF-SHA256; 32 bytes of output are exactly one block. */
  fun hkdf(secret: ByteArray, salt: ByteArray, info: String) = hmac(hmac(salt, secret), info.toByteArray() + 1)

  private fun hmac(key: ByteArray, data: ByteArray): ByteArray =
    Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(key, "HmacSHA256")); doFinal(data) }

  fun seal(key: ByteArray, aad: String, header: String, payload: ByteArray = ByteArray(0), nonce: ByteArray = random(NONCE)): ByteArray {
    val head = header.toByteArray()
    val plain = ByteBuffer.allocate(4 + head.size + payload.size).putInt(head.size).put(head).put(payload).array()
    return nonce + cipher(Cipher.ENCRYPT_MODE, key, nonce, aad).doFinal(plain)
  }

  /** Throws when the frame was made with another key, for another request, or changed on the way. */
  fun open(key: ByteArray, aad: String, frame: ByteArray): Frame {
    require(frame.size >= NONCE + TAG_BITS / 8 + 4) { "Not a frame" }
    val plain = cipher(Cipher.DECRYPT_MODE, key, frame.copyOf(NONCE), aad).doFinal(frame, NONCE, frame.size - NONCE)
    val length = ByteBuffer.wrap(plain).int
    require(length in 0..plain.size - 4) { "Not a frame" }
    return Frame(JSONObject(String(plain, 4, length)), plain.copyOfRange(4 + length, plain.size))
  }

  private fun cipher(mode: Int, key: ByteArray, nonce: ByteArray, aad: String): Cipher = Cipher.getInstance("AES/GCM/NoPadding").apply {
    init(mode, SecretKeySpec(key, "AES"), GCMParameterSpec(TAG_BITS, nonce))
    updateAAD(aad.toByteArray())
  }
}
