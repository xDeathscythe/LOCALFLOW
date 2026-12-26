package expo.modules.localflowkeyboard.link

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import org.json.JSONException
import java.io.File
import java.io.FileNotFoundException
import java.security.GeneralSecurityException
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Keeps the pairing in a file only this phone can open: its key never leaves the Android Keystore. */
internal object LinkStore {
  private const val KEY = "localflow.keyboard"
  private const val NONCE = 12
  private var client: LinkClient? = null
  private var loaded = false

  /** Reads the disk the first time, so not on the main thread. */
  @Synchronized fun client(context: Context): LinkClient? {
    if (!loaded) { client = read(context)?.let { open(context, it) }; loaded = true }
    return client
  }

  @Synchronized fun set(context: Context, link: Link?) {
    if (link == null) { file(context).delete(); keys().deleteEntry(KEY) } else write(context, link)
    client = link?.let { open(context, it) }
    loaded = true
  }

  private fun open(context: Context, link: Link): LinkClient {
    lateinit var opened: LinkClient
    opened = LinkClient(link) { synchronized(this) { if (client === opened) write(context, opened.link) } }
    return opened
  }

  private fun file(context: Context) = AtomicFile(File(context.noBackupFilesDir, "localflow-keyboard-link"))

  private fun write(context: Context, link: Link) {
    val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key()) }
    val sealed = cipher.iv + cipher.doFinal(link.json().toByteArray())
    val file = file(context)
    val out = file.startWrite()
    try { out.write(sealed); file.finishWrite(out) } catch (error: Exception) { file.failWrite(out); throw error }
  }

  private fun read(context: Context): Link? = try {
    val sealed = file(context).readFully()
    val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, sealed, 0, NONCE)) }
    Link.parse(String(cipher.doFinal(sealed, NONCE, sealed.size - NONCE)))
  } catch (_: FileNotFoundException) {
    null
  } catch (_: GeneralSecurityException) {
    null // The Keystore lost the key, for example after a restore. The app sets the link again when it starts.
  } catch (_: JSONException) {
    null
  }

  private fun keys() = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

  private fun key(): SecretKey = keys().getKey(KEY, null) as SecretKey? ?: KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
    init(
      KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build(),
    )
    generateKey()
  }
}
