package com.promptvault.app

import android.app.Activity
import android.content.Intent
import android.os.Build
import android.provider.Settings
import android.view.HapticFeedbackConstants
import android.view.View
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

@InvokeArg
class BuzzArgs {
  var kind: String = "tap"
}

@InvokeArg
class BarsArgs {
  var dark: Boolean = false
}

/** What only Android can do. The commands are called from src-tauri/src/mobile.rs. */
@TauriPlugin
class AmbrenPlugin(private val activity: Activity) : Plugin(activity) {
  private var page: WebView? = null
  private var shared: String? = null
  private var room = "0,0,0,0,0"

  override fun load(webView: WebView) {
    page = webView
    webView.overScrollMode = View.OVER_SCROLL_NEVER
    take(activity.intent)

    // The page asks for this room itself, so that it can draw behind Android's bars. For the
    // keyboard the page gets smaller instead, so that what you write stays in sight.
    val frame = webView.parent as? View ?: webView
    ViewCompat.setOnApplyWindowInsetsListener(frame) { view, all ->
      val bars = all.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      val keyboard = all.getInsets(WindowInsetsCompat.Type.ime()).bottom
      view.setPadding(0, 0, 0, keyboard)
      val density = view.resources.displayMetrics.density
      val sides = listOf(bars.top, bars.right, if (keyboard > 0) 0 else bars.bottom, bars.left, keyboard)
      room = sides.joinToString(",") { (it / density).toString() }
      say("room", room)
      WindowInsetsCompat.Builder(all)
        .setInsets(WindowInsetsCompat.Type.systemBars(), Insets.NONE)
        .setInsets(WindowInsetsCompat.Type.displayCutout(), Insets.NONE)
        .setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE)
        .build()
    }
    frame.post { ViewCompat.requestApplyInsets(frame) }

    // The page closes what's on top. When there's nothing left to close, Ambren goes to the background.
    val back = object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        webView.evaluateJavascript("!!(window.PVBack && window.PVBack())") { done ->
          if (done != "true") activity.moveTaskToBack(true)
        }
      }
    }
    (activity as AppCompatActivity).onBackPressedDispatcher.addCallback(activity, back)
  }

  /** Tells the page something. Only plain words and numbers go through here. */
  private fun say(what: String, value: String) {
    page?.post { page?.evaluateJavascript("window.PVPhone && window.PVPhone('$what', '$value')", null) }
  }

  private fun take(intent: Intent?) {
    if (intent?.action != Intent.ACTION_SEND || intent.type != "text/plain") return
    // Coming back through the list of recent apps isn't sharing it again.
    if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
    val text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString().orEmpty()
    val title = intent.getStringExtra(Intent.EXTRA_SUBJECT).orEmpty()
    if (text.isBlank()) return
    shared = JSObject().put("text", text.take(500_000)).put("title", title.take(300)).toString()
    intent.removeExtra(Intent.EXTRA_TEXT)
  }

  override fun onNewIntent(intent: Intent) {
    take(intent)
    if (shared != null) say("shared", "")
  }

  @Command
  fun ready(invoke: Invoke) {
    val name = Settings.Global.getString(activity.contentResolver, Settings.Global.DEVICE_NAME)
    invoke.resolve(JSObject().put("name", if (name.isNullOrBlank()) Build.MODEL else name).put("room", room))
  }

  /** What another app shared, once. */
  @Command
  fun shared(invoke: Invoke) {
    val answer = shared?.let { JSObject(it) } ?: JSObject()
    shared = null
    invoke.resolve(answer)
  }

  @Command
  fun buzz(invoke: Invoke) {
    val kind = when (invoke.parseArgs(BuzzArgs::class.java).kind) {
      "hold" -> HapticFeedbackConstants.LONG_PRESS
      "done" -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY
      else -> HapticFeedbackConstants.CLOCK_TICK
    }
    activity.runOnUiThread { page?.performHapticFeedback(kind) }
    invoke.resolve()
  }

  @Command
  fun bars(invoke: Invoke) {
    val dark = invoke.parseArgs(BarsArgs::class.java).dark
    activity.runOnUiThread {
      val bars = WindowCompat.getInsetsController(activity.window, activity.window.decorView)
      bars.isAppearanceLightStatusBars = !dark
      bars.isAppearanceLightNavigationBars = !dark
      if (Build.VERSION.SDK_INT >= 29) activity.window.isNavigationBarContrastEnforced = false
    }
    invoke.resolve()
  }
}
