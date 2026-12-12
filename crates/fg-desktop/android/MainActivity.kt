// Copied over the generated MainActivity by scripts/android-prepare.py.
package io.github.lin8x.fluidgallery

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.View
import androidx.core.app.ActivityCompat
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

  // The library reads the phone's photos and videos straight from storage. The app scans
  // again by itself once access is granted.
  private fun askForPhotosAndVideos() {
    val wanted = mutableListOf<String>()
    if (Build.VERSION.SDK_INT >= 33) {
      wanted += Manifest.permission.READ_MEDIA_IMAGES
      wanted += Manifest.permission.READ_MEDIA_VIDEO
    } else {
      wanted += Manifest.permission.READ_EXTERNAL_STORAGE
    }
    // Without this Android hides where photos were taken, and Places stays empty.
    if (Build.VERSION.SDK_INT >= 29) wanted += Manifest.permission.ACCESS_MEDIA_LOCATION
    val missing = wanted.filter {
      ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
    }
    if (missing.isNotEmpty()) ActivityCompat.requestPermissions(this, missing.toTypedArray(), 1)
  }
}
