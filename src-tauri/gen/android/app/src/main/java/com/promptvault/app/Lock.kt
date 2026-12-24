package com.promptvault.app

import android.content.Context
import android.os.SystemClock
import android.view.KeyEvent
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat

/**
 * Asks for your fingerprint, or the phone's own PIN, before Ambren is seen. It's a cover over the page,
 * there before the page itself is, and it decides on its own when it's needed.
 */
object Lock {
  private const val HOW = BIOMETRIC_WEAK or DEVICE_CREDENTIAL
  private const val OUR_OWN = 10 * 60_000L

  private var open = false
  private var left: Long? = null // when Ambren went out of sight while it was open
  private var trip: Long? = null // when Ambren itself opened the camera or a list of files
  private var asking = false
  private var cover: View? = null

  private fun kept(context: Context) = context.getSharedPreferences("lock", Context.MODE_PRIVATE)
  fun isOn(context: Context) = kept(context).getBoolean("on", false)
  fun after(context: Context) = kept(context).getInt("after", 1)
  val covered get() = cover != null

  /** Without a PIN or fingerprint on the phone there's nothing to ask for. */
  fun able(context: Context) = BiometricManager.from(context).canAuthenticate(HOW) == BiometricManager.BIOMETRIC_SUCCESS

  /** The next time Ambren goes out of sight, it's to come right back. */
  fun trip() {
    trip = SystemClock.elapsedRealtime()
  }

  fun change(activity: AppCompatActivity, on: Boolean, after: Int) {
    kept(activity).edit().putBoolean("on", on).putInt("after", after).commit()
    open = true
    left = null
    // The list of recent apps shows a picture of the page, but not while the lock is on.
    activity.setRecentsScreenshotEnabled(!on)
  }

  fun started(activity: AppCompatActivity) {
    val on = isOn(activity)
    activity.setRecentsScreenshotEnabled(!on)
    if (!on) return
    val now = SystemClock.elapsedRealtime()
    val back = trip?.let { now - it < OUR_OWN } ?: false
    trip = null
    left?.let { if (!back && now - it >= after(activity) * 60_000L) open = false }
    left = null
    if (!open) show(activity)
  }

  fun resumed(activity: AppCompatActivity) {
    if (covered) ask(activity)
  }

  fun stopped() {
    if (open) left = SystemClock.elapsedRealtime()
  }

  fun destroyed() {
    cover = null
    asking = false
  }

  /** Keys go to the page underneath, unless they're stopped here. */
  fun takes(event: KeyEvent): Boolean {
    val cover = cover ?: return false
    if (event.keyCode == KeyEvent.KEYCODE_BACK || event.isSystem) return false
    cover.dispatchKeyEvent(event)
    return true
  }

  private fun show(activity: AppCompatActivity) {
    if (covered) return
    val all = activity.window.decorView as ViewGroup
    val view = LayoutInflater.from(activity).inflate(R.layout.lock, all, false)
    view.findViewById<TextView>(R.id.unlock).setOnClickListener { ask(activity) }
    all.addView(view)
    activity.findViewById<View>(android.R.id.content).importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
    view.requestFocus()
    cover = view
  }

  private fun uncover(activity: AppCompatActivity) {
    open = true
    left = null
    val view = cover ?: return
    cover = null
    activity.findViewById<View>(android.R.id.content).importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
    view.animate().alpha(0f).setDuration(160).withEndAction { (view.parent as? ViewGroup)?.removeView(view) }
  }

  private fun ask(activity: AppCompatActivity) {
    if (asking) return
    // Someone who could take the phone's own lock off knows its PIN.
    if (BiometricManager.from(activity).canAuthenticate(HOW) == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED) {
      uncover(activity)
      return
    }
    prompt(activity, activity.getString(R.string.unlock_title)) { if (it) uncover(activity) }
  }

  fun prompt(activity: AppCompatActivity, title: String, then: (Boolean) -> Unit) {
    if (asking) return then(false)
    asking = true
    val answer = object : BiometricPrompt.AuthenticationCallback() {
      override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
        asking = false
        then(true)
      }

      override fun onAuthenticationError(code: Int, message: CharSequence) {
        asking = false
        then(false)
      }
    }
    val info = BiometricPrompt.PromptInfo.Builder().setTitle(title).setAllowedAuthenticators(HOW).setConfirmationRequired(false).build()
    BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), answer).authenticate(info)
  }
}
