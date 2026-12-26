package expo.modules.localflowkeyboard

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.inputmethodservice.InputMethodService
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.View
import android.view.WindowInsetsController
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import expo.modules.localflowkeyboard.link.LinkStore
import expo.modules.localflowkeyboard.link.Unpaired
import expo.modules.localflowkeyboard.view.Glyph
import expo.modules.localflowkeyboard.view.KeyboardView
import expo.modules.localflowkeyboard.view.Palette
import expo.modules.localflowkeyboard.voice.Action
import expo.modules.localflowkeyboard.voice.Dictation
import expo.modules.localflowkeyboard.voice.Field
import expo.modules.localflowkeyboard.voice.Listening
import expo.modules.localflowkeyboard.voice.PhraseStore
import expo.modules.localflowkeyboard.voice.Recorder
import expo.modules.localflowkeyboard.voice.Situation
import expo.modules.localflowkeyboard.voice.lastCharacter
import expo.modules.localflowkeyboard.voice.spaced
import expo.modules.localflowkeyboard.voice.statusOf
import java.io.File
import java.util.concurrent.Executor
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException

/** LocalFlow Voice: hold the stone, speak, let go, and the text is in the field. */
internal class VoiceKeyboardService : InputMethodService(), KeyboardView.Keys {
  private val handler = Handler(Looper.getMainLooper())
  private val main = Executor { handler.post(it) }
  // Two at a time: one phrase is being written while the next one travels.
  private val pool = Executors.newFixedThreadPool(2)
  private val work = Executor { try { pool.execute(it) } catch (_: RejectedExecutionException) { } }
  private lateinit var dictation: Dictation
  private var view: KeyboardView? = null

  private var field = Field.OPEN
  private var computer: String? = ""
  private var linkProblem: Throwable? = null
  private var notice: String? = null
  private var recorder: Recorder? = null
  private var latched = false
  private var stopping = false
  private var ownPress = false
  private val recording get() = recorder != null && !stopping
  /** What was written into this field, newest last, exactly as it was written. */
  private val written = ArrayDeque<String>()

  override fun onCreate() {
    super.onCreate()
    dictation = Dictation(
      PhraseStore(File(noBackupFilesDir, "localflow-keyboard-phrases")), work, main,
      transcribe = { id, wav ->
        (LinkStore.client(this) ?: throw Unpaired()).transcribe(id, wav).also { main.execute { linkProblem = null } }
      },
      cancel = { LinkStore.client(this)?.cancel(it) },
      write = ::write, changed = ::render,
    )
  }

  override fun onDestroy() {
    recorder?.stop(now = true)
    pool.shutdownNow()
    super.onDestroy()
  }

  // --- the field ---

  override fun onStartInput(info: EditorInfo, restarting: Boolean) {
    super.onStartInput(info, restarting)
    field = Field.of(info.inputType, info.imeOptions)
    if (!restarting) leaveField()
  }

  override fun onFinishInput() { super.onFinishInput(); leaveField() }

  private fun leaveField() { release(); written.clear(); notice = null; dictation.leaveField(); render() }

  @Suppress("DEPRECATION") // Replaced by edge to edge in Android 15; the versions before it need these.
  override fun onCreateInputView(): View {
    val palette = Palette.of(resources.configuration)
    window.window?.run {
      navigationBarColor = if (Build.VERSION.SDK_INT >= 30) Color.TRANSPARENT else if (Build.VERSION.SDK_INT >= 26 || palette.night) palette.ground else Color.BLACK
      if (Build.VERSION.SDK_INT >= 29) isNavigationBarContrastEnforced = false
      if (Build.VERSION.SDK_INT >= 30) {
        setDecorFitsSystemWindows(false)
        val dark = WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
        decorView.windowInsetsController?.setSystemBarsAppearance(if (palette.night) 0 else dark, dark)
      } else if (Build.VERSION.SDK_INT >= 26 && !palette.night) {
        decorView.systemUiVisibility = decorView.systemUiVisibility or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
      }
    }
    return KeyboardView(this, palette, this).also { view = it; render() }
  }

