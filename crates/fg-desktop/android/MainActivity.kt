// Copied over the generated MainActivity by scripts/android-prepare.py.
package io.github.lin8x.fluidgallery

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.View
import android.webkit.WebView
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat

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
