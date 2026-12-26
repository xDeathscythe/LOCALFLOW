package expo.modules.localflowsystem

import android.content.Context
import android.net.Uri
import android.os.Build
import android.util.Log
import androidx.appsearch.app.PutDocumentsRequest
import androidx.appsearch.app.SearchSpec
import androidx.appsearch.app.SetSchemaRequest
import androidx.appsearch.builtintypes.WebPage
import androidx.appsearch.platformstorage.PlatformStorage
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class LocalFlowSystemModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("LocalFlowSystem")
    AsyncFunction("publishWidgets") { snapshot: String ->
      FlowWidget.publish(requireNotNull(appContext.reactContext), snapshot)
    }
    AsyncFunction("publishSearch") { pages: List<Map<String, String>> ->
      if (Build.VERSION.SDK_INT >= 31) try {
        publishSearch(requireNotNull(appContext.reactContext), pages)
      } catch (error: Exception) {
        // Page names stay out of the log; the reason of the system does not contain them.
        Log.w("LocalFlowSystem", "Phone search was not updated", error)
        throw error
      }
    }

    AsyncFunction("readImage") { uri: String ->
      val source = Uri.parse(uri)
      require(source.scheme == "file") { "Download the picture first." }
      val image = InputImage.fromFilePath(requireNotNull(appContext.reactContext), source)
      val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
      val scanner = BarcodeScanning.getClient(BarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_QR_CODE).build())
      try {
        val text = Tasks.await(recognizer.process(image)).text
        val codes = Tasks.await(scanner.process(image)).mapNotNull { it.rawValue }
        (listOf(text) + codes).filter { it.isNotBlank() }.distinct()
      } finally {
        scanner.close()
        recognizer.close()
      }
    }
  }

  // Expo AsyncFunction runs off the UI thread. Complete each replacement
  // before JS starts another, including the empty set when pairing ends.
  @androidx.annotation.RequiresApi(31)
  private fun publishSearch(context: Context, pages: List<Map<String, String>>) {
    val config = PlatformStorage.SearchContext.Builder(context, "localflow").build()
    val session = PlatformStorage.createSearchSessionAsync(config).get()
    try {
      session.setSchemaAsync(SetSchemaRequest.Builder().addDocumentClasses(WebPage::class.java).build()).get()
      session.removeAsync("", SearchSpec.Builder().addFilterNamespaces("pages").build()).get()
      for (batch in pages.chunked(100)) {
        val request = PutDocumentsRequest.Builder()
        for (page in batch) {
          val id = page.getValue("id")
          request.addDocuments(WebPage.Builder("pages", id).setName(page.getValue("label"))
            .setUrl("localflow://page/${Uri.encode(id)}").build())
        }
        check(session.putAsync(request.build()).get().isSuccess) { "Could not update phone search." }
      }
    } finally {
      session.close()
    }
  }
}
