package expo.modules.localflowkeyboard.voice

import java.nio.ByteBuffer
import java.nio.ByteOrder

/** The microphone is opened at the rate the speech models read, so nothing is resampled. */
internal const val SAMPLE_RATE = 16000

/** A mono 16-bit WAV file. */
internal fun wav(samples: FloatArray): ByteArray {
  val length = samples.size * 2
  val out = ByteBuffer.allocate(44 + length).order(ByteOrder.LITTLE_ENDIAN)
  out.put("RIFF".toByteArray()).putInt(36 + length).put("WAVEfmt ".toByteArray()).putInt(16)
    .putShort(1).putShort(1).putInt(SAMPLE_RATE).putInt(SAMPLE_RATE * 2).putShort(2).putShort(16)
    .put("data".toByteArray()).putInt(length)
  for (value in samples) out.putShort((value.coerceIn(-1f, 1f) * 32767).toInt().toShort())
  return out.array()
}