  override fun onStartInputView(info: EditorInfo, restarting: Boolean) {
    super.onStartInputView(info, restarting)
    val (glyph, label) = enterKey(info)
    view?.showEnter(glyph, label)
    connect(); render()
  }

  // The microphone is open only while the keyboard is on the screen.
  override fun onFinishInputView(finishingInput: Boolean) { release(); super.onFinishInputView(finishingInput) }
  override fun onWindowHidden() { release(); super.onWindowHidden() }
  override fun onEvaluateFullscreenMode() = false

  /** Looks for the computer before the first phrase needs it, so a missing one is said early. */
  private fun connect() = work.execute {
    val client = LinkStore.client(this)
    main.execute { computer = client?.link?.computer; render() }
    val problem = runCatching { client?.connect() }.exceptionOrNull()
    main.execute { linkProblem = problem; render() }
  }

  // --- the stone ---

  override fun stoneDown() {
    ownPress = !recording && field == Field.OPEN && microphone() && computer != null
    if (ownPress) listen(latch = false)
  }

  override fun stoneUp(tap: Boolean) {
    // A private field takes only a deliberate tap. Everywhere else a slow press means the same as a tap.
    if (!ownPress) { if (tap || recording || field == Field.OPEN) stoneClick() } else if (tap) latched = recording else if (recording) hush()
    ownPress = false; render()
  }

  override fun stoneClick() = when {
    recording -> hush()
    !microphone() -> act(Action.ALLOW)
    computer == null -> act(Action.OPEN)
    else -> listen(latch = true)
  }

  private fun microphone() = checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

  private fun listen(latch: Boolean) {
    if (field == Field.PASSWORD || !isInputViewShown) return
    val spokenInto = dictation.field
    val private = field == Field.PRIVATE
    lateinit var started: Recorder
    started = Recorder(
      onStart = { main.execute { if (recorder === started) tick(start = true) } },
      onLevel = { view?.hear(it) },
      onPhrase = { wav -> val phrase = dictation.record(wav, spokenInto, private); main.execute { dictation.add(phrase) } },
      onEnd = { problem ->
        main.execute {
          if (recorder === started) { recorder = null; latched = false; stopping = false }
          if (problem != null) notice = if (problem == Recorder.Problem.SILENCED) "Another app is using the microphone" else "The microphone did not open"
          render()
        }
      },
    )
    notice = null; stopping = false; latched = latch; recorder = started
    started.start(); render()
  }

  /** The person is done: the last syllable still counts. */
  private fun hush() { stopping = true; recorder?.stop(); tick(start = false); render() }

  /** The keyboard is gone: the microphone closes at once. What was said is kept. */
  private fun release() { recorder?.stop(now = true); recorder = null; latched = false; stopping = false; ownPress = false; render() }

  private fun tick(start: Boolean) {
    view?.performHapticFeedback(
      if (Build.VERSION.SDK_INT < 30) HapticFeedbackConstants.VIRTUAL_KEY else if (start) HapticFeedbackConstants.GESTURE_START else HapticFeedbackConstants.GESTURE_END,
    )
  }

  // --- the text ---

  private fun write(text: String): Boolean {
    val input = currentInputConnection ?: return false
    val before = input.getTextBeforeCursor(AROUND, 0) ?: written.lastOrNull().orEmpty()
    val piece = spaced(before, text, input.getTextAfterCursor(AROUND, 0) ?: "")
    if (!input.commitText(piece, 1)) return false
    written.addLast(piece)
    return true
  }

  override fun undo() {
    val input = currentInputConnection ?: return
    val piece = written.removeLastOrNull()
    notice = when {
      piece == null -> "There is no phrase to undo"
      // Anything typed or moved since then belongs to the person.
      input.getTextBeforeCursor(piece.length, 0)?.toString() != piece -> { written.clear(); "The text has changed, so nothing was removed" }
      else -> { input.deleteSurroundingText(piece.length, 0); null }
    }
    render()
  }

