package expo.modules.localflowkeyboard.link

import org.json.JSONArray
import org.json.JSONObject

/** What pairing in the app leaves for the keyboard. */
internal class Link(
  val deviceId: String,
  val hostId: String,
  val hostKey: ByteArray,
  val privateKey: ByteArray,
  val endpoints: List<String>,
  val computer: String,
  val language: String,
  val cleanup: String,
) {
  fun json(): String = JSONObject()
    .put("deviceId", deviceId).put("hostId", hostId)
    .put("hostKey", LinkCrypto.encode(hostKey)).put("privateKey", LinkCrypto.encode(privateKey))
    .put("endpoints", JSONArray(endpoints)).put("computer", computer)
    .put("language", language).put("cleanup", cleanup).toString()

  fun at(endpoints: List<String>) = Link(deviceId, hostId, hostKey, privateKey, endpoints, computer, language, cleanup)

  companion object {
    fun parse(json: String) = JSONObject(json).run {
      Link(
        getString("deviceId"), getString("hostId"),
        LinkCrypto.decode(getString("hostKey")), LinkCrypto.decode(getString("privateKey")),
        getJSONArray("endpoints").strings(), optString("computer"), optString("language"), optString("cleanup"),
      )
    }
  }
}

internal fun JSONArray.strings() = (0 until length()).map(::getString)
