package com.promptvault.app

import android.os.Bundle
import android.view.KeyEvent
import androidx.activity.enableEdgeToEdge

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }

  override fun onStart() {
    super.onStart()
    Lock.started(this)
    Bubble.front = true
  }

  override fun onResume() {
    super.onResume()
    Lock.resumed(this)
  }

  override fun onStop() {
    Lock.stopped()
    Bubble.front = false
    super.onStop()
  }

  override fun onDestroy() {
    Lock.destroyed()
    super.onDestroy()
  }

  override fun dispatchKeyEvent(event: KeyEvent) = Lock.takes(event) || super.dispatchKeyEvent(event)
}
