package expo.modules.localflowkeyboard

import expo.modules.localflowkeyboard.notch.Spring
import expo.modules.localflowkeyboard.notch.Track
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The numbers are those of public/spring.js. */
class TrackTest {
  @Test fun `a movement goes a little too far and rests on its goal`() {
    val track = Track(3.35f); var furthest = 0f; var frames = 0
    track.aim(31f, Spring.GROW)
    while (track.step(.016f)) { furthest = maxOf(furthest, track.value); frames++; assertTrue(frames < 100) }
    assertTrue("$furthest", furthest > 31.2f && furthest < 32f); assertEquals(31f, track.value, 0f); assertFalse(track.step(.016f))
  }

  @Test fun `turned around it keeps its place and speed, whatever the length of the frames`() {
    val smooth = Track(3.35f); val rough = Track(3.35f)
    for ((track, frames) in listOf(smooth to 10, rough to 2)) { track.aim(31f, Spring.GROW); repeat(frames) { track.step(.1f / frames) } }
    assertEquals(smooth.value, rough.value, .001f); assertEquals(PLACE, smooth.value, .01f); assertEquals(SPEED, smooth.velocity, .5f)
    val speed = smooth.velocity; smooth.aim(3.35f, Spring.SHRINK); assertEquals(speed, smooth.velocity, 0f)
    smooth.step(.001f); assertTrue("Still on its way out", smooth.value > rough.value)
  }

  @Test fun `what leaves is gone after ninety milliseconds`() {
    val track = Track(1f); track.aim(0f, null)
    assertTrue(track.step(.045f)); assertEquals(.25f, track.value, .001f); assertFalse(track.step(.05f)); assertEquals(0f, track.value, 0f)
  }

  private companion object { const val PLACE = 19.675f; const val SPEED = 172.41f }
}
