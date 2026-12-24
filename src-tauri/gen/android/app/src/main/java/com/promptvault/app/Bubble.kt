package com.promptvault.app

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.graphics.PixelFormat
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import android.view.ContextThemeWrapper
import android.view.Gravity
import android.view.LayoutInflater
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowManager
import android.view.WindowManager.LayoutParams
import android.widget.ImageView
import android.widget.TextView
import kotlin.math.abs
import kotlin.math.hypot
import org.json.JSONObject

/**
 * Your favorites over other apps: a round button at the side of the screen that opens a short list. It's
 * away while Ambren itself is on the screen, and it never exists while the lock is on.
 */
class Bubble : Service() {
  private val windows by lazy { getSystemService(WindowManager::class.java) }
  private val later = Handler(Looper.getMainLooper())
  private val kept by lazy { getSharedPreferences("bubble", Context.MODE_PRIVATE) }
  private var button: View? = null
  private var list: View? = null
  private var bin: View? = null
  private var closed = 0L // when a tap next to the list closed it

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    try {
      startForeground(1, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
      if (intent?.action == AWAY || !allowed(this)) {
        stopSelf()
        return START_NOT_STICKY
      }
      if (button == null) show()
      running = this
    } catch (e: Exception) {
      Log.w("Ambren", "no bubble", e)
      stopSelf()
      return START_NOT_STICKY
    }
    return START_STICKY
  }

  override fun onDestroy() {
    running = null
    later.removeCallbacksAndMessages(null)
    listOf(list, bin, button).forEach(::take)
    list = null
    bin = null
    button = null
    super.onDestroy()
  }

  /** Turned to its side, or another size: back to its place at the edge. The language can be new too. */
  override fun onConfigurationChanged(config: Configuration) {
    super.onConfigurationChanged(config)
    close()
    button?.let { windows.updateViewLayout(it, place(it.layoutParams as LayoutParams)) }
    if (running != null) getSystemService(NotificationManager::class.java).notify(1, notification())
  }

  private fun notification(): Notification {
    val channel = NotificationChannel("bubble", getString(R.string.bubble_channel), NotificationManager.IMPORTANCE_MIN)
    channel.setShowBadge(false)
    getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    val fixed = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    val away = PendingIntent.getService(this, 3, Intent(this, Bubble::class.java).setAction(AWAY), fixed)
    return Notification.Builder(this, "bubble")
      .setSmallIcon(R.drawable.icon_plain)
      .setContentTitle(getString(R.string.bubble_title))
      .setContentIntent(PendingIntent.getActivity(this, 4, Favorites.open(this), fixed))
      .addAction(Notification.Action.Builder(null, getString(R.string.put_away_action), away).build())
      .setOngoing(true)
      .build()
  }

  /* ---------- where things are ---------- */

  private fun dp(n: Int) = (n * resources.displayMetrics.density).toInt()

  /** The part of the screen without the bars and the camera: left, top, width, height. */
  private fun room(): IntArray {
    val all = windows.maximumWindowMetrics
    val bars = all.windowInsets.getInsetsIgnoringVisibility(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
    return intArrayOf(bars.left, bars.top, all.bounds.width() - bars.left - bars.right, all.bounds.height() - bars.top - bars.bottom)
  }

  private fun window(width: Int, height: Int, flags: Int) =
    LayoutParams(width, height, LayoutParams.TYPE_APPLICATION_OVERLAY, LayoutParams.FLAG_NOT_FOCUSABLE or LayoutParams.FLAG_LAYOUT_IN_SCREEN or LayoutParams.FLAG_LAYOUT_NO_LIMITS or flags, PixelFormat.TRANSLUCENT)
      .apply { gravity = Gravity.TOP or Gravity.LEFT }

  /** At the side where it was left. */
  private fun place(at: LayoutParams): LayoutParams {
    val (left, top, width, height) = room()
    at.x = if (kept.getBoolean("left", false)) left + dp(EDGE) else left + width - at.width - dp(EDGE)
    at.y = top + ((height - at.height) * kept.getFloat("down", 0.4f)).toInt().coerceIn(0, maxOf(0, height - at.height))
    return at
  }

  private fun take(view: View?) {
    if (view != null && view.isAttachedToWindow) windows.removeViewImmediate(view)
  }

  // Its own look, also when the phone turns dark while it's there.
  private fun inflate(layout: Int, into: ViewGroup? = null) =
    LayoutInflater.from(ContextThemeWrapper(createConfigurationContext(resources.configuration), R.style.Theme_prompt_vault)).inflate(layout, into, false)

  /* ---------- the button ---------- */

  @SuppressLint("ClickableViewAccessibility") // a tap goes through performClick
  private fun show() {
    val view = inflate(R.layout.bubble)
    val at = place(window(dp(SIZE), dp(SIZE), 0))
    var fromX = 0f
    var fromY = 0f
    var x = 0
    var y = 0
    var moving = false
    view.setOnClickListener {
      if (list != null) close()
      else if (SystemClock.uptimeMillis() - closed > 400) open() // this same tap may have closed it just now
    }
    view.setOnTouchListener { _, e ->
      when (e.actionMasked) {
        MotionEvent.ACTION_DOWN -> {
          fromX = e.rawX
          fromY = e.rawY
          x = at.x
          y = at.y
          moving = false
        }
        MotionEvent.ACTION_MOVE -> {
          if (!moving && hypot(e.rawX - fromX, e.rawY - fromY) > ViewConfiguration.get(this).scaledTouchSlop) {
            moving = true
            close()
            showBin()
          }
          if (moving) {
            at.x = x + (e.rawX - fromX).toInt()
            at.y = y + (e.rawY - fromY).toInt()
            windows.updateViewLayout(view, at)
            bin?.isActivated = overBin(at)
          }
        }
        MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
          val away = moving && e.actionMasked == MotionEvent.ACTION_UP && overBin(at)
          take(bin)
          bin = null
          if (away) stopSelf()
          else if (moving) {
            val (left, top, width, height) = room()
            kept.edit()
              .putBoolean("left", at.x + at.width / 2 < left + width / 2)
              .putFloat("down", ((at.y - top).toFloat() / maxOf(1, height - at.height)).coerceIn(0f, 1f))
              .apply()
            windows.updateViewLayout(view, place(at))
          } else if (e.actionMasked == MotionEvent.ACTION_UP) view.performClick()
        }
      }
      true
    }
    view.visibility = if (front) View.GONE else View.VISIBLE
    windows.addView(view, at)
    button = view
  }

