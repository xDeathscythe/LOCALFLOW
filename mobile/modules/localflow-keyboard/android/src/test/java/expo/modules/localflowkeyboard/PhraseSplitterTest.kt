package expo.modules.localflowkeyboard

import expo.modules.localflowkeyboard.voice.PhraseSplitter
import expo.modules.localflowkeyboard.voice.SAMPLE_RATE
import expo.modules.localflowkeyboard.voice.wav
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs
import kotlin.math.sin

/** The cases of tests/phrases.test.mjs. */
class PhraseSplitterTest {
  private var seed = 7L
  private fun noise(): Double { seed = seed * 16807 % 2147483647; return seed / 2147483647.0 * 2 - 1 }
  private fun speech(seconds: Double, gain: Double = .2) = FloatArray((seconds * SAMPLE_RATE).toInt()) { (gain * sin(it * .09) * (.6 + .4 * sin(it * .0025))).toFloat() }
  private fun room(seconds: Double, gain: Double = .002) = FloatArray((seconds * SAMPLE_RATE).toInt()) { (gain * noise()).toFloat() }
  private fun seconds(samples: FloatArray) = samples.size.toDouble() / SAMPLE_RATE

  private fun run(vararg parts: FloatArray, levels: MutableList<Float> = mutableListOf()): List<FloatArray> {
    val phrases = mutableListOf<FloatArray>()
    val splitter = PhraseSplitter(SAMPLE_RATE, onPhrase = phrases::add, onLevel = levels::add)
    for (part in parts) for (at in part.indices step 1111) splitter.push(part.copyOfRange(at, minOf(part.size, at + 1111)))
    splitter.flush()
    return phrases
  }

  @Test fun `a pause ends a phrase and a breath does not`() {
    val levels = mutableListOf<Float>()
    val phrases = run(room(1.0), speech(1.5), room(1.2), speech(.8), room(.3), speech(.9), room(1.4), speech(2.0), levels = levels)
    assertEquals(3, phrases.size)
    assertTrue("Silence around a phrase stays short: ${seconds(phrases[0])}", seconds(phrases[0]) in 1.7..2.4)
    assertTrue(levels.all { it in 0f..1f } && levels.max() > .5f)
  }

  @Test fun `an empty room is not a phrase`() = assertEquals(0, run(room(5.0)).size)
  @Test fun `a noisy room still has pauses`() = assertEquals(2, run(room(2.0, .02), speech(1.0), room(1.5, .02), speech(1.0), room(1.0, .02)).size)
  @Test fun `a click is not a phrase`() = assertEquals(0, run(room(1.0), speech(.06), room(2.0)).size)

  @Test fun `talking without a pause is cut and nothing is lost`() {
    val long = run(room(1.0), speech(70.0))
    assertTrue(long.size >= 2 && long.all { seconds(it) <= 28.5 })
    assertTrue(abs(long.sumOf(::seconds) - 70) < 1)
  }

  @Test fun `real speech gives the phrases the desktop finds`() {
    val file = File(repository, "tests/fixtures/dictation.wav").readBytes()
    val header = ByteBuffer.wrap(file).order(ByteOrder.LITTLE_ENDIAN)
    val rate = header.getInt(24)
    val channels = header.getShort(22).toInt()
    val start = String(file, 0, 200, Charsets.ISO_8859_1).indexOf("data") + 8
    val samples = FloatArray((file.size - start) / 2 / channels) { header.getShort(start + it * 2 * channels) / 32768f }
    val found = mutableListOf<String>()
    val splitter = PhraseSplitter(rate, onPhrase = { found += "%.3f".format(java.util.Locale.ROOT, it.size.toDouble() / rate) })
    for (at in samples.indices step 2048) splitter.push(samples.copyOfRange(at, minOf(samples.size, at + 2048)))
    splitter.flush()
    val script = "import{readFileSync}from'node:fs';import{createPhraseSplitter as c}from'./src/lib/phrases.mjs';" +
      "const f=readFileSync('tests/fixtures/dictation.wav'),r=f.readUInt32LE(24),n=f.readUInt16LE(22),s=f.indexOf('data')+8,o=[];" +
      "const x=Float32Array.from({length:Math.floor((f.length-s)/2/n)},(_,i)=>f.readInt16LE(s+i*2*n)/32768),p=c({sampleRate:r,onPhrase:v=>o.push((v.length/r).toFixed(3))});" +
      "for(let i=0;i<x.length;i+=2048)p.push(x.subarray(i,i+2048));p.flush();console.log(o.join(' '))"
    val desktop = ProcessBuilder("node", "--input-type=module", "-e", script).directory(repository).redirectError(ProcessBuilder.Redirect.INHERIT).start()
    assertEquals(desktop.inputStream.bufferedReader().readText().trim(), found.joinToString(" "))
    assertTrue(found.isNotEmpty())
  }

  @Test fun `a phrase becomes a 16 kHz mono file`() {
    val file = ByteBuffer.wrap(wav(floatArrayOf(0f, .5f, -1f, 2f))).order(ByteOrder.LITTLE_ENDIAN)
    assertEquals(16000, file.getInt(24)); assertEquals(1, file.getShort(22).toInt()); assertEquals(52, file.capacity()); assertEquals(8, file.getInt(40))
    assertEquals(listOf(0, 16383, -32767, 32767), (0..3).map { file.getShort(44 + it * 2).toInt() })
  }
}
