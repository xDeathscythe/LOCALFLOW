package expo.modules.localflowkeyboard.voice

import java.io.File
import java.io.IOException

/** Sound of phrases whose text is not in a field yet, so that a lost connection or a closed app loses nothing. */
internal class PhraseStore(private val folder: File) {
  fun keep(id: String, wav: ByteArray) {
    if (!folder.isDirectory && !folder.mkdirs()) throw IOException("No room for the recording")
    val part = File(folder, "$id.part")
    part.writeBytes(wav)
    if (!part.renameTo(file(id))) throw IOException("The recording was not saved")
  }

  fun read(id: String) = file(id).readBytes()
  fun forget(id: String) { file(id).delete() }

  /** Oldest first: an id starts with the time it was spoken. */
  fun ids() = folder.list().orEmpty().filter { it.endsWith(".wav") }.map { it.removeSuffix(".wav") }.sorted()

  private fun file(id: String) = File(folder, "$id.wav")
}
