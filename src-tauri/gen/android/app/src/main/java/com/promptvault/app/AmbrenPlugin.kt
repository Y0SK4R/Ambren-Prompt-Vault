package com.promptvault.app

import android.Manifest
import android.app.Activity
import android.app.StatusBarManager
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Intent
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.VibratorManager
import android.provider.MediaStore
import android.provider.Settings
import android.view.HapticFeedbackConstants
import android.view.View
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.ActivityResult
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.FileProvider
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import app.tauri.PermissionState
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.Permission
import app.tauri.annotation.PermissionCallback
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File
import kotlin.concurrent.thread

@InvokeArg
class BuzzArgs {
  var kind: String = "tap"
  var how: String = "normal"
}

@InvokeArg
class LanguageArgs {
  var language: String = "en"
}

@InvokeArg
class FloatArgs {
  var on: Boolean = false
  var ask: Boolean = false
}

@InvokeArg
class CopyArgs {
  var text: String = ""
  var html: String = ""
}

@InvokeArg
class BarsArgs {
  var dark: Boolean = false
}

@InvokeArg
class LockArgs {
  var on: Boolean = false
  var after: Int = 1
}

@InvokeArg
class WidgetArgs {
  var list: String? = null
}

@InvokeArg
class PictureArgs {
  var from: String = ""
  var to: String = ""
}

@InvokeArg
class FolderArgs {
  var folder: String = ""
  var file: String = ""
  var name: String = ""
  var names: Array<String> = emptyArray()
}

