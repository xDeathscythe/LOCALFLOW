package expo.modules.localflowkeyboard.notch

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.drawable.GradientDrawable
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.Button
import android.widget.FrameLayout
import android.widget.TextView
import expo.modules.localflowkeyboard.notch.Notch.Companion.CARD
import expo.modules.localflowkeyboard.notch.Notch.Companion.CONTENT
import expo.modules.localflowkeyboard.notch.Notch.Companion.ON_ACTIVE
import expo.modules.localflowkeyboard.notch.Notch.Companion.SLOT
import expo.modules.localflowkeyboard.voice.Action
import expo.modules.localflowkeyboard.voice.Status

/** What stands on the card beside the buttons: a small line, a larger one, and two buttons. The green of the first is drawn by the pane. */
@SuppressLint("ViewConstructor", "RtlHardcoded") // Sides of the phone, not of the text.
internal class NotchWords(context: Context, private val notch: Notch) : FrameLayout(context) {
  private val about = TextView(context).apply { textSize = 12.5f; maxLines = 1; ellipsize = TextUtils.TruncateAt.END; includeFontPadding = false }
  private val text = TextView(context).apply { textSize = 15f; paint.isFakeBoldText = true; ellipsize = TextUtils.TruncateAt.END; includeFontPadding = false; maxLines = if (resources.configuration.fontScale > 1.1f) 2 else 3 }
  private val main = button()
  private val other = button()

  init { alpha = 0f; listOf(about, text, main, other).forEach(::addView) }

  private fun button() = TextView(context).apply {
    textSize = 13.5f; paint.isFakeBoldText = true; includeFontPadding = false; gravity = Gravity.CENTER; maxLines = 1
    accessibilityDelegate = object : View.AccessibilityDelegate() { override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfo) { super.onInitializeAccessibilityNodeInfo(host, info); info.className = Button::class.java.name } }
  }

  /** Its place on the card, from the middle of the notch. */
  private fun View.at(top: Float, tall: Float) { layoutParams = LayoutParams(notch.px(WIDE), if (tall > 0) notch.px(tall) else LayoutParams.WRAP_CONTENT).apply { topMargin = notch.px(CARD.high / 2 + top); leftMargin = notch.px(if (notch.left) CONTENT - WIDE else CARD.deep - CONTENT) } }

  fun settle() {
    layoutParams = LayoutParams(notch.px(CARD.deep), notch.px(CARD.high), (if (notch.left) Gravity.LEFT else Gravity.RIGHT) or Gravity.CENTER_VERTICAL)
    about.at(-80f, 0f); text.at(if (about.visibility == GONE) -78f else -60f, 0f); main.at(MAIN, SLOT); other.at(OTHER, SLOT)
  }

  fun write(words: Status) {
    text.text = words.text.substringAfter('\n'); about.text = words.text.substringBefore('\n'); about.visibility = if (about.text == text.text) GONE else VISIBLE
    about.setTextColor(notch.ink); text.setTextColor(notch.bright); main.setTextColor(ON_ACTIVE); other.setTextColor(notch.bright)
    main.offer(words.actions.getOrNull(0)); main.visibility = if (words.actions.isEmpty()) GONE else VISIBLE
    other.offer(words.actions.getOrNull(1)); other.background = GradientDrawable().apply { cornerRadius = 11 * notch.unit; setColor(notch.ghost) }
    settle()
  }

  private fun TextView.offer(action: Action?) { text = action?.label ?: "Hide"; setOnClickListener { notch.act(action) } }

  companion object {
    const val WIDE = 170f
    /** The tops of the two buttons, from the middle of the notch. */
    const val MAIN = 6f
    const val OTHER = 46f
  }
}
