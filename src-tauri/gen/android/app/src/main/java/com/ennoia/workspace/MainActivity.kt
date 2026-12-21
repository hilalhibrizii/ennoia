package com.ennoia.workspace

import android.graphics.Color
import android.os.Bundle
import android.view.View
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  override val handleBackNavigation: Boolean = false
  private var currentWebView: WebView? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    val surfaceColor = Color.parseColor("#191919")
    enableEdgeToEdge(
      statusBarStyle = SystemBarStyle.dark(surfaceColor),
      navigationBarStyle = SystemBarStyle.dark(surfaceColor)
    )
    super.onCreate(savedInstanceState)

    val root = findViewById<View>(android.R.id.content)
    root.setBackgroundColor(surfaceColor)
    ViewCompat.setOnApplyWindowInsetsListener(root) { view, windowInsets ->
      val bars = windowInsets.getInsets(
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
      )
      val ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime())
      view.setPadding(
        bars.left,
        bars.top,
        bars.right,
        maxOf(bars.bottom, ime.bottom)
      )
      WindowInsetsCompat.CONSUMED
    }

    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        val wv = currentWebView
        if (wv == null) {
          isEnabled = false
          onBackPressedDispatcher.onBackPressed()
          isEnabled = true
          return
        }
        wv.evaluateJavascript("(function(){ return window.__ennoiaHandleBack ? !!window.__ennoiaHandleBack() : false; })()") { result ->
          if (result != "true") {
            if (wv.canGoBack()) {
              wv.goBack()
            } else {
              moveTaskToBack(true)
            }
          }
        }
      }
    })
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    currentWebView = webView
    webView.setBackgroundColor(Color.parseColor("#191919"))
    webView.overScrollMode = View.OVER_SCROLL_NEVER
  }

  override fun onPause() {
    super.onPause()
    EnnoiaWidgetUpdater.updateAll(this)
  }
}
