package expo.modules.localflowkeyboard.link

import okhttp3.Call
import okhttp3.Callback
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import org.json.JSONException
import org.json.JSONObject
import java.io.IOException
import java.io.InterruptedIOException
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit

/** The phone's side of docs/link-protocol.md. Every function blocks; none may run on the main thread. */
internal class LinkClient(link: Link, private val onEndpoints: (List<String>) -> Unit = {}) {
  @Volatile var link = link
    private set
  private class Session(val id: String, val key: ByteArray, val endpoint: String)
  private class Reply(val status: Int, val body: ByteArray)

  private val shared by lazy { LinkCrypto.ecdh(link.privateKey, link.hostKey) }
  private val deviceKey by lazy { LinkCrypto.hkdf(shared, ByteArray(32), "localflow/device/1") }
  private var session: Session? = null

  /** Finds the computer and opens a session, unless one is open. */
  fun connect() { session() }

  /** The same [requestId] joins the running job on the computer, so sending a phrase again is safe. */
  fun transcribe(requestId: String, wav: ByteArray): String {
    val args = JSONObject().put("requestId", requestId).put("mime", "audio/wav")
    if (link.language.isNotEmpty()) args.put("language", link.language)
    if (link.cleanup.isNotEmpty()) args.put("cleanup", link.cleanup)
    val end = System.nanoTime() + TimeUnit.MINUTES.toNanos(5)
    var value = call("transcribe", args, wav)
    while (!value.optBoolean("done")) {
      if (System.nanoTime() > end) throw Refused("${link.computer} is still working on this phrase.", "slow")
      value = try {
        call("transcribe.wait", JSONObject().put("requestId", requestId))
      } catch (error: Refused) {
        // LocalFlow restarted there and forgot the phrase; this phone still has it.
        if (error.code == "gone") call("transcribe", args, wav) else throw error
      }
    }
    return value.getJSONObject("result").getString("text").trim()
  }

  fun cancel(requestId: String) { call("transcribe.cancel", JSONObject().put("requestId", requestId)) }

  private fun call(op: String, args: JSONObject, payload: ByteArray = ByteArray(0)): JSONObject {
    var again = true
    while (true) {
      val session = session()
      val problem = try {
        return ask(session, op, args, payload)
      } catch (error: Refused) {
        if (error.code != "session") throw error
        error
      } catch (error: InterruptedIOException) {
        if (Thread.interrupted()) throw error
        Unreachable(error)
      } catch (error: IOException) {
        Unreachable(error)
      }
      // The session ran out, or the phone moved to another network: find the computer again, once.
      synchronized(this) { if (this.session === session) this.session = null }
      if (!again) throw problem
      again = false
    }
  }

  private fun ask(session: Session, op: String, args: JSONObject, payload: ByteArray): JSONObject {
    val id = LinkCrypto.encode(LinkCrypto.random(12))
    val header = JSONObject().put("id", id).put("op", op).put("args", args)
    val reply = post(http, "${session.endpoint}/link/call", "x-lf-session", session.id, LinkCrypto.seal(session.key, "call:${session.id}", header.toString(), payload))
    if (reply.status != 200) throw refusal(reply)
    val answer = opened { LinkCrypto.open(session.key, "reply:$id", reply.body).header }
    if (!answer.optBoolean("ok")) throw Refused(answer.optString("error"), answer.optString("code"))
    return answer.optJSONObject("value") ?: JSONObject()
  }

  @Synchronized private fun session() = session ?: open().also { session = it }

  /** Asks every known address at once. The first that proves to be the paired computer is used. */
  private fun open(): Session {
    val answers = LinkedBlockingQueue<Result<String>>()
    val calls = link.endpoints.mapNotNull { it.toHttpUrlOrNull()?.resolve("/link/hello")?.let { url -> it to url } }.map { (endpoint, url) ->
      quick.newCall(Request.Builder().url(url).build()).also {
        it.enqueue(object : Callback {
          override fun onFailure(call: Call, e: IOException) { answers.put(Result.failure(e)) }
          override fun onResponse(call: Call, response: Response) {
            answers.put(runCatching {
              val host = JSONObject(String(response.use(::bytes))).optString("hostId")
              if (host == link.hostId) endpoint.trimEnd('/') else throw IOException("Another computer answered")
            })
          }
        })
      }
    }
    var refused: LinkException? = null
    var failed: Exception? = null
    try {
      repeat(calls.size) {
        try {
          return start(answers.take().getOrThrow())
        } catch (error: InterruptedException) {
          throw InterruptedIOException()
        } catch (error: LinkException) {
          refused = error
        } catch (error: Exception) {
          failed = error // An address that fails says nothing about the others.
        }
      }
    } finally {
      calls.forEach(Call::cancel)
    }
    throw refused ?: Unreachable(failed)
  }

  private fun start(endpoint: String): Session {
    val nonce = LinkCrypto.random(32)
    val name = LinkCrypto.encode(nonce)
    val hello = nonce + LinkCrypto.seal(deviceKey, "session:${link.deviceId}:$name", "{}")
    val reply = post(quick, "$endpoint/link/session", "x-lf-device", link.deviceId, hello)
    if (reply.status != 200) throw refusal(reply)
    return opened {
      val header = LinkCrypto.open(deviceKey, "session-ok:$name", reply.body).header
      // The address in use stays, even when the computer does not know that it leads there.
      val endpoints = (header.optJSONArray("endpoints")?.strings().orEmpty() + endpoint).distinct()
      if (endpoints != link.endpoints) { link = link.at(endpoints); onEndpoints(endpoints) }
      Session(header.getString("session"), LinkCrypto.hkdf(shared, nonce + LinkCrypto.decode(header.getString("nonce")), "localflow/session/1"), endpoint)
    }
  }

  /** Whatever is wrong with a reply that does not open, it did not come from the paired computer. */
  private inline fun <T> opened(read: () -> T): T = try { read() } catch (error: Exception) { throw Unreachable(error) }

  private fun refusal(reply: Reply): LinkException {
    val body = try { JSONObject(String(reply.body)) } catch (_: JSONException) { JSONObject() }
    val code = body.optString("code")
    if (reply.status == 401 && code == "unpaired") return Unpaired()
    return if (code.isEmpty() && reply.status >= 500) Unreachable() else Refused(body.optString("error"), code)
  }

  private fun post(client: OkHttpClient, url: String, header: String, value: String, body: ByteArray): Reply {
    val request = Request.Builder().url(url).header(header, value).post(body.toRequestBody(binary)).build()
    return client.newCall(request).execute().use { Reply(it.code, bytes(it)) }
  }

  private companion object {
    const val LARGEST_REPLY = 8L shl 20
    val binary = "application/octet-stream".toMediaType()
    // A repeated request id is refused, so sending again is this class's decision, with a new frame.
    val http = OkHttpClient.Builder().retryOnConnectionFailure(false).followRedirects(false)
      .connectTimeout(4, TimeUnit.SECONDS).writeTimeout(15, TimeUnit.SECONDS).readTimeout(30, TimeUnit.SECONDS).build()
    // A dead address fails at connecting. A computer that is only busy gets more time.
    val quick = http.newBuilder().callTimeout(10, TimeUnit.SECONDS).build()

    fun bytes(response: Response): ByteArray {
      val source = response.body!!.source()
      if (source.request(LARGEST_REPLY + 1)) throw IOException("The answer is too long")
      return source.readByteArray()
    }
  }
}
