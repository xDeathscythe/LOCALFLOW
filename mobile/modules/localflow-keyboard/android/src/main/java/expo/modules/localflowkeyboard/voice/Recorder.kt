package expo.modules.localflowkeyboard.voice

import android.annotation.SuppressLint
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Build
import android.os.SystemClock
import kotlin.concurrent.thread

/** Holds the microphone from [start] until [stop]. All callbacks come on the recording thread. */
internal class Recorder(
  private val onStart: () -> Unit,
  private val onLevel: (Float) -> Unit,
  private val onPhrase: (wav: ByteArray) -> Unit,
  private val onEnd: (Problem?) -> Unit,
) {
  enum class Problem { UNAVAILABLE, SILENCED }

  @Volatile private var end = Long.MAX_VALUE

  fun start() { thread(name = "LocalFlow microphone", priority = Thread.MAX_PRIORITY) { onEnd(record()) } }

  /** The last syllable is still on its way when the finger leaves the stone. [now] drops it: the keyboard is gone. */
  fun stop(now: Boolean = false) { end = if (now) 0 else minOf(end, SystemClock.elapsedRealtime() + LAST_SYLLABLE) }

  @SuppressLint("MissingPermission") // The keyboard checks it before every recording.
  private fun record(): Problem? {
    val splitter = PhraseSplitter(SAMPLE_RATE, onPhrase = { onPhrase(wav(it)) }, onLevel = onLevel)
    var microphone: AudioRecord? = null
    try {
      val room = AudioRecord.getMinBufferSize(SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
      microphone = AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(room, SAMPLE_RATE))
      microphone.startRecording()
      if (microphone.recordingState != AudioRecord.RECORDSTATE_RECORDING) return Problem.UNAVAILABLE
      onStart()
      val chunk = ShortArray(CHUNK)
      var reads = 0
      while (SystemClock.elapsedRealtime() < end) {
        val count = microphone.read(chunk, 0, CHUNK)
        if (count < 0) return Problem.UNAVAILABLE
        splitter.push(FloatArray(count) { chunk[it] / 32768f })
        // Android gives another app the microphone by handing this one silence.
        if (++reads % 25 == 0 && Build.VERSION.SDK_INT >= 29 && microphone.activeRecordingConfiguration?.isClientSilenced == true) return Problem.SILENCED
      }
      return null
    } catch (_: RuntimeException) {
      return Problem.UNAVAILABLE // AudioRecord reports a missing, busy or lost microphone this way.
    } finally {
      microphone?.release()
      splitter.flush()
    }
  }

  private companion object {
    const val CHUNK = SAMPLE_RATE / 50
    const val LAST_SYLLABLE = 150L
  }
}
