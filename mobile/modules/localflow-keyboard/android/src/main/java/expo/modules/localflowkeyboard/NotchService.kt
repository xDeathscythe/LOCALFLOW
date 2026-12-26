package expo.modules.localflowkeyboard

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.graphics.PixelFormat
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.util.Log
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.WindowManager
import expo.modules.localflowkeyboard.link.LinkStore
import expo.modules.localflowkeyboard.link.Unpaired
import expo.modules.localflowkeyboard.notch.Notch
import expo.modules.localflowkeyboard.notch.NotchPlace
import expo.modules.localflowkeyboard.notch.NotchState
import expo.modules.localflowkeyboard.notch.Slot
import expo.modules.localflowkeyboard.voice.Action
import expo.modules.localflowkeyboard.voice.Dictation
import expo.modules.localflowkeyboard.voice.Field
import expo.modules.localflowkeyboard.voice.PhraseStore
import expo.modules.localflowkeyboard.voice.Recorder
import expo.modules.localflowkeyboard.voice.Situation
import expo.modules.localflowkeyboard.voice.Status
import expo.modules.localflowkeyboard.voice.spaced
import expo.modules.localflowkeyboard.voice.statusOf
import java.io.File
import java.util.concurrent.Executor
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException

/**
 * The notch at the side of every app: tap, talk, tap, and the words are on the clipboard. Android lends the microphone to a
 * service that was started while the app was on the screen, for as long as the service runs, so it is started from the app
 * and stays. The microphone itself is open only while the notch shows its moving lines.
 */
internal class NotchService : Service(), Notch.Hand {
  private val handler = Handler(Looper.getMainLooper())
  private val main = Executor { handler.post(it) }
  private val pool = Executors.newFixedThreadPool(2)
  private val work = Executor { try { pool.execute(it) } catch (_: RejectedExecutionException) { } }
  private val windows by lazy { getSystemService(WindowManager::class.java) }
  private val place by lazy { NotchPlace(this) }
  private lateinit var dictation: Dictation
  private lateinit var notch: Notch
  /** One for each of its panes. */
  private lateinit var frames: List<WindowManager.LayoutParams>
  /** Pixels from the top of the screen to the middle of the notch. */
  private var middle = 0

  private var computer: String? = ""
  private var recorder: Recorder? = null
  private var stopping = false
  private val recording get() = recorder != null && !stopping
  /** What was said since the last tap. */
  private var said = ""
  private var fresh = false
  private var status: Status? = null
  private var opened = false
  private var known = 0
  private var met = false
  private val close = Runnable { opened = false; status = null; render() }
  /** Nobody has spoken for a long time: the person forgot about it. */
  private val forgotten = Runnable { hush() }

