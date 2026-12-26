package expo.modules.localflowkeyboard.voice

import java.lang.Character.UnicodeBlock
import java.lang.Character.UnicodeScript
import java.text.BreakIterator

/** Scripts written without spaces between words. */
private val unspaced = setOf(
  UnicodeScript.HAN, UnicodeScript.HIRAGANA, UnicodeScript.KATAKANA, UnicodeScript.BOPOMOFO, UnicodeScript.THAI,
  UnicodeScript.LAO, UnicodeScript.KHMER, UnicodeScript.MYANMAR, UnicodeScript.TIBETAN, UnicodeScript.JAVANESE, UnicodeScript.BALINESE,
)
private val wide = setOf(UnicodeBlock.CJK_SYMBOLS_AND_PUNCTUATION, UnicodeBlock.HALFWIDTH_AND_FULLWIDTH_FORMS)

private fun joins(point: Int) = UnicodeScript.of(point) in unspaced || UnicodeBlock.of(point) in wide

/** Whether a space belongs between text that is there and text that follows. Uses character properties, not a language. */
internal fun needsSpace(before: CharSequence, after: CharSequence): Boolean {
  if (before.isEmpty() || after.isEmpty()) return false
  val last = Character.codePointBefore(before, before.length)
  val next = Character.codePointAt(after, 0)
  if (blank(last) || blank(next) || joins(last) || joins(next)) return false
  val closes = when (Character.getType(next).toByte()) {
    Character.END_PUNCTUATION, Character.FINAL_QUOTE_PUNCTUATION -> true
    // The same mark can open or close. One that touches the next word opens it.
    Character.OTHER_PUNCTUATION -> after.drop(Character.charCount(next)).let { it.isEmpty() || blank(Character.codePointAt(it, 0)) }
    else -> false
  }
  val opens = when (Character.getType(last).toByte()) {
    Character.START_PUNCTUATION, Character.INITIAL_QUOTE_PUNCTUATION -> true
    Character.OTHER_PUNCTUATION -> before.dropLast(Character.charCount(last)).let { it.isEmpty() || blank(Character.codePointBefore(it, it.length)) }
    else -> false
  }
  return !closes && !opens
}

private fun blank(point: Int) = Character.isWhitespace(point) || Character.isSpaceChar(point)

/** The phrase with the spaces it needs between its neighbours. */
internal fun spaced(before: CharSequence, text: String, after: CharSequence) =
  (if (needsSpace(before, text)) " " else "") + text + (if (needsSpace(text, after)) " " else "")

/** Length of the last character as a reader sees it: a flag or a family emoji is one. */
internal fun lastCharacter(text: String): Int {
  val characters = BreakIterator.getCharacterInstance().apply { setText(text) }
  val end = characters.last()
  return if (end == 0) 0 else end - characters.previous()
}
