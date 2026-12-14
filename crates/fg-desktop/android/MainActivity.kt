// Copied over the generated MainActivity by scripts/android-prepare.py.
package io.github.lin8x.fluidgallery

import android.Manifest
import android.content.ClipData
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.DocumentsContract
import android.provider.Settings
import android.view.View
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.content.pm.PackageInfoCompat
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

  // The library reads the phone's photos and videos straight from storage, by path, so it
  // needs access to them. "Photos and videos" access only covers files Android's media index
  // knows and the photos picked when only some are allowed; anything else answers
  // "permission denied". "All files" access (Android 11 and later, in Android's settings)
  // lets it read every folder, which is what a gallery of your own folders needs.
  // The first scan runs as the app opens, usually before access is given: whenever access
  // grows (from the prompt or later in Android's settings), add the folders found with photos
  // in them if the library has none, and scan again.
  private var webView: WebView? = null
  private var hadAccess = "none"
  private var scanWhenReady = false

  override fun onWebViewCreate(webView: WebView) {
    this.webView = webView
    webView.addJavascriptInterface(Updates(), "FluidGalleryAndroid")
    webView.addJavascriptInterface(Bridge(), "FluidAndroid")
    if (scanWhenReady) rescan()
  }

  override fun onResume() {
    super.onResume()
    accessChanged()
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
        // The server already made sure the release is newer than this app. Only refuse what
        // Android would refuse: an older build. (Up to 0.3.1 every APK said version code 1.)
        if (PackageInfoCompat.getLongVersionCode(update) < PackageInfoCompat.getLongVersionCode(current)) {
          return "This download is older than the installed app."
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

  private fun allFiles() = Build.VERSION.SDK_INT >= 30 && Environment.isExternalStorageManager()

  /**
   * How much of the phone's storage the app may read: "all" (every file), "media" (photos and
   * videos Android knows about), "partial" (only photos picked on Android 14 and later) or "none".
   * Before Android 11 there's no "all files" setting, and storage access reads every folder.
   */
  private fun access(): String = when {
    allFiles() -> "all"
    Build.VERSION.SDK_INT < 30 && granted(Manifest.permission.READ_EXTERNAL_STORAGE) -> "all"
    wanted().any { granted(it) } -> "media"
    Build.VERSION.SDK_INT >= 34 && granted("android.permission.READ_MEDIA_VISUAL_USER_SELECTED") -> "partial"
    else -> "none"
  }

  private fun hasAccess() = access() != "none"

  private val ranks = listOf("none", "partial", "media", "all")

  // Scans again when access grew, and tells the library page so it can update the folder list.
  private fun accessChanged() {
    val now = access()
    if (ranks.indexOf(now) > ranks.indexOf(hadAccess)) rescan()
    else if (now != hadAccess) tellPage()
    hadAccess = now
  }

  private fun tellPage() {
    val wv = webView ?: return
    wv.post { wv.evaluateJavascript("window.dispatchEvent(new Event('fg-access'))", null) }
  }

  // Android's settings page for "Allow access to manage all files", for this app.
  private fun openAllFilesSettings() {
    if (Build.VERSION.SDK_INT < 30) {
      askForPhotosAndVideos()
      return
    }
    try {
      startActivity(
        Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:$packageName"))
      )
    } catch (e: Exception) {
      // Some phones only have the list of all apps.
      startActivity(Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION))
    }
  }

  private fun askForPhotosAndVideos() {
    hadAccess = access()
    val ask = wanted().toMutableList()
    // Without this Android hides where photos were taken, and Places stays empty.
    if (Build.VERSION.SDK_INT >= 29) ask += Manifest.permission.ACCESS_MEDIA_LOCATION
    val missing = ask.filter { !granted(it) }
    if (missing.isNotEmpty()) {
      requestPermissions(missing.toTypedArray()) { accessChanged() }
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

  // Android's WebView has no Web Share API and no folder picker, so the library calls these
  // instead (web/src/lib/desktop.js).
  inner class Bridge {
    /** How much of the phone's storage the app may read: all, media, partial or none. */
    @JavascriptInterface
    fun access(): String = this@MainActivity.access()

    /** Whether Android has an "all files" setting for apps (Android 11 and later). */
    @JavascriptInterface
    fun hasAllFilesSetting(): Boolean = Build.VERSION.SDK_INT >= 30

    /**
     * Asks for access to every folder: opens Android's "All files access" page for this app
     * (Android 11 and later), or the storage permission prompt on older phones. Coming back
     * to the app scans again (onResume).
     */
    @JavascriptInterface
    fun allowAllFiles() {
      runOnUiThread {
        try {
          openAllFilesSettings()
        } catch (e: Exception) {}
      }
    }

    // Share: copies the files (already cleaned of their details by the library when that's
    // on) into the app's cache and opens Android's share sheet with them.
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

    // "Choose a folder" (welcome tour) and "Add folder" (Settings): opens Android's folder
    // picker and answers with an `fg-folder` event that carries the folder's path.
    @JavascriptInterface
    fun pickFolder() {
      runOnUiThread {
        try {
          pickTree.launch(null)
        } catch (e: Exception) {
          folderPicked(JSONObject().put("error", "Couldn't open Android's folder picker: ${e.message}"))
        }
      }
    }
  }

  // Android's folder picker answers with a document tree, but the library reads folders by
  // path, as it does the folders it finds by itself. With "all files" access the app may read
  // any folder on the phone or an SD card, so the tree is turned back into the folder's path.
  private val pickTree = registerForActivityResult(ActivityResultContracts.OpenDocumentTree()) { uri ->
    val detail = JSONObject()
    if (uri != null) {
      val path = treePath(uri)
      if (path == null) {
        detail.put("error", "FluidGallery can only add folders on this phone or its SD card. Choose a folder from there.")
      } else {
        detail.put("path", path)
        // Keeps the picked folder readable across restarts too, where Android allows it.
        try {
          contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        } catch (e: Exception) {}
      }
    }
    folderPicked(detail)
    // The folder's photos only show once the app may read them.
    if (uri != null && !hasAccess()) askForPhotosAndVideos()
  }

  private fun folderPicked(detail: JSONObject) {
    val wv = webView ?: return
    wv.post {
      wv.evaluateJavascript("window.dispatchEvent(new CustomEvent('fg-folder', { detail: $detail }))", null)
    }
  }

  // content://com.android.externalstorage.documents/tree/primary:DCIM/Camera is
  // /storage/emulated/0/DCIM/Camera; an SD card's trees start with its id, like 1A2B-3C4D:.
  private fun treePath(uri: Uri): String? {
    val id = try { DocumentsContract.getTreeDocumentId(uri) } catch (e: Exception) { return null }
    if (uri.authority == "com.android.providers.downloads.documents") {
      return if (id.startsWith("raw:/")) id.removePrefix("raw:") else if (id == "downloads") "/storage/emulated/0/Download" else null
    }
    if (uri.authority != "com.android.externalstorage.documents") return null
    val colon = id.indexOf(':')
    if (colon < 0) return null
    val volume = id.substring(0, colon)
    val rest = id.substring(colon + 1).trim('/')
    val root = if (volume.equals("primary", ignoreCase = true)) "/storage/emulated/0" else "/storage/$volume"
    return if (rest.isEmpty()) root else "$root/$rest"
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
    val uris = ArrayList<Uri>(files.map { FileProvider.getUriForFile(this, "$packageName.fileprovider", it.first) })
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

    // Runs in the library page, which is signed in to the app's own server. A library
    // without folders gets every folder found with photos in it; any can be unticked later in
    // Settings › Library and folders. The page hears `fg-access` (update the folder list) and
    // `fg-scanned` (show what was found).
    private const val RESCAN_JS = """
      (async () => {
        const json = { 'content-type': 'application/json' };
        window.dispatchEvent(new Event('fg-access'));
        const have = await (await fetch('/api/folders')).json();
        if (!have.length) {
          const found = await (await fetch('/api/folders/detect')).json();
          for (const f of found.folders || []) {
            if (!f.added && !f.within) {
              await fetch('/api/folders', { method: 'POST', headers: json, body: JSON.stringify({ path: f.path }) });
            }
          }
          window.dispatchEvent(new Event('fg-access'));
        }
        await fetch('/api/scan', { method: 'POST' });
        for (let i = 0; i < 600; i++) {
          await new Promise((r) => setTimeout(r, 1000));
          const s = await (await fetch('/api/status')).json();
          if (!s.scanning) break;
        }
        window.dispatchEvent(new Event('fg-scanned'));
      })();
    """
  }
}