  override fun space() { currentInputConnection?.commitText(" ", 1) }

  override fun delete() {
    val input = currentInputConnection ?: return
    if (!input.getSelectedText(0).isNullOrEmpty()) { input.commitText("", 1); return }
    val before = input.getTextBeforeCursor(AROUND, 0)
    // Editors without text of their own, such as a terminal, understand only the key.
    if (before.isNullOrEmpty()) sendDownUpKeyEvents(KeyEvent.KEYCODE_DEL) else input.deleteSurroundingText(lastCharacter(before.toString()), 0)
  }

  override fun enter() {
    val info = currentInputEditorInfo ?: return
    if (info.actionLabel != null && info.actionId != 0) currentInputConnection?.performEditorAction(info.actionId) else sendKeyChar('\n')
  }

  private fun enterKey(info: EditorInfo): Pair<Glyph, String> {
    if (info.actionLabel != null && info.actionId != 0) return Glyph.NEXT to info.actionLabel.toString()
    if (info.imeOptions and EditorInfo.IME_FLAG_NO_ENTER_ACTION != 0) return Glyph.NEW_LINE to "New line"
    return when (info.imeOptions and EditorInfo.IME_MASK_ACTION) {
      EditorInfo.IME_ACTION_SEND -> Glyph.SEND to "Send"
      EditorInfo.IME_ACTION_SEARCH -> Glyph.SEARCH to "Search"
      EditorInfo.IME_ACTION_GO -> Glyph.NEXT to "Go"
      EditorInfo.IME_ACTION_NEXT -> Glyph.NEXT to "Next"
      EditorInfo.IME_ACTION_PREVIOUS -> Glyph.PREVIOUS to "Previous"
      EditorInfo.IME_ACTION_DONE -> Glyph.DONE to "Done"
      else -> Glyph.NEW_LINE to "Enter"
    }
  }

  // --- everything else ---

  /** Back to the keyboard the person types with. When Android offers no way of its own, this key is the only one. */
  override fun switchKeyboard() {
    val manager = getSystemService(InputMethodManager::class.java)
    if (Build.VERSION.SDK_INT >= 28) {
      if (!switchToPreviousInputMethod() && !(shouldOfferSwitchingToNextInputMethod() && switchToNextInputMethod(false))) manager.showInputMethodPicker()
      return
    }
    val token = window.window?.attributes?.token
    @Suppress("DEPRECATION")
    if (!manager.switchToLastInputMethod(token) && !(manager.shouldOfferSwitchingToNextInputMethod(token) && manager.switchToNextInputMethod(token, false))) manager.showInputMethodPicker()
  }

  override fun pickKeyboard() = getSystemService(InputMethodManager::class.java).showInputMethodPicker()

  override fun act(action: Action) {
    when (action) {
      Action.ALLOW -> startActivity(Intent(this, MicrophoneActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      Action.OPEN -> packageManager.getLaunchIntentForPackage(packageName)?.let { startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
      Action.RETRY, Action.INSERT -> { linkProblem = null; connect(); dictation.retry() }
      Action.DISCARD -> dictation.discard()
      Action.SAVE -> Unit // The keyboard always has a field to write into.
    }
  }

  private fun render() {
    val waiting = dictation.waiting
    val listening = if (!recording) Listening.NO else if (latched) Listening.LATCHED else Listening.HELD
    view?.show(
      statusOf(Situation(field, listening, microphone(), computer, waiting.firstNotNullOfOrNull { it.problem } ?: linkProblem, waiting.size, dictation.writing || stopping, notice)),
      listening, enabled = field != Field.PASSWORD,
    )
  }

  private companion object {
    /** Enough text to hold the longest emoji. */
    const val AROUND = 64
  }
}
