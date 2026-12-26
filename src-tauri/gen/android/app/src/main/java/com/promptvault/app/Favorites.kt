package com.promptvault.app

import android.app.Activity
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.RemoteViews
import android.widget.TextView
import java.io.File
import org.json.JSONArray
import org.json.JSONObject

/** Favorite prompts on the home screen. The page writes them down in a file; while the lock is on there is none. */
class Favorites : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = draw(context)

  companion object {
    private fun file(context: Context) = File(context.filesDir, "widget.json")

    /** [{ id, title, words, text }], where `text` is missing for a prompt that has blanks to fill in. */
    fun list(context: Context): List<JSONObject> =
      try {
        val all = JSONArray(file(context).readText())
        List(all.length()) { all.getJSONObject(it) }
      } catch (e: Exception) {
        emptyList()
      }

    fun save(context: Context, list: String?) {
      if (list == null || Lock.isOn(context)) file(context).delete() else file(context).writeText(list)
      draw(context)
    }

    /** `copied` shows for a moment that it worked. */
    fun draw(context: Context, copied: String? = null) {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, Favorites::class.java))
      if (ids.isEmpty()) return
      val locked = Lock.isOn(context)
      val list = if (locked) emptyList() else list(context)
      val rows = RemoteViews.RemoteCollectionItems.Builder().setHasStableIds(true)
      list.forEachIndexed { i, p ->
        val id = p.getString("id")
        val row = RemoteViews(context.packageName, R.layout.widget_row)
        row.setTextViewText(R.id.title, p.optString("title"))
        row.setTextViewText(R.id.words, if (id == copied) context.getString(R.string.copied) else p.optString("words"))
        row.setImageViewResource(R.id.sign, if (id == copied) R.drawable.widget_done else if (p.has("text")) R.drawable.widget_copy else R.drawable.widget_open)
        row.setOnClickFillInIntent(R.id.row, Intent().putExtra("id", id))
        rows.addItem(i.toLong(), row)
      }
      val views = RemoteViews(context.packageName, R.layout.widget)
      views.setRemoteAdapter(R.id.list, rows.setViewTypeCount(1).build())
      views.setViewVisibility(R.id.list, if (list.isEmpty()) View.GONE else View.VISIBLE)
      views.setViewVisibility(R.id.none, if (list.isEmpty()) View.VISIBLE else View.GONE)
      // The home screen reads the layout in the phone's language, which can be another one.
      views.setTextViewText(R.id.head, context.getString(R.string.widget_name))
      views.setContentDescription(R.id.add, context.getString(R.string.new_prompt))
      views.setTextViewText(R.id.none, context.getString(if (locked) R.string.locked_hint else R.string.empty_hint))
      val changes = PendingIntent.FLAG_UPDATE_CURRENT
      val copy = Intent(context, CopyActivity::class.java)
      views.setPendingIntentTemplate(R.id.list, PendingIntent.getActivity(context, 0, copy, changes or PendingIntent.FLAG_MUTABLE))
      val open = PendingIntent.getActivity(context, 1, open(context), changes or PendingIntent.FLAG_IMMUTABLE)
      views.setOnClickPendingIntent(R.id.none, open)
      views.setOnClickPendingIntent(R.id.head, open)
      views.setOnClickPendingIntent(R.id.add, PendingIntent.getActivity(context, 2, open(context, "new"), changes or PendingIntent.FLAG_IMMUTABLE))
      manager.updateAppWidget(ids, views)
    }

    /** Puts the prompts in the list of the bubble and the tile. */
    fun fill(view: View, tap: (JSONObject, View) -> Unit) {
      val rows = view.findViewById<ViewGroup>(R.id.rows)
      val all = list(view.context)
      all.forEach { p ->
        val row = LayoutInflater.from(view.context).inflate(R.layout.widget_row, rows, false)
        row.findViewById<TextView>(R.id.title).text = p.optString("title")
        row.findViewById<TextView>(R.id.words).text = p.optString("words")
        row.findViewById<ImageView>(R.id.sign).setImageResource(if (p.has("text")) R.drawable.widget_copy else R.drawable.widget_open)
        row.setOnClickListener { tap(p, row) }
        rows.addView(row)
      }
      view.findViewById<View>(R.id.none).visibility = if (all.isEmpty()) View.VISIBLE else View.GONE
    }

    /** Copies one from that list, and shows it there. False when its blanks have to be filled in first. */
    fun copy(context: Context, p: JSONObject, row: View): Boolean {
      if (!p.has("text")) return false
      context.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Ambren", p.getString("text")))
      used(context, p.optString("id"))
      row.findViewById<TextView>(R.id.words).text = context.getString(R.string.copied)
      row.findViewById<ImageView>(R.id.sign).setImageResource(R.drawable.widget_done)
      return true
    }

    /** Opens Ambren itself; `what` is what the page should do there. */
    fun open(context: Context, what: String? = null, id: String? = null): Intent =
      Intent(context, MainActivity::class.java).setAction("com.promptvault.app.DO").putExtra("do", what).putExtra("id", id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

    /** What was copied here, for the page to count: "id time", one on each line. */
    fun used(context: Context, id: String? = null): List<String> {
      val kept = context.getSharedPreferences("widget", Context.MODE_PRIVATE)
      val all = kept.getString("used", "").orEmpty().lines().filter { it.isNotBlank() }
      if (id != null) kept.edit().putString("used", (all + "$id ${System.currentTimeMillis()}").takeLast(300).joinToString("\n")).apply()
      else if (all.isNotEmpty()) kept.edit().remove("used").apply()
      return all
    }
  }
}

/** One tap on the widget: copies, and is gone again before it's seen. */
class CopyActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val id = intent.getStringExtra("id")
    val p = if (Lock.isOn(this)) null else Favorites.list(this).find { it.optString("id") == id }
    if (p != null && p.has("text")) {
      getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Ambren", p.getString("text")))
      Favorites.used(this, id)
      val context = applicationContext
      Favorites.draw(context, id)
      Handler(Looper.getMainLooper()).postDelayed({ Favorites.draw(context) }, 1600)
    } else {
      startActivity(Favorites.open(this, if (id == null) null else "copy", id))
    }
    finish()
  }
}
