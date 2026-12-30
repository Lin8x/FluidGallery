// Replaces the generated MainActivity (scripts/android-prepare.py). The name MainActivity now
// belongs to the alias with the default app icon, so icons people already have on their home
// screen, which point to that name, keep working after an update.
package io.github.lin8x.fluidgallery

import android.Manifest
import android.content.ClipData
import android.content.ComponentName
import android.content.ContentResolver
import android.content.ContentUris
import android.content.Intent
import android.content.pm.PackageManager
import android.database.ContentObserver
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.media.MediaMetadataRetriever
import android.media.MediaScannerConnection
import android.media.ThumbnailUtils
import android.util.Size
import android.view.KeyEvent
import androidx.activity.OnBackPressedCallback
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.provider.Settings
import android.view.View
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.MimeTypeMap
import android.webkit.WebView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.content.pm.PackageInfoCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import java.io.File
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/** The app icons, the default one first. android-prepare.py checks them against variants.json. */
private val ICONS = listOf("moonlit", "dark", "light", "minimal", "violet", "sky", "sunrise")
private const val ICON_PACKAGE = "io.github.lin8x.fluidgallery"

class GalleryActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // Where this app sees the phone's storage, for the library server (folders.rs). It's
    // /storage/emulated/0 for most people, but another number for a second user, a work
    // profile or a cloned app. Set before the server starts in super.onCreate.
    try {
      android.system.Os.setenv("FG_STORAGE", storageRoot(), true)
    } catch (e: Exception) {}
    super.onCreate(savedInstanceState)
    keepClearOfSystemBars()
    hadAccess = access()
    // Asked once, on the first start. After that only when the person taps "Allow access" in
    // the app: asking at every start kept showing Android's prompt to people who had already
    // answered it, or who gave "All files" access instead (which needs no prompt).
    val prefs = getSharedPreferences("access", MODE_PRIVATE)
    if (!prefs.getBoolean("asked", false)) {
      prefs.edit().putBoolean("asked", true).apply()
      if (!allFiles()) askForPhotosAndVideos()
    }
    // Not when Android recreates the app: that photo was already opened.
    if (savedInstanceState == null) openFromOtherApp(intent)
    onBackPressedDispatcher.addCallback(this, backCallback)
    watchMedia()
  }

  override fun onDestroy() {
    try { contentResolver.unregisterContentObserver(mediaObserver) } catch (e: Exception) {}
    mainHandler.removeCallbacks(checkSoon)
    super.onDestroy()
  }

  // New photos and videos show up at once, as in Aves and other gallery apps: Android's media
  // index says when something changed (a ContentObserver), and the app asks it what changed
  // since it last looked, by the index's generation numbers (Android 11 and later) or by date
  // (before). Also whenever the app comes back to the front, for anything missed. Only those
  // files go to the library (/api/scan/paths), which adds them without reading every folder
  // again. When something was deleted or put in another app's trash, the library checks which
  // of its files are gone. The full scan at start and every half hour stays, as a safety net.
  private val mainHandler = Handler(Looper.getMainLooper())
  private val mediaPool = Executors.newSingleThreadExecutor()
  private val seenGen = ConcurrentHashMap<String, Long>()
  @Volatile private var seenTime = 0L
  @Volatile private var maybeRemoved = false
  private val changedUris = ConcurrentHashMap.newKeySet<Uri>()
  private val checkSoon = Runnable { mediaPool.execute { checkMedia() } }

  private val mediaObserver = object : ContentObserver(mainHandler) {
    // Android 11 and later: one call for a batch, and it says when files were deleted.
    override fun onChange(selfChange: Boolean, uris: Collection<Uri>, flags: Int) {
      if (flags and ContentResolver.NOTIFY_DELETE != 0) maybeRemoved = true
      mediaChanged()
    }

    // Before Android 11.
    override fun onChange(selfChange: Boolean, uri: Uri?) {
      if (uri != null) changedUris.add(uri)
      mediaChanged()
    }
  }

  private fun watchMedia() {
    mediaPool.execute { rememberMedia() }
    try {
      contentResolver.registerContentObserver(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, true, mediaObserver)
      contentResolver.registerContentObserver(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, true, mediaObserver)
    } catch (e: Exception) {
      // Some phones refuse while the media index isn't up yet; the scans still find everything.
    }
  }

  /** Where Android's media index is now: what's older is the startup scan's job. */
  private fun rememberMedia() {
    seenTime = System.currentTimeMillis() / 1000
    if (Build.VERSION.SDK_INT >= 30) {
      try {
        for (vol in MediaStore.getExternalVolumeNames(this)) seenGen[vol] = MediaStore.getGeneration(this, vol)
      } catch (e: Exception) {}
    }
  }

  // Files often change several times in a row (a camera saves a photo, then finishes it), and
  // the index may answer with what it had a moment before: wait until it's been quiet for a
  // moment. Coming back to the app checks at once: Android holds back changes from apps in the
  // background, so that's when most new photos are found.
  private fun mediaChanged(wait: Long = 300) {
    mainHandler.removeCallbacks(checkSoon)
    if (wait <= 0) mediaPool.execute { checkMedia() } else mainHandler.postDelayed(checkSoon, wait)
  }

  private fun checkMedia() {
    try {
      if (!hasAccess()) return
      val page = try { pageUrl() } catch (e: Exception) { null } ?: return
      val paths = JSONArray()
      var removed = maybeRemoved
      maybeRemoved = false
      if (Build.VERSION.SDK_INT >= 30) {
        for (vol in MediaStore.getExternalVolumeNames(this)) {
          val gen = MediaStore.getGeneration(this, vol)
          val since = seenGen[vol]
          seenGen[vol] = gen
          // A card put in just now: the next scan reads it.
          if (since == null || gen == since) continue
          val args = Bundle().apply {
            putString(ContentResolver.QUERY_ARG_SQL_SELECTION, "${MediaStore.MediaColumns.GENERATION_MODIFIED} > ? AND ${MediaStore.Files.FileColumns.MEDIA_TYPE} IN (1, 3)")
            putStringArray(ContentResolver.QUERY_ARG_SQL_SELECTION_ARGS, arrayOf(since.toString()))
            putInt(MediaStore.QUERY_ARG_MATCH_TRASHED, MediaStore.MATCH_INCLUDE)
          }
          contentResolver.query(MediaStore.Files.getContentUri(vol), arrayOf(MediaStore.MediaColumns.DATA, MediaStore.MediaColumns.IS_TRASHED), args, null)?.use { c ->
            while (c.moveToNext()) {
              // Put in another app's trash: the file was renamed, so check what's gone.
              if (c.getInt(1) != 0) removed = true
              else c.getString(0)?.let { paths.put(it) }
            }
          }
        }
      } else {
        val since = seenTime - 2
        seenTime = System.currentTimeMillis() / 1000
        val sel = "(${MediaStore.MediaColumns.DATE_ADDED} >= ? OR ${MediaStore.MediaColumns.DATE_MODIFIED} >= ?) AND ${MediaStore.Files.FileColumns.MEDIA_TYPE} IN (1, 3)"
        contentResolver.query(MediaStore.Files.getContentUri("external"), arrayOf(MediaStore.MediaColumns.DATA), sel, arrayOf(since.toString(), since.toString()), null)?.use { c ->
          while (c.moveToNext()) c.getString(0)?.let { paths.put(it) }
        }
        // A changed item that no longer answers was deleted.
        val uris = changedUris.toList()
        changedUris.clear()
        for (u in uris) {
          if (removed) break
          if (u.lastPathSegment?.toLongOrNull() == null) continue
          val gone = contentResolver.query(u, arrayOf(MediaStore.MediaColumns._ID), null, null, null)?.use { it.count == 0 } ?: true
          if (gone) removed = true
        }
      }
      if (paths.length() == 0 && !removed) return
      val body = JSONObject().put("paths", paths).put("removed", removed)
      upload("/api/scan/paths", body.toString().toByteArray(), page, "application/json")
    } catch (e: Exception) {
      // The next change, the next return to the app or the next scan picks it up.
    }
  }

  // The other direction: other apps (Discord, a messenger, Android's own photo picker) only see
  // photos that are in Android's media index, and a file saved by path isn't until Android is
  // asked to look at it. The library lists what it wrote or deleted since the last call
  // (/api/written, without hidden photos), and Android looks at those files. Once per app version
  // it also goes through the whole library, for files saved before (or when the app was closed
  // in between).
  private val indexPool = Executors.newSingleThreadExecutor()

  private fun indexFiles() {
    indexPool.execute {
      try {
        if (!hasAccess()) return@execute
        val page = pageUrl() ?: return@execute
        lookAt(strings(send("/api/written", ByteArray(0), page, "application/json")))
        val prefs = getSharedPreferences("access", MODE_PRIVATE)
        val version = PackageInfoCompat.getLongVersionCode(packageManager.getPackageInfo(packageName, 0))
        if (prefs.getLong("indexed", 0) != version) {
          val known = indexedPaths() ?: return@execute
          val own = "${storageRoot()}/Android/"
          lookAt(strings(fetchText("/api/shown", page)).filter { it !in known && !it.startsWith(own) && File(it).isFile })
          prefs.edit().putLong("indexed", version).apply()
        }
      } catch (e: Exception) {
        // The app is locked or still starting: the next change or start asks again.
      }
    }
  }

  private fun lookAt(paths: List<String>) {
    for (some in paths.chunked(500)) MediaScannerConnection.scanFile(applicationContext, some.toTypedArray(), null, null)
  }

  private fun strings(json: String): List<String> = JSONArray(json).let { a -> (0 until a.length()).map { a.getString(it) } }

  /** The photos and videos Android's media index has, or null when it doesn't answer. */
  @Suppress("DEPRECATION")
  private fun indexedPaths(): Set<String>? =
    contentResolver.query(
      MediaStore.Files.getContentUri("external"),
      arrayOf(MediaStore.MediaColumns.DATA),
      "${MediaStore.Files.FileColumns.MEDIA_TYPE} IN (1, 3)",
      null,
      null
    )?.use { c ->
      val v = HashSet<String>(c.count)
      while (c.moveToNext()) c.getString(0)?.let { v += it }
      v
    }

  // The back button and the back gesture: the library page closes what's on top first (the
  // photo viewer, an editor, a dialog, the menu, a selection: window.fgBack in App.svelte),
  // then goes back a page, and only then does Android leave the app.
  private val backCallback = object : OnBackPressedCallback(true) {
    override fun handleOnBackPressed() {
      val wv = webView
      if (wv == null) {
        leaveApp()
        return
      }
      wv.evaluateJavascript("(window.fgBack && window.fgBack()) ? 'closed' : ''") { r ->
        if (r?.contains("closed") == true) return@evaluateJavascript
        if (wv.canGoBack()) wv.goBack() else leaveApp()
      }
    }
  }

  private fun leaveApp() {
    backCallback.isEnabled = false
    onBackPressedDispatcher.onBackPressed()
    backCallback.isEnabled = true
  }

  // Older navigation sends the back key straight to the window: route it the same way.
  override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
    if (keyCode == KeyEvent.KEYCODE_BACK && event?.repeatCount == 0) {
      onBackPressedDispatcher.onBackPressed()
      return true
    }
    return super.onKeyDown(keyCode, event)
  }

  // The app runs as one task (singleTask): "Open with" and the rest while it's open arrive here.
  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    openFromOtherApp(intent)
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
    if (pendingOpen != null) tellOpened()
  }

  // "Open with", "Edit with" and Share from other apps (the intent filters that
  // scripts/android-prepare.py adds). Each photo or video is opened by its path when it has
  // one the app may read: the library then works on the file itself, so saving an edit changes
  // that file (the original is kept, as for any edit) and a copy goes next to it. Files from
  // another app's own storage have no such path: they are copied into this app's folder on the
  // phone and opened from there. When the other app allowed changing its file, saving writes
  // the edited photo back to it as well (Bridge.saveBack).
  // The library page takes what was opened (Bridge.takeOpened) when it's ready, or at once
  // when it hears `fg-open`.
  private class Opened(val source: Uri?, val writable: Boolean)

  private val opened = ConcurrentHashMap<String, Opened>()
  @Volatile private var pendingOpen: JSONObject? = null
  private var openCount = 0

  private fun openFromOtherApp(intent: Intent?) {
    val mode = when (intent?.action) {
      Intent.ACTION_EDIT -> "edit"
      Intent.ACTION_VIEW, Intent.ACTION_SEND, Intent.ACTION_SEND_MULTIPLE -> "view"
      else -> return
    }
    val uris = incomingUris(intent).take(MAX_OPEN)
    if (uris.isEmpty()) return
    val type = intent.type
    // Share puts the photo in the library; opening or editing it only shows it.
    val add = intent.action == Intent.ACTION_SEND || intent.action == Intent.ACTION_SEND_MULTIPLE
    val batch = ++openCount
    // Copying a long video takes a while: off the main thread, while the other app's
    // permission to read it still holds.
    Thread {
      val files = JSONArray()
      var error = ""
      uris.forEachIndexed { i, uri ->
        try {
          val writable = uri.scheme == "content" &&
            checkUriPermission(uri, Process.myPid(), Process.myUid(), Intent.FLAG_GRANT_WRITE_URI_PERMISSION) ==
            PackageManager.PERMISSION_GRANTED
          val path = realPath(uri)?.takeIf { File(it).canRead() }
          val token = "$batch-$i"
          if (path != null) {
            opened[token] = Opened(null, false)
            files.put(JSONObject().put("path", path).put("token", token).put("writable", false))
          } else {
            val copy = copyIn(uri, type, batch, i)
            opened[token] = Opened(uri, writable)
            files.put(JSONObject().put("path", copy.path).put("token", token).put("writable", writable).put("copy", true))
          }
        } catch (e: Exception) {
          error = "Couldn't open a file from the other app: ${e.message}"
        }
      }
      pendingOpen = JSONObject().put("mode", mode).put("add", add).put("files", files).put("error", error)
      tellOpened()
    }.start()
  }

  private fun tellOpened() {
    val wv = webView ?: return
    wv.post { wv.evaluateJavascript("window.dispatchEvent(new Event('fg-open'))", null) }
  }

  @Suppress("DEPRECATION")
  private fun incomingUris(intent: Intent): List<Uri> {
    val v = mutableListOf<Uri>()
    when (intent.action) {
      Intent.ACTION_SEND -> intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)?.let { v += it }
      Intent.ACTION_SEND_MULTIPLE -> intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)?.let { v += it }
      else -> intent.data?.let { v += it }
    }
    if (v.isEmpty()) {
      val clip = intent.clipData
      if (clip != null) for (i in 0 until clip.itemCount) clip.getItemAt(i).uri?.let { v += it }
    }
    return v.filter { it.scheme == "content" || it.scheme == "file" }.distinct()
  }

  /** The file's path on the phone, when the link says where it is; null otherwise. */
  private fun realPath(uri: Uri): String? = try {
    when {
      uri.scheme == "file" -> uri.path
      DocumentsContract.isDocumentUri(this, uri) -> {
        val id = DocumentsContract.getDocumentId(uri)
        when (uri.authority) {
          "com.android.externalstorage.documents" -> storagePath(id)
          "com.android.providers.downloads.documents" -> if (id.startsWith("raw:/")) id.removePrefix("raw:") else null
          "com.android.providers.media.documents" -> {
            val parts = id.split(':', limit = 2)
            val base = when (parts[0]) {
              "image" -> MediaStore.Images.Media.EXTERNAL_CONTENT_URI
              "video" -> MediaStore.Video.Media.EXTERNAL_CONTENT_URI
              else -> null
            }
            val n = parts.getOrNull(1)?.toLongOrNull()
            if (base != null && n != null) dataColumn(ContentUris.withAppendedId(base, n)) else null
          }
          else -> null
        }
      }
      uri.authority == MediaStore.AUTHORITY -> dataColumn(uri)
      else -> null
    }
  } catch (e: Exception) {
    null
  }

  @Suppress("DEPRECATION")
  private fun dataColumn(uri: Uri): String? =
    contentResolver.query(uri, arrayOf(MediaStore.MediaColumns.DATA), null, null, null)?.use {
      if (it.moveToFirst()) it.getString(0) else null
    }

  /** Copies a file another app handed over into Android/data/…/files/Opened on the phone. */
  private fun copyIn(uri: Uri, type: String?, batch: Int, i: Int): File {
    val shown = try {
      contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
        if (it.moveToFirst()) it.getString(0) else null
      }
    } catch (e: Exception) {
      null
    }
    var name = safeName(shown ?: uri.lastPathSegment ?: "photo")
    // The library tells photos from videos by the file's extension.
    val mime = contentResolver.getType(uri) ?: type
    val ext = mime?.let { MimeTypeMap.getSingleton().getExtensionFromMimeType(it) }
    if (ext != null && MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substringAfterLast('.', "").lowercase()) == null) {
      name = "$name.$ext"
    }
    val root = getExternalFilesDir(null) ?: filesDir
    val dir = File(root, "Opened/${System.currentTimeMillis()}-$batch-$i").apply { mkdirs() }
    val out = File(dir, name)
    val input = contentResolver.openInputStream(uri) ?: throw IllegalStateException("the other app sent nothing")
    input.use { inp -> out.outputStream().use { inp.copyTo(it) } }
    return out
  }

  private fun safeName(n: String) =
    n.replace(Regex("[\\\\/:*?\"<>|\\u0000-\\u001f]"), "_").trimStart('.').ifBlank { "photo" }

  override fun onResume() {
    super.onResume()
    accessChanged()
    mediaChanged(0)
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

  // "Allow access" in the app. Without photo access: Android's prompt, or, once Android stops
  // showing it (after "Don't allow" twice), the app's page in Android's settings. With photo
  // and video access already: the "All files access" page, for files Android's media index
  // leaves out.
  private fun askForAccess() {
    when (access()) {
      "none", "partial" -> {
        val prefs = getSharedPreferences("access", MODE_PRIVATE)
        val canPrompt = wanted().any { shouldShowRequestPermissionRationale(it) } || !prefs.getBoolean("asked", false)
        if (canPrompt) {
          prefs.edit().putBoolean("asked", true).apply()
          askForPhotosAndVideos()
        } else {
          startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
        }
      }
      else -> openAllFilesSettings()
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

  // Previews only Android can make: videos (phones have no FFmpeg) and photo formats the
  // library's own decoder doesn't read (HEIC, AVIF, RAW). Android's decoders are hardware
  // accelerated and read a camera photo's built-in small preview when it has one. Two at a
  // time; the ones on screen first (Bridge.preview), then the rest in the background
  // (Bridge.makePreviews, after scans), newest first. Each is sent to the library server like
  // any client-made preview and announced with an `fg-preview` event carrying its id.
  private val previewPool = Executors.newFixedThreadPool(2)
  private val previewQueued = ConcurrentHashMap.newKeySet<Long>()
  private val previewFailed = ConcurrentHashMap.newKeySet<Long>()
  @Volatile private var sweeping = false

  private fun queuePreview(id: Long, path: String, kind: String, page: String) {
    if (previewFailed.contains(id) || !previewQueued.add(id)) return
    previewPool.execute {
      val ok = try {
        val bmp = makePreview(File(path), kind)
        if (bmp != null) {
          val out = java.io.ByteArrayOutputStream()
          bmp.compress(Bitmap.CompressFormat.JPEG, 86, out)
          bmp.recycle()
          upload("/api/items/$id/thumb", out.toByteArray(), page)
          true
        } else false
      } catch (e: Exception) {
        false
      }
      previewQueued.remove(id)
      if (!ok) previewFailed.add(id)
      val wv = webView ?: return@execute
      wv.post {
        wv.evaluateJavascript("window.dispatchEvent(new CustomEvent('fg-preview', { detail: { id: $id, ok: $ok } }))", null)
      }
    }
  }

  private fun makePreview(f: File, kind: String): Bitmap? {
    val box = Size(PREVIEW, PREVIEW)
    if (kind == "video") {
      if (Build.VERSION.SDK_INT >= 29) {
        try {
          return ThumbnailUtils.createVideoThumbnail(f, box, null)
        } catch (e: Exception) {}
      }
      val r = MediaMetadataRetriever()
      return try {
        r.setDataSource(f.path)
        val frame = r.getFrameAtTime(1_000_000) ?: r.frameAtTime ?: return null
        fit(frame)
      } finally {
        try { r.release() } catch (e: Exception) {}
      }
    }
    if (Build.VERSION.SDK_INT >= 29) {
      try {
        return ThumbnailUtils.createImageThumbnail(f, box, null)
      } catch (e: Exception) {}
    }
    val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(f.path, o)
    var sample = 1
    while (o.outWidth / (sample * 2) >= PREVIEW && o.outHeight / (sample * 2) >= PREVIEW) sample *= 2
    return BitmapFactory.decodeFile(f.path, BitmapFactory.Options().apply { inSampleSize = sample })?.let { fit(it) }
  }

  private fun fit(b: Bitmap): Bitmap {
    val k = PREVIEW.toFloat() / maxOf(b.width, b.height)
    if (k >= 1f) return b
    val s = Bitmap.createScaledBitmap(b, maxOf(1, (b.width * k).toInt()), maxOf(1, (b.height * k).toInt()), true)
    if (s != b) b.recycle()
    return s
  }

  /** Every preview the library is still waiting for, in the background. */
  private fun sweepPreviews(page: String) {
    if (sweeping) return
    sweeping = true
    Thread {
      try {
        while (true) {
          val list = JSONArray(fetchText("/api/previews/wanted?limit=100", page))
          var queued = 0
          for (i in 0 until list.length()) {
            val o = list.getJSONObject(i)
            val id = o.getLong("id")
            if (previewFailed.contains(id)) continue
            queued++
            queuePreview(id, o.getString("path"), o.getString("kind"), page)
          }
          if (queued == 0) break
          // Let that batch finish before asking for the next.
          while (previewQueued.isNotEmpty()) Thread.sleep(200)
        }
      } catch (e: Exception) {
      } finally {
        sweeping = false
      }
    }.start()
  }

  // Only the page's address (the library's own server) is used, and that doesn't change while
  // the app runs: kept, so background work doesn't wait for the main thread, which is busy
  // just when the app comes back to the front.
  @Volatile private var libraryPage: String? = null

  private fun pageUrl(): String? {
    libraryPage?.let { return it }
    val wv = webView ?: return null
    val url = java.util.concurrent.FutureTask<String?> { wv.url }.also { wv.post(it) }.get()
    // Not the start page the app shows before the library is up.
    if (url != null && runCatching { URL(url).host }.getOrNull() == "127.0.0.1") libraryPage = url
    return url
  }

  private fun fetchText(path: String, page: String): String {
    val out = java.io.ByteArrayOutputStream()
    download(path, page, out)
    return out.toString("UTF-8")
  }

  private fun upload(path: String, body: ByteArray, page: String, type: String = "image/jpeg") {
    send(path, body, page, type)
  }

  /** Posts [body] to the library's own server and returns its answer. */
  private fun send(path: String, body: ByteArray, page: String, type: String): String {
    val origin = URL(page)
    val url = URL(origin, path)
    if (url.host != origin.host || url.port != origin.port) throw SecurityException("only the library's own server")
    val con = url.openConnection() as HttpURLConnection
    try {
      con.requestMethod = "POST"
      con.doOutput = true
      con.setRequestProperty("Content-Type", type)
      CookieManager.getInstance().getCookie(origin.toString())?.let { con.setRequestProperty("Cookie", it) }
      con.outputStream.use { it.write(body) }
      if (con.responseCode !in 200..299) throw IllegalStateException("the library refused it")
      return con.inputStream.bufferedReader().use { it.readText() }
    } finally {
      con.disconnect()
    }
  }

  // Android's WebView has no Web Share API and no folder picker, so the library calls these
  // instead (web/src/lib/desktop.js).
  inner class Bridge {
    /** Makes this item's preview now (it's on screen); answers with an `fg-preview` event. */
    @JavascriptInterface
    fun preview(id: Long, path: String, kind: String) {
      Thread {
        val page = try { pageUrl() } catch (e: Exception) { null } ?: return@Thread
        queuePreview(id, path, kind, page)
      }.start()
    }

    /** Makes every preview the library is still waiting for, in the background. */
    @JavascriptInterface
    fun makePreviews() {
      Thread {
        val page = try { pageUrl() } catch (e: Exception) { null } ?: return@Thread
        sweepPreviews(page)
      }.start()
    }

    /** Tells Android about files the library wrote or deleted, so other apps see them. */
    @JavascriptInterface
    fun indexFiles() = this@GalleryActivity.indexFiles()

    /** How much of the phone's storage the app may read: all, media, partial or none. */
    @JavascriptInterface
    fun access(): String = this@GalleryActivity.access()

    /** The Android half of the folder report (see report()). */
    @JavascriptInterface
    fun report(): String = try { this@GalleryActivity.report() } catch (e: Exception) { JSONObject().put("error", e.toString()).toString() }

    /** Whether Android has an "all files" setting for apps (Android 11 and later). */
    @JavascriptInterface
    fun hasAllFilesSetting(): Boolean = Build.VERSION.SDK_INT >= 30

    /**
     * Asks for access to every folder: opens Android's "All files access" page for this app
     * (Android 11 and later), or the storage permission prompt on older phones. Coming back
     * to the app scans again (onResume).
     */
    /** "Allow access": whatever gets the app further (see askForAccess). */
    @JavascriptInterface
    fun askAccess() {
      runOnUiThread {
        try {
          askForAccess()
        } catch (e: Exception) {}
      }
    }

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

    /**
     * What other apps handed over since the last call ("Open with", "Edit with", Share), as
     * JSON: { mode: "view" | "edit", add, files: [{ path, token, writable, copy }], error }, or ""
     * when nothing is waiting.
     */
    @JavascriptInterface
    fun takeOpened(): String {
      val p = pendingOpen ?: return ""
      pendingOpen = null
      return p.toString()
    }

    /**
     * An edit of an opened file was saved over it: writes the saved file ([url], the library's
     * own) back to the other app's file too, when that app allowed it. Answers with an
     * `fg-saved-back` event that carries what went wrong, or "".
     */
    @JavascriptInterface
    fun saveBack(token: String, url: String) {
      val wv = webView ?: return
      val o = opened[token]
      Thread {
        val error = try {
          val source = o?.takeIf { it.writable }?.source
          if (source == null) throw IllegalStateException("the other app didn't allow changing its file")
          val page = java.util.concurrent.FutureTask<String?> { wv.url }.also { wv.post(it) }.get()
          val out = try {
            contentResolver.openOutputStream(source, "wt")
          } catch (e: Exception) {
            contentResolver.openOutputStream(source, "w")
          } ?: throw IllegalStateException("the other app's file can't be written")
          out.use { download(url, page, it) }
          ""
        } catch (e: Exception) {
          e.message ?: "couldn't save to the other app"
        }
        wv.post {
          wv.evaluateJavascript(
            "window.dispatchEvent(new CustomEvent('fg-saved-back', { detail: ${JSONObject.quote(error)} }))",
            null
          )
        }
      }.start()
    }

    /**
     * Switches the home screen icon. Each icon is an activity-alias (android-prepare.py adds
     * them), and the one that's on is the one Android shows. The new one goes on first, so
     * there's never a moment with none.
     */
    @JavascriptInterface
    fun setAppIcon(id: String) {
      val names = ICONS.associateWith { ComponentName(packageName, "$ICON_PACKAGE.${if (it == ICONS[0]) "MainActivity" else "Icon_$it"}") }
      val wanted = if (id in names) id else ICONS[0]
      val on = PackageManager.COMPONENT_ENABLED_STATE_ENABLED
      val off = PackageManager.COMPONENT_ENABLED_STATE_DISABLED
      for ((icon, name) in names.entries.sortedByDescending { it.key == wanted }) {
        // Untouched aliases are as the manifest has them: only the first one on.
        val now = when (val s = packageManager.getComponentEnabledSetting(name)) {
          PackageManager.COMPONENT_ENABLED_STATE_DEFAULT -> if (icon == ICONS[0]) on else off
          else -> s
        }
        val want = if (icon == wanted) on else off
        if (now != want) packageManager.setComponentEnabledSetting(name, want, PackageManager.DONT_KILL_APP)
      }
    }

    /** Done with what another app opened: back to that app, as its back button would. */
    @JavascriptInterface
    fun leave() {
      runOnUiThread { moveTaskToBack(true) }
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
      return if (id.startsWith("raw:/")) id.removePrefix("raw:") else if (id == "downloads") "${storageRoot()}/Download" else null
    }
    if (uri.authority != "com.android.externalstorage.documents") return null
    return storagePath(id)
  }

  @Suppress("DEPRECATION")
  private fun storageRoot(): String =
    try { Environment.getExternalStorageDirectory().absolutePath } catch (e: Exception) { "/storage/emulated/0" }

  /**
   * The Android half of "Copy a report" in the folder checklist: the phone, what the app was
   * allowed, and the folders Android's own photo index lists with how many photos each has.
   * Folder paths and counts only, never file names or contents.
   */
  private fun report(): String {
    val o = JSONObject()
    o.put("android", Build.VERSION.RELEASE).put("sdk", Build.VERSION.SDK_INT)
    o.put("phone", "${Build.MANUFACTURER} ${Build.MODEL}")
    o.put("app", try { packageManager.getPackageInfo(packageName, 0).versionName } catch (e: Exception) { null })
    o.put("access", access())
    o.put("allFiles", allFiles())
    o.put("storage", storageRoot())
    o.put("storageState", try { Environment.getExternalStorageState() } catch (e: Exception) { e.toString() })
    o.put("user", Process.myUserHandle().toString())
    val perms = JSONObject()
    val names = mutableListOf(
      Manifest.permission.READ_EXTERNAL_STORAGE,
      "android.permission.READ_MEDIA_IMAGES",
      "android.permission.READ_MEDIA_VIDEO",
      "android.permission.READ_MEDIA_VISUAL_USER_SELECTED",
      "android.permission.ACCESS_MEDIA_LOCATION",
    )
    for (p in names) perms.put(p.substringAfterLast('.'), granted(p))
    o.put("permissions", perms)
    o.put("askedBefore", getSharedPreferences("access", MODE_PRIVATE).getBoolean("asked", false))
    // Android's photo index: where it says the photos are. If this lists folders that the
    // server can't read, the problem is file access; if it's empty, Android shows the app nothing.
    val folders = sortedMapOf<String, Int>()
    var total = 0
    var indexError: String? = null
    for (uri in listOf(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, MediaStore.Video.Media.EXTERNAL_CONTENT_URI)) {
      try {
        @Suppress("DEPRECATION")
        contentResolver.query(uri, arrayOf(MediaStore.MediaColumns.DATA), null, null, null)?.use { c ->
          val col = c.getColumnIndex(MediaStore.MediaColumns.DATA)
          while (c.moveToNext()) {
            total++
            val path = if (col >= 0) c.getString(col) else null
            val dir = path?.substringBeforeLast('/', "") ?: ""
            folders[dir] = (folders[dir] ?: 0) + 1
          }
        }
      } catch (e: Exception) {
        indexError = e.toString()
      }
    }
    o.put("indexTotal", total)
    if (indexError != null) o.put("indexError", indexError)
    val top = JSONArray()
    folders.entries.sortedByDescending { it.value }.take(25).forEach {
      top.put(JSONObject().put("folder", it.key).put("count", it.value))
    }
    o.put("indexFolders", top)
    return o.toString()
  }

  private fun storagePath(id: String): String? {
    val colon = id.indexOf(':')
    if (colon < 0) return null
    val volume = id.substring(0, colon)
    val rest = id.substring(colon + 1).trim('/')
    val root = if (volume.equals("primary", ignoreCase = true)) storageRoot() else "/storage/$volume"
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
      // Each file in its own folder, so two with the same name both arrive.
      val name = item.getString("name").replace(Regex("[\\\\/:*?\"<>|\\u0000-\\u001f]"), "_").trimStart('.').ifBlank { "file" }
      val out = File(File(dir, "$i").apply { mkdirs() }, name)
      out.outputStream().use { download(item.getString("url"), page, it, cookies) }
      out to item.optString("mime").ifEmpty { "application/octet-stream" }
    }
  }

  /** Reads one of the library's own files ([path] on the page's server) into [out]. */
  private fun download(
    path: String,
    page: String?,
    out: OutputStream,
    cookies: String? = page?.let { CookieManager.getInstance().getCookie(URL(it).toString()) },
  ) {
    val origin = page?.let { URL(it) } ?: throw IllegalStateException("the library isn't open yet")
    val url = URL(origin, path)
    if (url.protocol != origin.protocol || url.host != origin.host || url.port != origin.port) {
      throw SecurityException("only the library's own files can be shared")
    }
    val con = url.openConnection() as HttpURLConnection
    if (cookies != null) con.setRequestProperty("Cookie", cookies)
    try {
      if (con.responseCode !in 200..299) {
        val body = con.errorStream?.bufferedReader()?.readText().orEmpty()
        val msg = runCatching { JSONObject(body).optString("error") }.getOrNull()
        throw IllegalStateException(msg?.ifEmpty { null } ?: "couldn't read the file from the library")
      }
      con.inputStream.use { it.copyTo(out) }
    } finally {
      con.disconnect()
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
    // Long side of the previews Android makes (the library keeps a 320 one and this one).
    private const val PREVIEW = 640

    // At most this many files from one Share.
    private const val MAX_OPEN = 50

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
