package expo.modules.localflowkeyboard

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.provider.Settings

/** An input method cannot ask for a permission, so this window without content asks and goes back to the field. */
internal class MicrophoneActivity : Activity() {
  private var couldAsk = false

  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    couldAsk = shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)
    if (state == null) requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 1)
  }

  override fun onRequestPermissionsResult(code: Int, permissions: Array<String>, results: IntArray) {
    super.onRequestPermissionsResult(code, permissions, results)
    // An empty result means the question was interrupted. Refused without a question means Android no longer asks.
    val silent = !couldAsk && !shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)
    if (results.firstOrNull() == PackageManager.PERMISSION_DENIED && silent) {
      startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null)))
    }
    finish()
  }
}
