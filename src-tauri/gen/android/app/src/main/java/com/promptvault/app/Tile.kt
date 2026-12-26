package com.promptvault.app

import android.app.Activity
import android.app.PendingIntent
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.service.quicksettings.Tile as Button
import android.service.quicksettings.TileService
import android.view.View
import android.view.ViewGroup

/** A button in Android's quick settings: your favorites over the app you're in, and one tap copies. */
class Tile : TileService() {
  override fun onStartListening() {
    qsTile?.apply {
      label = getString(R.string.tile_name)
      state = Button.STATE_INACTIVE // it does something, it isn't on or off
      updateTile()
    }
  }

  override fun onClick() = if (isLocked) unlockAndRun(::pick) else pick()

  private fun pick() {
    val go = if (Lock.isOn(this)) Favorites.open(this) else Intent(this, PickActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    startActivityAndCollapse(PendingIntent.getActivity(this, 5, go, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
  }
}

/** The list the tile opens. */
class PickActivity : Activity() {
  private val later = Handler(Looper.getMainLooper())

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    setContentView(R.layout.bubble_list)
    val list = findViewById<ViewGroup>(android.R.id.content).getChildAt(0)
    list.findViewById<View>(R.id.head).setOnClickListener {
      startActivity(Favorites.open(this))
      finish()
    }
    Favorites.fill(list) { p, row ->
      if (Favorites.copy(this, p, row)) {
        later.removeCallbacksAndMessages(null)
        later.postDelayed(::finish, 700)
      } else {
        startActivity(Favorites.open(this, "copy", p.optString("id")))
        finish()
      }
    }
    val screen = resources.displayMetrics
    val wide = minOf((360 * screen.density).toInt(), screen.widthPixels * 9 / 10)
    list.measure(View.MeasureSpec.makeMeasureSpec(wide, View.MeasureSpec.EXACTLY), View.MeasureSpec.UNSPECIFIED)
    window.setLayout(wide, minOf(list.measuredHeight, screen.heightPixels * 6 / 10))
  }

  override fun onDestroy() {
    later.removeCallbacksAndMessages(null)
    super.onDestroy()
  }
}