  private fun showBin() {
    val view = inflate(R.layout.bubble_bin)
    val (left, top, width, height) = room()
    val at = window(dp(BIN), dp(BIN), LayoutParams.FLAG_NOT_TOUCHABLE)
    at.x = left + (width - at.width) / 2
    at.y = top + height - at.height - dp(28)
    windows.addView(view, at)
    bin = view
  }

  private fun overBin(at: LayoutParams): Boolean {
    val there = bin?.layoutParams as? LayoutParams ?: return false
    return abs(at.x + at.width / 2 - there.x - there.width / 2) < dp(BIN) && abs(at.y + at.height / 2 - there.y - there.height / 2) < dp(BIN)
  }

  /* ---------- the list ---------- */

  @SuppressLint("ClickableViewAccessibility")
  private fun open() {
    if (Lock.isOn(this)) return stopSelf()
    val view = inflate(R.layout.bubble_list)
    val rows = view.findViewById<ViewGroup>(R.id.rows)
    val all = Favorites.list(this)
    all.forEach { p ->
      val row = inflate(R.layout.widget_row, rows)
      row.findViewById<TextView>(R.id.title).text = p.optString("title")
      row.findViewById<TextView>(R.id.words).text = p.optString("words")
      row.findViewById<ImageView>(R.id.sign).setImageResource(if (p.has("text")) R.drawable.widget_copy else R.drawable.widget_open)
      row.setOnClickListener { use(p, row) }
      rows.addView(row)
    }
    view.findViewById<View>(R.id.none).visibility = if (all.isEmpty()) View.VISIBLE else View.GONE
    view.findViewById<View>(R.id.head).setOnClickListener {
      close()
      startActivity(Favorites.open(this))
    }
    view.setOnTouchListener { _, e ->
      if (e.actionMasked == MotionEvent.ACTION_OUTSIDE) {
        close()
        closed = SystemClock.uptimeMillis()
      }
      false
    }

    val (left, top, width, height) = room()
    val by = button?.layoutParams as? LayoutParams ?: return
    val gap = dp(8)
    val wide = minOf(dp(300), width - by.width - dp(EDGE) - 3 * gap)
    view.measure(View.MeasureSpec.makeMeasureSpec(wide, View.MeasureSpec.EXACTLY), View.MeasureSpec.UNSPECIFIED)
    val high = minOf(view.measuredHeight, dp(380), height - 2 * gap)
    val at = window(wide, high, LayoutParams.FLAG_NOT_TOUCH_MODAL or LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH)
    at.x = if (kept.getBoolean("left", false)) by.x + by.width + gap else by.x - wide - gap
    at.y = (by.y + (by.height - high) / 2).coerceIn(top + gap, top + height - high - gap)
    windows.addView(view, at)
    list = view
  }

  private fun close() {
    later.removeCallbacksAndMessages(null)
    take(list)
    list = null
  }

  private fun use(p: JSONObject, row: View) {
    val id = p.optString("id")
    if (!p.has("text")) {
      close()
      startActivity(Favorites.open(this, "copy", id))
      return
    }
    getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Ambren", p.getString("text")))
    Favorites.used(this, id)
    row.findViewById<TextView>(R.id.words).text = getString(R.string.copied)
    row.findViewById<ImageView>(R.id.sign).setImageResource(R.drawable.widget_done)
    later.removeCallbacksAndMessages(null)
    later.postDelayed(::close, 700)
  }

  companion object {
    private const val AWAY = "com.promptvault.app.AWAY"
    private const val SIZE = 56
    private const val BIN = 64
    private const val EDGE = 6

    private var running: Bubble? = null

    /** Whether Ambren itself is on the screen. */
    var front = false
      set(value) {
        field = value
        running?.apply {
          close()
          button?.visibility = if (value) View.GONE else View.VISIBLE
        }
      }

    fun allowed(context: Context) = Settings.canDrawOverlays(context) && !Lock.isOn(context)

    /** Returns whether it's there now. */
    fun change(context: Context, on: Boolean): Boolean {
      val service = Intent(context, Bubble::class.java)
      if (on && allowed(context)) {
        context.startForegroundService(service)
        return true
      }
      context.stopService(service)
      return false
    }
  }
}
