package com.ennoia.workspace

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.database.sqlite.SQLiteDatabase
import android.os.SystemClock
import android.widget.RemoteViews
import org.json.JSONObject
import java.io.File

private data class RoadmapSummary(
  val title: String,
  val done: Int,
  val total: Int,
  val nextTitle: String
)

private object EnnoiaDbReader {
  private val MONTHS_ID = arrayOf(
    "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
    "Jul", "Agu", "Sep", "Okt", "Nov", "Des"
  )

  private fun openDb(context: Context): SQLiteDatabase? {
    val candidates = listOf(
      File(context.filesDir, "ennoia.db"),
      File(context.dataDir, "files/ennoia.db")
    )
    val f = candidates.firstOrNull { it.exists() && it.length() > 0 } ?: return null
    return try {
      SQLiteDatabase.openDatabase(f.absolutePath, null, SQLiteDatabase.OPEN_READONLY)
    } catch (_: Throwable) {
      null
    }
  }

  fun openAppIntent(context: Context, reqCode: Int): PendingIntent {
    val intent = Intent(context, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    return PendingIntent.getActivity(
      context,
      reqCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  fun countPages(context: Context): Int {
    val db = openDb(context) ?: return 0
    return try {
      db.rawQuery("SELECT COUNT(*) FROM pages WHERE trashed = 0", null).use { c ->
        if (c.moveToFirst()) c.getInt(0) else 0
      }
    } catch (_: Throwable) {
      0
    } finally {
      db.close()
    }
  }

  fun readTodos(context: Context): List<Pair<Boolean, String>> {
    val db = openDb(context) ?: return emptyList()
    val out = mutableListOf<Pair<Boolean, String>>()
    try {
      db.rawQuery(
        """
        SELECT b.checked, b.plain, b.content
        FROM blocks b
        JOIN pages p ON p.id = b.page_id
        WHERE p.trashed = 0 AND b.type = 'todo' AND trim(COALESCE(b.plain, b.content)) != ''
        ORDER BY b.checked ASC, p.updated_at DESC, b.position ASC
        LIMIT 3
        """.trimIndent(),
        null
      ).use { c ->
        while (c.moveToNext()) {
          val done = c.getInt(0) != 0
          val raw = (c.getString(1) ?: c.getString(2) ?: "").replace(Regex("<[^>]+>"), "").trim()
          if (raw.isNotEmpty()) out.add(done to raw)
        }
      }
      if (out.isEmpty()) {
        db.rawQuery(
          "SELECT title FROM pages WHERE trashed = 0 AND trim(title) != '' ORDER BY updated_at DESC LIMIT 3",
          null
        ).use { c ->
          while (c.moveToNext()) {
            val t = (c.getString(0) ?: "").trim()
            if (t.isNotEmpty()) out.add(false to t)
          }
        }
      }
    } catch (_: Throwable) {
      // ignore read errors
    } finally {
      db.close()
    }
    return out
  }

  fun readRoadmap(context: Context): RoadmapSummary {
    val fallback = RoadmapSummary("Roadmap Belajar", 0, 0, "Buka Ennoia")
    val db = openDb(context) ?: return fallback
    return try {
      var dbId: String? = null
      var dbTitle = "Roadmap Belajar"
      db.rawQuery(
        """
        SELECT p.id, p.title
        FROM pages p
        WHERE p.trashed = 0 AND p.kind = 'db'
        ORDER BY CASE WHEN lower(p.title) LIKE '%roadmap%' THEN 0 ELSE 1 END, p.updated_at DESC
        LIMIT 1
        """.trimIndent(),
        null
      ).use { c ->
        if (c.moveToFirst()) {
          dbId = c.getString(0)
          dbTitle = (c.getString(1) ?: "").ifBlank { "Roadmap Belajar" }
        }
      }
      val targetId = dbId ?: return fallback
      var total = 0
      var done = 0
      var nextInProgress: String? = null
      var nextPending: String? = null
      var firstTitle: String? = null
      db.rawQuery(
        "SELECT title, props FROM pages WHERE trashed = 0 AND parent_id = ? ORDER BY position ASC",
        arrayOf(targetId)
      ).use { c ->
        while (c.moveToNext()) {
          total++
          val title = (c.getString(0) ?: "").ifBlank { "Tanpa judul" }
          if (firstTitle == null) firstTitle = title
          val propsStr = c.getString(1) ?: "{}"
          val status = try {
            JSONObject(propsStr).optString("status", "").lowercase()
          } catch (_: Throwable) {
            ""
          }
          if (status == "selesai") {
            done++
          } else if (status == "jalan" && nextInProgress == null) {
            nextInProgress = title
          } else if (nextPending == null) {
            nextPending = title
          }
        }
      }
      RoadmapSummary(
        title = dbTitle,
        done = done,
        total = total,
        nextTitle = nextInProgress ?: nextPending ?: firstTitle ?: "Semua selesai!"
      )
    } catch (_: Throwable) {
      fallback
    } finally {
      db.close()
    }
  }

  fun readUpcoming(context: Context): List<Pair<String, String>> {
    val db = openDb(context) ?: return emptyList()
    val items = mutableListOf<Triple<String, String, String>>()
    try {
      db.rawQuery(
        "SELECT title, props FROM pages WHERE trashed = 0 AND props LIKE '%dueDate%'",
        null
      ).use { c ->
        while (c.moveToNext()) {
          val title = (c.getString(0) ?: "").ifBlank { "Tanpa judul" }
          val propsStr = c.getString(1) ?: "{}"
          try {
            val obj = JSONObject(propsStr)
            val status = obj.optString("status", "").lowercase()
            val due = obj.optString("dueDate", "").take(10)
            if (status != "selesai" && Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(due)) {
              items.add(Triple(due, formatShortDate(due), title))
            }
          } catch (_: Throwable) {
            // skip malformed JSON
          }
        }
      }
    } catch (_: Throwable) {
      // ignore
    } finally {
      db.close()
    }
    return items.sortedBy { it.first }.take(3).map { it.second to it.third }
  }

  private fun formatShortDate(iso: String): String {
    val parts = iso.split("-")
    if (parts.size != 3) return iso
    val m = parts[1].toIntOrNull()?.minus(1) ?: return iso
    val d = parts[2].toIntOrNull() ?: return iso
    val mon = MONTHS_ID.getOrElse(m) { parts[1] }
    return "$d $mon"
  }
}

object EnnoiaWidgetUpdater {
  fun updateAll(context: Context) {
    val mgr = AppWidgetManager.getInstance(context)
    val providers = listOf(
      EnnoiaTodoWidgetProvider::class.java,
      EnnoiaRoadmapWidgetProvider::class.java,
      EnnoiaAgendaWidgetProvider::class.java,
      EnnoiaFocusWidgetProvider::class.java,
      EnnoiaQuickWidgetProvider::class.java
    )
    for (cls in providers) {
      val ids = mgr.getAppWidgetIds(ComponentName(context, cls))
      if (ids.isNotEmpty()) {
        val intent = Intent(context, cls).apply {
          action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
          putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
        }
        context.sendBroadcast(intent)
      }
    }
  }
}

class EnnoiaTodoWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, mgr: AppWidgetManager, ids: IntArray) {
    val todos = EnnoiaDbReader.readTodos(context)
    val openPi = EnnoiaDbReader.openAppIntent(context, 101)
    for (id in ids) {
      val rv = RemoteViews(context.packageName, R.layout.widget_ennoia_todo)
      rv.setOnClickPendingIntent(R.id.w_todo_root, openPi)
      val slots = intArrayOf(R.id.w_todo_item1, R.id.w_todo_item2, R.id.w_todo_item3)
      if (todos.isEmpty()) {
        rv.setTextViewText(R.id.w_todo_meta, "Ennoia")
        rv.setTextViewText(slots[0], "○  Ketuk untuk buka catatan & tugas")
        rv.setTextViewText(slots[1], "○  Sinkron otomatis Laptop ↔ Android")
        rv.setTextViewText(slots[2], "○  Tambah checklist di halaman Ennoia")
      } else {
        rv.setTextViewText(R.id.w_todo_meta, "${todos.size} aktif")
        for (i in slots.indices) {
          val item = todos.getOrNull(i)
          val text = if (item != null) {
            (if (item.first) "✓  " else "○  ") + item.second
          } else {
            "＋  Tambah tugas di Ennoia"
          }
          rv.setTextViewText(slots[i], text)
        }
      }
      mgr.updateAppWidget(id, rv)
    }
  }
}

class EnnoiaRoadmapWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, mgr: AppWidgetManager, ids: IntArray) {
    val summary = EnnoiaDbReader.readRoadmap(context)
    val pct = if (summary.total > 0) (summary.done * 100) / summary.total else 0
    val openPi = EnnoiaDbReader.openAppIntent(context, 102)
    for (id in ids) {
      val rv = RemoteViews(context.packageName, R.layout.widget_ennoia_roadmap)
      rv.setOnClickPendingIntent(R.id.w_roadmap_root, openPi)
      rv.setTextViewText(R.id.w_roadmap_title, summary.title)
      rv.setTextViewText(R.id.w_roadmap_pct, "${summary.done}/${summary.total} · $pct%")
      rv.setProgressBar(R.id.w_roadmap_bar, 100, pct, false)
      rv.setTextViewText(R.id.w_roadmap_next, summary.nextTitle)
      mgr.updateAppWidget(id, rv)
    }
  }
}

class EnnoiaAgendaWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, mgr: AppWidgetManager, ids: IntArray) {
    val upcoming = EnnoiaDbReader.readUpcoming(context)
    val openPi = EnnoiaDbReader.openAppIntent(context, 103)
    for (id in ids) {
      val rv = RemoteViews(context.packageName, R.layout.widget_ennoia_agenda)
      rv.setOnClickPendingIntent(R.id.w_agenda_root, openPi)
      val slots = intArrayOf(R.id.w_agenda_1, R.id.w_agenda_2, R.id.w_agenda_3)
      rv.setTextViewText(
        R.id.w_agenda_count,
        if (upcoming.isEmpty()) "Kosong" else "${upcoming.size} terdekat"
      )
      for (i in slots.indices) {
        val item = upcoming.getOrNull(i)
        val txt = if (item != null) "${item.first}  ·  ${item.second}" else "Belum ada jadwal target"
        rv.setTextViewText(slots[i], txt)
      }
      mgr.updateAppWidget(id, rv)
    }
  }
}

class EnnoiaFocusWidgetProvider : AppWidgetProvider() {
  companion object {
    const val ACTION_TOGGLE = "com.ennoia.workspace.WIDGET_FOCUS_TOGGLE"
    const val ACTION_RESET = "com.ennoia.workspace.WIDGET_FOCUS_RESET"
    private const val PREFS = "ennoia_focus_widget"
    private const val DURATION_MS = 25L * 60L * 1000L
  }

  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    when (intent.action) {
      ACTION_TOGGLE -> {
        val running = prefs.getBoolean("running", false)
        val now = SystemClock.elapsedRealtime()
        if (running) {
          val endAt = prefs.getLong("endAt", now)
          val rem = (endAt - now).coerceAtLeast(0L)
          prefs.edit().putBoolean("running", false).putLong("remaining", rem).apply()
        } else {
          val rem = prefs.getLong("remaining", DURATION_MS).let { if (it <= 1000L) DURATION_MS else it }
          prefs.edit().putBoolean("running", true).putLong("endAt", now + rem).apply()
        }
        val mgr = AppWidgetManager.getInstance(context)
        val ids = mgr.getAppWidgetIds(ComponentName(context, EnnoiaFocusWidgetProvider::class.java))
        onUpdate(context, mgr, ids)
      }
      ACTION_RESET -> {
        prefs.edit().putBoolean("running", false).putLong("remaining", DURATION_MS).apply()
        val mgr = AppWidgetManager.getInstance(context)
        val ids = mgr.getAppWidgetIds(ComponentName(context, EnnoiaFocusWidgetProvider::class.java))
        onUpdate(context, mgr, ids)
      }
    }
  }

  override fun onUpdate(context: Context, mgr: AppWidgetManager, ids: IntArray) {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val running = prefs.getBoolean("running", false)
    val now = SystemClock.elapsedRealtime()
    val rem = if (running) {
      (prefs.getLong("endAt", now) - now).coerceAtLeast(0L)
    } else {
      prefs.getLong("remaining", DURATION_MS)
    }

    val toggleIntent = Intent(context, EnnoiaFocusWidgetProvider::class.java).apply { action = ACTION_TOGGLE }
    val togglePi = PendingIntent.getBroadcast(
      context, 201, toggleIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val resetIntent = Intent(context, EnnoiaFocusWidgetProvider::class.java).apply { action = ACTION_RESET }
    val resetPi = PendingIntent.getBroadcast(
      context, 202, resetIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    for (id in ids) {
      val rv = RemoteViews(context.packageName, R.layout.widget_ennoia_focus)
      rv.setChronometer(R.id.w_focus_chrono, now + rem, null, running && rem > 0L)
      rv.setTextViewText(R.id.w_focus_toggle, if (running) "Jeda" else "Mulai")
      rv.setTextViewText(R.id.w_focus_status, if (running) "Sedang fokus…" else "Siap fokus belajar")
      rv.setOnClickPendingIntent(R.id.w_focus_toggle, togglePi)
      rv.setOnClickPendingIntent(R.id.w_focus_reset, resetPi)
      mgr.updateAppWidget(id, rv)
    }
  }
}

class EnnoiaQuickWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, mgr: AppWidgetManager, ids: IntArray) {
    val count = EnnoiaDbReader.countPages(context)
    val openPi = EnnoiaDbReader.openAppIntent(context, 105)
    for (id in ids) {
      val rv = RemoteViews(context.packageName, R.layout.widget_ennoia_quick)
      rv.setOnClickPendingIntent(R.id.w_quick_root, openPi)
      rv.setOnClickPendingIntent(R.id.w_quick_open, openPi)
      rv.setTextViewText(
        R.id.w_quick_sub,
        if (count > 0) "$count halaman · Offline & Cloud Sync" else "Catatan, To-Do & Graph lokal"
      )
      mgr.updateAppWidget(id, rv)
    }
  }
}
