package expo.modules.localflowkeyboard

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.view.inputmethod.InputMethodManager
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.localflowkeyboard.link.Link
import expo.modules.localflowkeyboard.link.LinkStore
import expo.modules.localflowkeyboard.notch.NotchPlace

class LocalFlowKeyboardModule : Module() {
  private val context: Context get() = requireNotNull(appContext.reactContext) { "The app is not running" }
  private val manager get() = context.getSystemService(InputMethodManager::class.java)

  override fun definition() = ModuleDefinition {
    Name("LocalFlowKeyboard")

    AsyncFunction("setLink") { link: String? -> LinkStore.set(context, link?.let(Link::parse)) }

    Function("isEnabled") { manager.enabledInputMethodList.any { it.packageName == context.packageName } }

    Function("isSelected") {
      val current = if (Build.VERSION.SDK_INT >= 34) manager.currentInputMethodInfo?.id else Settings.Secure.getString(context.contentResolver, Settings.Secure.DEFAULT_INPUT_METHOD)
      current?.substringBefore('/') == context.packageName
    }

    Function("openKeyboardSettings") {
      context.startActivity(Intent(Settings.ACTION_INPUT_METHOD_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    Function("showKeyboardPicker") { manager.showInputMethodPicker() }

    Function("notch") {
      val place = NotchPlace(context)
      mapOf("on" to NotchService.wanted(context), "allowed" to Settings.canDrawOverlays(context), "side" to if (place.left) "left" else "right", "y" to place.dragged?.let { it / context.resources.displayMetrics.density })
    }

    Function("turnNotchOn") { NotchPlace(context).on = true; NotchService.start(context) }

    Function("turnNotchOff") { NotchPlace(context).on = false; context.stopService(Intent(context, NotchService::class.java)); Unit }

    Function("openNotchSettings") {
      context.startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.fromParts("package", context.packageName, null)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    AsyncFunction("setNotchSide") { side: String ->
      NotchPlace(context).left = side == "left"
      NotchService.running?.settle()
    }.runOnQueue(Queues.MAIN)

    Function("setNotchLook") { surface: String, ink: String, y: Double ->
      NotchPlace(context).run { this.surface = Color.parseColor(surface); this.ink = Color.parseColor(ink); high = (y * context.resources.displayMetrics.density).toInt() }
      NotchService.running?.refresh()
    }

    OnActivityEntersForeground { NotchService.inApp = true; NotchService.start(context) }
    OnActivityEntersBackground { NotchService.inApp = false }
  }
}
