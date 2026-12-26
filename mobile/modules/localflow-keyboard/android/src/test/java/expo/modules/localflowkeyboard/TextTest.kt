package expo.modules.localflowkeyboard

import android.text.InputType
import android.view.inputmethod.EditorInfo
import expo.modules.localflowkeyboard.voice.Field
import expo.modules.localflowkeyboard.voice.lastCharacter
import expo.modules.localflowkeyboard.voice.spaced
import org.junit.Assert.assertEquals
import org.junit.Assume.assumeTrue
import org.junit.Test

class TextTest {
  @Test fun `spaces follow the characters around the cursor`() {
    val cases = listOf(
      Triple("", "Dobar dan.", "") to "Dobar dan.",
      Triple("Dobar dan.", "Kako ste?", "") to " Kako ste?",
      Triple("Dobar dan. ", "Kako ste?", "") to "Kako ste?",
      Triple("prvi red\n", "drugi", "") to "drugi",
      Triple("zaista", ", mislim", "") to ", mislim",
      Triple("zaista", ".", "") to ".",
      Triple("Hola.", "¿Qué tal?", "") to " ¿Qué tal?",
      Triple("rekao je (", "tiho", ")") to "tiho",
      Triple("rekao je \"", "tiho", "\"") to "tiho",
      Triple("rekao je \"tiho\"", "i otišao", "") to " i otišao",
      Triple("«", "Привет", "»") to "Привет",
      Triple("مرحبا", "كيف حالك؟", "") to " كيف حالك؟",
      Triple("你好。", "你在哪里", "") to "你在哪里",
      Triple("今日は", "いい天気", "") to "いい天気",
      Triple("สวัสดี", "ครับ", "") to "ครับ",
      Triple("안녕하세요", "반갑습니다", "") to " 반갑습니다",
      Triple("pre", "novo", "posle") to " novo ",
      Triple("pre", "novo", ", posle") to " novo",
      Triple("👍", "važi", "") to " važi",
    )
    for ((around, expected) in cases) assertEquals("$around", expected, spaced(around.first, around.second, around.third))
  }

  @Test fun `delete takes one character as a reader sees it`() {
    assertEquals(0, lastCharacter(""))
    assertEquals(1, lastCharacter("ab"))
    assertEquals(2, lastCharacter("ok 👍"))
    assertEquals(2, lastCharacter("e\u0301".let { "caf$it" }))
    // Android and Java from 20 on know that several signs can be one character; Java 17 does not.
    assumeTrue(System.getProperty("java.specification.version")!!.toInt() >= 20)
    assertEquals("👨‍👩‍👧‍👦".length, lastCharacter("mi 👨‍👩‍👧‍👦"))
    assertEquals("🇷🇸".length, lastCharacter("🇷🇸"))
    assertEquals("👋🏽".length, lastCharacter("👋🏽"))
  }

  @Test fun `passwords are never recorded and private fields need a tap`() {
    val text = InputType.TYPE_CLASS_TEXT
    assertEquals(Field.OPEN, Field.of(text or InputType.TYPE_TEXT_VARIATION_SHORT_MESSAGE or InputType.TYPE_TEXT_FLAG_MULTI_LINE, EditorInfo.IME_ACTION_SEND))
    assertEquals(Field.OPEN, Field.of(InputType.TYPE_NULL, 0))
    for (variation in listOf(InputType.TYPE_TEXT_VARIATION_PASSWORD, InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD, InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD)) {
      assertEquals(Field.PASSWORD, Field.of(text or variation or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS, EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING))
    }
    assertEquals(Field.PASSWORD, Field.of(InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD, 0))
    assertEquals(Field.PRIVATE, Field.of(text, EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING))
  }
}
