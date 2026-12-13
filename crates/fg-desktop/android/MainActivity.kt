// Copied over the generated MainActivity by scripts/android-prepare.py.
package io.github.lin8x.fluidgallery

import android.Manifest
import android.content.ClipData
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.View
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONArray
import org.json.JSONObject

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    keepClearOfSystemBars()
    askForPhotosAndVideos()
  }

  // Newer Android draws apps under the status and navigation bars. Pad the app so nothing
  // hides behind them, and match the bars to the app's dark background.
  private fun keepClearOfSystemBars() {
    val root = findViewById<View>(android.R.id.content)
    root.setBackgroundColor(Color.rgb(11, 12, 14))
    window.decorView.setBackgroundColor(Color.rgb(11, 12, 14))
    WindowCompat.getInsetsController(window, window.decorView).apply {
      isAppearanceLightStatusBars = false
      isAppearanceLightNavigationBars = false
    }
    ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
      val bars = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() or
          WindowInsetsCompat.Type.displayCutout() or
          WindowInsetsCompat.Type.ime()
      )
      v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
      WindowInsetsCompat.CONSUMED
    }
  }

  // The library reads the phone's photos and videos straight from storage, so it needs
  // access to them. The first scan runs as the app opens, usually before that's granted:
  // whenever access turns on (from the prompt or later in Android's settings), add the
  // usual folders if the library has none and scan again.
  private var webView: WebView? = null
  private var hadAccess = false
  private var scanWhenReady = false

  override fun onWebViewCreate(webView: WebView) {
    this.webView = webView
    webView.addJavascriptInterface(Sharer(), "FluidAndroid")
    if (scanWhenReady) rescan()
  }

  override fun onResume() {
    super.onResume()
    val access = hasAccess()
    if (access && !hadAccess) rescan()
    hadAccess = access
  }

  private fun wanted(): List<String> {
    val w = mutableListOf<String>()
    if (Build.VERSION.SDK_INT >= 33) {
      w += Manifest.permission.READ_MEDIA_IMAGES
      w += Manifest.permission.READ_MEDIA_VIDEO
    } else {
      w += Manifest.permission.READ_EXTERNAL_STORAGE
    }
    return w
  }

  private fun granted(p: String) =
    ContextCompat.checkSelfPermission(this, p) == PackageManager.PERMISSION_GRANTED

  // Android 14 can grant only photos the person picks; that counts too.
  private fun hasAccess() =
    wanted().any { granted(it) } ||
      (Build.VERSION.SDK_INT >= 34 && granted("android.permission.READ_MEDIA_VISUAL_USER_SELECTED"))

  private fun askForPhotosAndVideos() {
    hadAccess = hasAccess()
    val ask = wanted().toMutableList()
    // Without this Android hides where photos were taken, and Places stays empty.
    if (Build.VERSION.SDK_INT >= 29) ask += Manifest.permission.ACCESS_MEDIA_LOCATION
    val missing = ask.filter { !granted(it) }
    if (missing.isNotEmpty()) {
      requestPermissions(missing.toTypedArray()) {
        if (hasAccess() && !hadAccess) rescan()
        hadAccess = hasAccess()
      }
    }
  }

  private fun rescan() {
    val wv = webView
    if (wv == null) {
      scanWhenReady = true
      return
    }
    scanWhenReady = false
    wv.post { wv.evaluateJavascript(RESCAN_JS, null) }
  }

  // Android's WebView has no Web Share API, so the library's Share button calls this
  // instead: it copies the files (already cleaned of their details by the library when
  // that's on) into the app's cache and opens Android's share sheet with them.
  inner class Sharer {
    @JavascriptInterface
    fun share(json: String) {
      val wv = webView ?: return
      Thread {
        val error = try {
          // WebView only says which page it shows on the main thread.
          val page = java.util.concurrent.FutureTask<String?> { wv.url }.also { wv.post(it) }.get()
          openShareSheet(prepare(JSONArray(json), page))
          ""
        } catch (e: Exception) {
          e.message ?: "couldn't share"
        }
        wv.post {
          wv.evaluateJavascript(
            "window.dispatchEvent(new CustomEvent('fg-share', { detail: ${JSONObject.quote(error)} }))",
            null
          )
        }
      }.start()
    }
  }

  private fun prepare(items: JSONArray, page: String?): List<Pair<File, String>> {
    val origin = page?.let { URL(it) } ?: throw IllegalStateException("the library isn't open yet")
    val dir = File(cacheDir, "shared")
    dir.deleteRecursively()
    dir.mkdirs()
    val cookies = CookieManager.getInstance().getCookie(origin.toString())
    return (0 until items.length()).map { i ->
      val item = items.getJSONObject(i)
      val url = URL(origin, item.getString("url"))
      if (url.protocol != origin.protocol || url.host != origin.host || url.port != origin.port) {
        throw SecurityException("only the library's own files can be shared")
      }
      val con = url.openConnection() as HttpURLConnection
      if (cookies != null) con.setRequestProperty("Cookie", cookies)
      try {
        if (con.responseCode !in 200..299) {
          val body = con.errorStream?.bufferedReader()?.readText().orEmpty()
          val msg = runCatching { JSONObject(body).optString("error") }.getOrNull()
          throw IllegalStateException(msg?.ifEmpty { null } ?: "couldn't prepare ${item.getString("name")}")
        }
        // Each file in its own folder, so two with the same name both arrive.
        val name = item.getString("name").replace(Regex("[\\\\/:*?\"<>|\\u0000-\\u001f]"), "_").trimStart('.').ifBlank { "file" }
        val out = File(File(dir, "$i").apply { mkdirs() }, name)
        con.inputStream.use { input -> out.outputStream().use { input.copyTo(it) } }
        out to item.optString("mime").ifEmpty { "application/octet-stream" }
      } finally {
        con.disconnect()
      }
    }
  }

  private fun openShareSheet(files: List<Pair<File, String>>) {
    if (files.isEmpty()) return
    val uris = ArrayList<Uri>(files.map { FileProvider.getUriForFile(this, "$packageName.files", it.first) })
    val types = files.map { it.second }.distinct()
    val type = when {
      types.size == 1 -> types[0]
      types.all { it.startsWith("image/") } -> "image/*"
      types.all { it.startsWith("video/") } -> "video/*"
      else -> "*/*"
    }
    val send = if (uris.size == 1) {
      Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_STREAM, uris[0])
    } else {
      Intent(Intent.ACTION_SEND_MULTIPLE).putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
    }
    send.type = type
    send.clipData = ClipData.newRawUri(null, uris[0]).apply { uris.drop(1).forEach { addItem(ClipData.Item(it)) } }
    send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    runOnUiThread { startActivity(Intent.createChooser(send, null)) }
  }

  companion object {
    // Runs in the library page, which is signed in to the app's own server.
    private const val RESCAN_JS = """
      (async () => {
        const json = { 'content-type': 'application/json' };
        const usual = ['/storage/emulated/0/DCIM', '/storage/emulated/0/Pictures', '/storage/emulated/0/Movies'];
        const have = await (await fetch('/api/folders')).json();
        if (!have.some((f) => usual.some((u) => f.startsWith(u)))) {
          for (const path of usual) {
            await fetch('/api/folders', { method: 'POST', headers: json, body: JSON.stringify({ path }) });
          }
        }
        await fetch('/api/scan', { method: 'POST' });
        for (let i = 0; i < 600; i++) {
          await new Promise((r) => setTimeout(r, 1000));
          const s = await (await fetch('/api/status')).json();
          if (!s.scanning) break;
        }
        location.reload();
      })();
    """
  }
}