  /** The screen went dark: the microphone closes at once. What was said is kept. */
  private val dark = object : BroadcastReceiver() { override fun onReceive(context: Context, intent: Intent) = release() }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, id: Int): Int {
    if (intent?.action == OFF) { place.on = false; stopSelf(); return START_NOT_STICKY }
    try {
      if (Build.VERSION.SDK_INT >= 30) startForeground(1, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE) else startForeground(1, notification())
      if (running == null) appear()
    } catch (error: RuntimeException) {
      // The app left the screen meanwhile, or a permission was taken back. The next visit to the app starts it again.
      Log.w("LocalFlow", "The side notch did not start", error); stopSelf()
    }
    return START_NOT_STICKY
  }

  @SuppressLint("UnspecifiedRegisterReceiverFlag") // Only the system sends this.
  private fun appear() {
    dictation = Dictation(
      PhraseStore(File(noBackupFilesDir, "localflow-notch-phrases")), work, main,
      transcribe = { id, wav -> (LinkStore.client(this) ?: throw Unpaired()).transcribe(id, wav) },
      cancel = { LinkStore.client(this)?.cancel(it) },
      write = { text -> said += spaced(said, text, ""); fresh = true; true }, changed = ::changed,
    )
    known = dictation.waiting.size
    notch = Notch(this, this)
    frames = notch.panes.map { WindowManager.LayoutParams(
      1, 1, if (Build.VERSION.SDK_INT >= 26) WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY else @Suppress("DEPRECATION") WindowManager.LayoutParams.TYPE_PHONE,
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS or WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
      PixelFormat.TRANSLUCENT,
    ).apply {
      title = "LocalFlow side notch"
      // Android would let a window glide to the finger that drags it.
      if (Build.VERSION.SDK_INT >= 34) setCanPlayMoveAnimation(false)
      else runCatching { javaClass.getField("privateFlags").run { setInt(this@apply, getInt(this@apply) or NO_MOVE_ANIMATION) } }
      if (Build.VERSION.SDK_INT >= 30) { layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS; fitInsetsTypes = 0 }
    } }
    settle()
    notch.panes.zip(frames).forEach { (pane, frame) -> windows.addView(pane, frame) }
    running = this
    registerReceiver(dark, IntentFilter(Intent.ACTION_SCREEN_OFF))
    look(); render()
  }

  override fun onDestroy() {
    if (running === this) { running = null; unregisterReceiver(dark); recorder?.stop(now = true); notch.close(); notch.panes.forEach(windows::removeView) }
    handler.removeCallbacksAndMessages(null); pool.shutdownNow(); super.onDestroy()
  }

  override fun onConfigurationChanged(configuration: Configuration) { super.onConfigurationChanged(configuration); if (running === this) { settle(); step() } }

  private fun notification(): Notification {
    val builder = if (Build.VERSION.SDK_INT >= 26) {
      getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel(CHANNEL, getString(R.string.localflow_notch_name), NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
      Notification.Builder(this, CHANNEL)
    } else @Suppress("DEPRECATION") Notification.Builder(this)
    val off = PendingIntent.getService(this, 0, Intent(this, NotchService::class.java).setAction(OFF), PendingIntent.FLAG_IMMUTABLE)
    return builder.setSmallIcon(R.drawable.localflow_notch).setContentTitle(getString(R.string.localflow_notch_ready)).setContentText(getString(R.string.localflow_notch_how))
      .setContentIntent(packageManager.getLaunchIntentForPackage(packageName)?.let { PendingIntent.getActivity(this, 1, it, PendingIntent.FLAG_IMMUTABLE) })
      .addAction(Notification.Action.Builder(null, getString(R.string.localflow_notch_off), off).build()).setOngoing(true).build()
  }

  // --- where it is ---

  /** The side was chosen, or the screen turned. */
  @SuppressLint("RtlHardcoded") // A side of the phone, not of the text.
  fun settle() {
    middle = place.dragged ?: place.high
    notch.wear(place.surface, place.ink); notch.settle(place.left)
    notch.panes.zip(frames).forEach { (pane, frame) -> frame.gravity = (if (place.left) Gravity.LEFT else Gravity.RIGHT) or Gravity.TOP; frame.width = pane.wide; frame.height = pane.tall }
    lay()
  }

  /** All of them around the same middle. */
  private fun lay() = notch.panes.zip(frames).forEach { (pane, frame) -> frame.y = middle - frame.height / 2; if (pane.isAttachedToWindow) windows.updateViewLayout(pane, frame) }

  /** Any thread: the app changed its theme, or the height of its own notch. */
  fun refresh() { handler.post { if (running === this) settle() } }

  override fun drag(by: Int, done: Boolean) {
    val far = resources.displayMetrics.heightPixels
    middle = (middle + by).coerceIn(far / 10, far * 9 / 10); lay()
    if (done) place.dragged = middle
  }

  /** LocalFlow has a notch of its own, and films and games are watched with the phone on its side. While it listens it stays. */
  fun step() {
    val turned = resources.configuration.run { orientation == Configuration.ORIENTATION_LANDSCAPE && smallestScreenWidthDp < 600 }
    val away = (turned || inApp) && !recording
    notch.away = away
    // It shows itself once, the first time it can be seen.
    if (!away && !met) { met = true; notch.wake() }
  }

  // --- the finger ---

  override fun tap(slot: Slot) = when {
    recording -> hush()
    slot == Slot.NIWA -> visit("garden")
    slot == Slot.TRANSCRIPTS -> visit("recordings")
    // The first tap shows what waits; the next one talks.
    dictation.waiting.isNotEmpty() && !opened -> open(null)
    else -> listen()
  }

  private fun visit(screen: String) = startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("localflow://$screen")).setPackage(packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))

  override fun hold() = listen()
  override fun letGo() = hush()

  override fun act(action: Action?) {
    handler.removeCallbacks(close); close.run()
    when (action) {
      null -> Unit
      Action.ALLOW -> startActivity(Intent(this, MicrophoneActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      Action.OPEN -> packageManager.getLaunchIntentForPackage(packageName)?.let { startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
      Action.RETRY, Action.INSERT -> { said = ""; dictation.retry() }
      Action.DISCARD -> dictation.discard()
      Action.SAVE -> startActivity(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, said).setPackage(packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
  }

  // --- the voice ---

  private fun microphone() = checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

  private fun listen() {
    if (recorder != null) return
    if (!microphone()) return open(statusOf(Situation(Field.OPEN, microphone = false)))
    lateinit var started: Recorder
    started = Recorder(
      onStart = { main.execute { if (recorder === started) tick(start = true) } },
      onLevel = { notch.loudness = it },
      onPhrase = { wav -> val phrase = dictation.record(wav, dictation.field, private = false); main.execute { dictation.add(phrase); if (recorder === started) watch() } },
      onEnd = { problem ->
        main.execute {
          if (recorder === started) { recorder = null; stopping = false; handler.removeCallbacks(forgotten) }
          if (problem != null) open(Status(if (problem == Recorder.Problem.SILENCED) "Another app is using the microphone" else "The microphone did not open"))
          step(); changed()
        }
      },
    )
    handler.removeCallbacks(close); close.run()
    said = ""; fresh = false; stopping = false; recorder = started; started.start(); watch(); render()
    look { if (computer == null && recorder === started) { release(); open(statusOf(Situation(Field.OPEN, computer = null))) } }
  }

  /** The pairing is read from the disk the first time, so the answer comes a moment later. */
  private fun look(then: () -> Unit = {}) = work.execute { val name = LinkStore.client(this)?.link?.computer; main.execute { computer = name; then() } }

  private fun watch() { handler.removeCallbacks(forgotten); handler.postDelayed(forgotten, FORGOTTEN) }

  /** The person is done: the last syllable still counts. */
  private fun hush() { if (!recording) return; stopping = true; recorder?.stop(); tick(start = false); render() }

  private fun release() { recorder?.stop(now = true); recorder = null; stopping = false; handler.removeCallbacks(forgotten); render() }

  private fun tick(start: Boolean) {
    notch.panes[0].performHapticFeedback(if (Build.VERSION.SDK_INT < 30) HapticFeedbackConstants.VIRTUAL_KEY else if (start) HapticFeedbackConstants.GESTURE_START else HapticFeedbackConstants.GESTURE_END)
  }

  // --- the text ---

  /** Android shows a note for every copy, so the words are copied once, when the last of them has arrived. */
  private fun changed() {
    val now = dictation.waiting.size
    if (fresh && recorder == null && !dictation.writing) {
      fresh = false
      getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("LocalFlow", said))
      open(if (now > 0) null else Status("Copied\n$said", listOf(Action.SAVE)))
    } else if (now > known && !recording) open(null)
    if (now == 0 && opened && status == null) opened = false
    known = now; render()
  }

  private fun open(words: Status?) { status = words; opened = true; handler.removeCallbacks(close); handler.postDelayed(close, READING); render() }

  private fun render() {
    if (running !== this) return
    val waiting = dictation.waiting
    val words = if (!opened || recording) null else status ?: statusOf(Situation(Field.OPEN, computer = computer, problem = waiting.firstNotNullOfOrNull { it.problem }, waiting = waiting.size))
      .let { found -> found.copy(actions = found.actions.map { if (it == Action.INSERT) Action.RETRY else it }) }
    notch.show(NotchState(recording, dictation.writing || stopping, mark = waiting.isNotEmpty(), words))
    step()
  }

  companion object {
    private const val CHANNEL = "localflow-notch"
    private const val OFF = "off"
    private const val READING = 7000L
    private const val FORGOTTEN = 120_000L
    /** WindowManager.LayoutParams.PRIVATE_FLAG_NO_MOVE_ANIMATION, which has a public name only since Android 14. */
    private const val NO_MOVE_ANIMATION = 0x40

    /** The service Android runs now. */
    var running: NotchService? = null
      private set
    /** LocalFlow itself is on the screen. */
    var inApp = false
      set(value) { field = value; running?.step() }

    /** The person turned it on, and Android still allows both halves of it. */
    fun wanted(context: Context) = NotchPlace(context).on && Settings.canDrawOverlays(context) && context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

    /** Only while the app is on the screen: from the background Android would refuse the microphone. */
    fun start(context: Context) {
      if (running != null || !inApp || !wanted(context)) return
      val service = Intent(context, NotchService::class.java)
      if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(service) else context.startService(service)
    }
  }
}