/** What only Android can do. The commands are called from src-tauri/src/mobile.rs. */
@TauriPlugin(permissions = [Permission(strings = [Manifest.permission.CAMERA], alias = "camera")])
class AmbrenPlugin(private val activity: Activity) : Plugin(activity) {
  private var page: WebView? = null
  private var shared: String? = null
  private var picture: Uri? = null // one that another app shared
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
        if (Lock.covered) {
          activity.moveTaskToBack(true)
          return
        }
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
    // Coming back through the list of recent apps isn't sharing it again.
    if (intent == null || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
    val what = intent.getStringExtra("do")
    if (what != null) {
      shared = JSObject().put("do", what).put("id", intent.getStringExtra("id")).toString()
      intent.removeExtra("do")
      return
    }
    if (intent.action != Intent.ACTION_SEND) return
    if (intent.type?.startsWith("image/") == true) {
      picture = intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java) ?: return
      shared = JSObject().put("picture", true).toString()
      intent.removeExtra(Intent.EXTRA_STREAM)
      return
    }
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
    invoke.resolve(JSObject().put("name", if (name.isNullOrBlank()) Build.MODEL else name).put("room", room).put("lock", lock()))
  }

  /** Copies a text with its formatting; apps that can't use that get the plain text. */
  @Command
  fun copy(invoke: Invoke) {
    val args = invoke.parseArgs(CopyArgs::class.java)
    activity.runOnUiThread {
      try {
        activity.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newHtmlText("Ambren", args.text, args.html))
        invoke.resolve(JSObject())
      } catch (e: Exception) {
        invoke.reject(e.message ?: "Couldn’t copy")
      }
    }
  }

  /* ---------- the lock and the widget ---------- */

  private fun lock() = JSObject().put("on", Lock.isOn(activity)).put("after", Lock.after(activity)).put("able", Lock.able(activity))

  /** Turning it on or off asks for the fingerprint too. Answers with how it is now. */
  @Command
  fun lock(invoke: Invoke) {
    val args = invoke.parseArgs(LockArgs::class.java)
    val main = activity as AppCompatActivity
    val change = {
      Lock.change(main, args.on, args.after)
      if (args.on) Bubble.change(activity, false)
      if (args.on) Favorites.save(activity, null) else Favorites.draw(activity)
      invoke.resolve(lock())
    }
    activity.runOnUiThread {
      if (args.on == Lock.isOn(activity)) change()
      else if (!Lock.able(activity)) invoke.resolve(lock())
      else Lock.prompt(main, activity.getString(if (args.on) R.string.turn_on_lock else R.string.turn_off_lock)) { if (it) change() else invoke.resolve(lock()) }
    }
  }

  @Command
  fun widget(invoke: Invoke) = aside(invoke) {
    Favorites.save(activity, invoke.parseArgs(WidgetArgs::class.java).list)
    JSObject()
  }

  /** What was copied from the widget since the last time. */
  @Command
  fun used(invoke: Invoke) {
    invoke.resolve(JSObject().put("list", JSArray(Favorites.used(activity))))
  }

  /** The bubble over other apps. Answers whether it's there; `ask` opens Android's own page to allow it. */
  @Command
  fun float(invoke: Invoke) {
    val args = invoke.parseArgs(FloatArgs::class.java)
    if (args.on && args.ask && !Settings.canDrawOverlays(activity)) {
      away(invoke, Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${activity.packageName}")), "floatAllowed")
      return
    }
    floated(invoke, args)
  }

  @ActivityCallback
  fun floatAllowed(invoke: Invoke, result: ActivityResult) = floated(invoke, invoke.parseArgs(FloatArgs::class.java))

  private fun floated(invoke: Invoke, args: FloatArgs) {
    val on = Bubble.change(activity, args.on)
    // Only for the quiet notification that comes with it. The bubble works without.
    if (on && args.ask) activity.requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 0)
    invoke.resolve(JSObject().put("on", on))
  }

  /** Android shows its own question whether the tile may be added to the quick settings. */
  @Command
  fun tile(invoke: Invoke) {
    activity.getSystemService(StatusBarManager::class.java).requestAddTileService(
      ComponentName(activity, Tile::class.java),
      activity.getString(R.string.tile_name),
      Icon.createWithResource(activity, R.drawable.icon_tile),
      activity.mainExecutor,
    ) { answer ->
      if (answer >= StatusBarManager.TILE_ADD_REQUEST_ERROR_MISMATCHED_PACKAGE) invoke.reject("Android answered $answer.")
      else invoke.resolve(JSObject().put("there", answer != StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_NOT_ADDED))
    }
  }

  /* ---------- pictures and files ---------- */

  /** Work that may take a moment, away from what draws the screen. */
  private fun aside(invoke: Invoke, work: () -> JSObject) {
    thread {
      try {
        invoke.resolve(work())
      } catch (e: Exception) {
        invoke.reject(e.message ?: "That didn’t work.")
      }
    }
  }

  private fun away(invoke: Invoke, intent: Intent, then: String) {
    try {
      Lock.trip()
      startActivityForResult(invoke, intent, then)
    } catch (e: Exception) {
      invoke.reject("No app on this phone can do that.")
    }
  }

  private val photo get() = File(activity.cacheDir, "out/photo.jpg")
  private fun address(file: File) = FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", file)

  /** A picture as plain colors in the file `to`: { width, height }, or {} when none was chosen. */
  @Command
  fun picture(invoke: Invoke) {
    when (invoke.parseArgs(PictureArgs::class.java).from) {
      "shared" -> {
        val from = picture
        picture = null
        if (from == null) invoke.resolve(JSObject()) else colors(invoke, from)
      }
      "camera" -> if (getPermissionState("camera") == PermissionState.GRANTED) shoot(invoke) else requestPermissionForAlias("camera", invoke, "allowed")
      else -> away(invoke, Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*"), "chosen")
    }
  }

  @PermissionCallback
  fun allowed(invoke: Invoke) {
    if (getPermissionState("camera") == PermissionState.GRANTED) shoot(invoke)
    else invoke.reject("Allow the camera for Ambren: open your phone’s settings, then Apps, Ambren, Permissions.")
  }

  private fun shoot(invoke: Invoke) {
    photo.parentFile?.mkdirs()
    photo.delete()
    val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, address(photo))
    away(invoke, intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION), "taken")
  }

  @ActivityCallback
  fun taken(invoke: Invoke, result: ActivityResult) {
    if (result.resultCode == Activity.RESULT_OK && photo.length() > 0) colors(invoke, address(photo)) { photo.delete() }
    else {
      photo.delete()
      invoke.resolve(JSObject())
    }
  }

  @ActivityCallback
  fun chosen(invoke: Invoke, result: ActivityResult) {
    val from = result.data?.data
    if (result.resultCode == Activity.RESULT_OK && from != null) colors(invoke, from) else invoke.resolve(JSObject())
  }

  private fun colors(invoke: Invoke, from: Uri, after: () -> Unit = {}) = aside(invoke) {
    try {
      val picture = Colors(activity, from, File(invoke.parseArgs(PictureArgs::class.java).to))
      JSObject().put("width", picture.width).put("height", picture.height)
    } catch (e: Exception) {
      throw Exception("That picture can’t be opened.")
    } finally {
      after()
    }
  }

  /** Where backups should go: { folder }, or {} when nothing was chosen. */
  @Command
  fun folder(invoke: Invoke) = away(invoke, Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), "folderChosen")

  @ActivityCallback
  fun folderChosen(invoke: Invoke, result: ActivityResult) {
    val at = result.data?.data ?: return invoke.resolve(JSObject())
    activity.contentResolver.takePersistableUriPermission(at, Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
    invoke.resolve(JSObject().put("folder", at.toString()))
  }

  @Command
  fun folderList(invoke: Invoke) = aside(invoke) {
    val files = JSArray()
    Folder(activity, invoke.parseArgs(FolderArgs::class.java).folder).list().forEach { files.put(JSObject().put("name", it.name).put("size", it.size)) }
    JSObject().put("files", files)
  }

  @Command
  fun folderPut(invoke: Invoke) = aside(invoke) {
    val args = invoke.parseArgs(FolderArgs::class.java)
    Folder(activity, args.folder).put(File(args.file), args.name)
    JSObject()
  }

  @Command
  fun folderGet(invoke: Invoke) = aside(invoke) {
    val args = invoke.parseArgs(FolderArgs::class.java)
    Folder(activity, args.folder).get(args.name, File(args.file))
    JSObject()
  }

  @Command
  fun folderDrop(invoke: Invoke) = aside(invoke) {
    val args = invoke.parseArgs(FolderArgs::class.java)
    Folder(activity, args.folder).drop(args.names.toList())
    JSObject()
  }

  /** Any file the user points at, copied to `file`: { name }, or {}. */
  @Command
  fun pick(invoke: Invoke) =
    away(invoke, Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), "picked")

  @ActivityCallback
  fun picked(invoke: Invoke, result: ActivityResult) {
    val from = result.data?.data ?: return invoke.resolve(JSObject())
    aside(invoke) {
      Folder.copy(activity, from, File(invoke.parseArgs(FolderArgs::class.java).file))
      JSObject().put("name", from.lastPathSegment)
    }
  }

  /** Android itself asks whether the new version may be installed. */
  @Command
  fun install(invoke: Invoke) {
    try {
      val at = address(File(invoke.parseArgs(FolderArgs::class.java).file))
      Lock.trip()
      activity.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(at, "application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
      invoke.resolve()
    } catch (e: Exception) {
      invoke.reject("Android can’t open the new version.")
    }
  }

  /* ---------- the rest ---------- */

  /** What another app shared, once. */
  @Command
  fun shared(invoke: Invoke) {
    val answer = shared?.let { JSObject(it) } ?: JSObject()
    shared = null
    invoke.resolve(answer)
  }

  /** The app's language, "en" or "es". The widget is drawn again in it. */
  @Command
  fun language(invoke: Invoke) {
    val tag = invoke.parseArgs(LanguageArgs::class.java).language
    activity.runOnUiThread {
      val manager = activity.getSystemService(android.app.LocaleManager::class.java)
      if (manager.applicationLocales.toLanguageTags() != tag) manager.applicationLocales = android.os.LocaleList.forLanguageTags(tag)
      // The new language reaches this app a moment later, so the widget gets it here.
      val config = android.content.res.Configuration(activity.resources.configuration).apply { setLocale(java.util.Locale.forLanguageTag(tag)) }
      Favorites.draw(activity.createConfigurationContext(config))
      invoke.resolve()
    }
  }

  @Command
  fun buzz(invoke: Invoke) {
    val args = invoke.parseArgs(BuzzArgs::class.java)
    if (args.how == "normal") {
      val kind = when (args.kind) {
        "hold" -> HapticFeedbackConstants.LONG_PRESS
        "done" -> HapticFeedbackConstants.CONFIRM
        else -> HapticFeedbackConstants.CLOCK_TICK
      }
      activity.runOnUiThread { page?.performHapticFeedback(kind) }
    } else {
      val strong = args.how == "strong"
      val time = if (args.kind == "tap") 12L else 24L
      val buzz = VibrationEffect.createOneShot(if (strong) time * 2 else time, if (strong) 255 else 50)
      // As a touch, so that Android's own switch for those counts here too.
      activity.getSystemService(VibratorManager::class.java).defaultVibrator.vibrate(buzz, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_TOUCH))
    }
    invoke.resolve()
  }

  @Command
  fun bars(invoke: Invoke) {
    val dark = invoke.parseArgs(BarsArgs::class.java).dark
    activity.runOnUiThread {
      val bars = WindowCompat.getInsetsController(activity.window, activity.window.decorView)
      bars.isAppearanceLightStatusBars = !dark
      bars.isAppearanceLightNavigationBars = !dark
      activity.window.isNavigationBarContrastEnforced = false
    }
    invoke.resolve()
  }
}
