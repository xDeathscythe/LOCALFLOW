package expo.modules.localflowkeyboard.voice

import android.text.InputType
import android.view.inputmethod.EditorInfo

internal enum class Field {
  OPEN,
  /** Asks keyboards to learn nothing: only a deliberate tap records, and nothing is written to disk. */
  PRIVATE,
  /** Never recorded. */
  PASSWORD;

  companion object {
    fun of(inputType: Int, imeOptions: Int) = when {
      inputType and (InputType.TYPE_MASK_CLASS or InputType.TYPE_MASK_VARIATION) in passwords -> PASSWORD
      imeOptions and EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING != 0 -> PRIVATE
      else -> OPEN
    }

    private val passwords = setOf(
      InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD,
      InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD,
      InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD,
      InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD,
    )
  }
}
