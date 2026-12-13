// Copied over the generated MainActivity by scripts/android-prepare.py.
package io.github.lin8x.fluidgallery

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.content.pm.PackageInfoCompat
import java.io.File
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
    webView.addJavascriptInterface(Updates(), "FluidGalleryAndroid")
    if (scanWhenReady) rescan()
  }

  override fun onResume() {
    super.onResume()
    val access = hasAccess()
    if (access && !hadAccess) rescan()
    hadAccess = access
    // Back from "Install unknown apps" with installs now allowed: carry on with the update.
    val apk = pendingUpdate
    if (apk != null && mayInstall()) {
      pendingUpdate = null
      openInstaller(apk)
    }
  }

  // Settings → Updates (web/src/lib/Updates.svelte). The library server downloads the new
  // APK and checks it against the release's signed checksums; this hands it to Android's
  // installer, which shows what's being installed and asks first. Android only installs it
  // over this app when it's signed with the same key.
  private var pendingUpdate: File? = null

  private fun mayInstall() =
    Build.VERSION.SDK_INT < 26 || packageManager.canRequestPackageInstalls()

  private fun openInstaller(apk: File) {
    val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", apk)
    startActivity(
      Intent(Intent.ACTION_VIEW)
        .setDataAndType(uri, "application/vnd.android.package-archive")
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
    )
  }

  inner class Updates {
    /** The app store this copy came from, when one keeps it up to date; empty otherwise. */
    @JavascriptInterface
    fun store(): String {
      val installer = try { installerOf() } catch (e: Exception) { null }
      return STORES[installer] ?: ""
    }

    @Suppress("DEPRECATION")
    private fun installerOf(): String? =
      if (Build.VERSION.SDK_INT >= 30) packageManager.getInstallSourceInfo(packageName).installingPackageName
      else packageManager.getInstallerPackageName(packageName)

    /**
     * Opens Android's installer for the checked APK at [path] (in this app's own storage).
     * Returns "" when the installer (or the setting that allows it) opened, or what went wrong.
     */
    @JavascriptInterface
    fun install(path: String): String {
      return try {
        val file = File(path).canonicalFile
        val own = File(applicationInfo.dataDir).canonicalPath + File.separator
        if (!file.path.startsWith(own) || !file.isFile) return "The update file is missing. Try again."
        val update = packageManager.getPackageArchiveInfo(file.path, 0)
          ?: return "The download isn't an Android app. Try again."
        val current = packageManager.getPackageInfo(packageName, 0)
        if (update.packageName != packageName) return "The download isn't FluidGallery."
        if (PackageInfoCompat.getLongVersionCode(update) <= PackageInfoCompat.getLongVersionCode(current)) {
          return "You already have this version."
        }
        // The installer reads it through the app's file provider, which shares the cache folder.
        val dir = File(cacheDir, "updates").apply { mkdirs() }
        dir.listFiles()?.forEach { it.delete() }
        val apk = File(dir, "FluidGallery-${update.versionName}.apk")
        file.copyTo(apk, overwrite = true)
        file.delete()
        runOnUiThread {
          if (mayInstall()) openInstaller(apk)
          else {
            pendingUpdate = apk
            startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")))
          }
        }
        ""
      } catch (e: Exception) {
        "Couldn't open Android's installer: ${e.message}"
      }
    }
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
    // Stores that keep their apps up to date themselves (FluidMessages' list).
    private val STORES = mapOf(
      "com.android.vending" to "Google Play",
      "org.fdroid.fdroid" to "F-Droid",
      "org.fdroid.basic" to "F-Droid",
      "com.looker.droidify" to "Droid-ify",
      "com.machiav3lli.fdroid" to "Neo Store",
      "com.aurora.store" to "Aurora Store",
      "dev.imranr.obtainium" to "Obtainium",
      "dev.imranr.obtainium.fdroid" to "Obtainium",
      "com.sec.android.app.samsungapps" to "Galaxy Store",
      "com.huawei.appmarket" to "AppGallery",
    )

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
