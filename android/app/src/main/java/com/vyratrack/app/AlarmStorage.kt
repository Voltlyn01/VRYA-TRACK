package com.vyratrack.app

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Locale

object AlarmStorage {
    private const val PREFS = "vyra_native_alarms"
    private const val KEY_ALARMS = "alarms_json"
    private const val KEY_TIMER = "timer_json"

    fun saveAndScheduleAlarm(context: Context, alarmJson: String) {
        val obj = JSONObject(alarmJson)
        val id = obj.getString("id")
        val enabled = obj.optBoolean("enabled", true)

        val map = loadAlarmsMap(context).toMutableMap()
        if (!enabled) {
            map.remove(id)
            persistMap(context, map)
            cancelPending(context, id)
            return
        }

        map[id] = obj
        persistMap(context, map)
        scheduleExact(context, obj)
    }

    fun removeAlarm(context: Context, id: String) {
        val map = loadAlarmsMap(context).toMutableMap()
        map.remove(id)
        persistMap(context, map)
        cancelPending(context, id)
    }

    fun restoreAllAlarms(context: Context) {
        val map = loadAlarmsMap(context)
        for ((_, obj) in map) {
            scheduleExact(context, obj)
        }
    }

    fun scheduleSnooze(context: Context, id: String, title: String, minutes: Int = 5) {
        val triggerAt = System.currentTimeMillis() + minutes * 60_000L
        val obj = JSONObject().apply {
            put("id", id)
            put("title", title)
            put("triggerAtMs", triggerAt)
            put("enabled", true)
        }
        val map = loadAlarmsMap(context).toMutableMap()
        map[id] = obj
        persistMap(context, map)
        scheduleTriggerMs(context, id, title, triggerAt)
    }

    private fun scheduleExact(context: Context, obj: JSONObject) {
        val id = obj.getString("id")
        val title = obj.optString("title", "VYRA TRACK Alarm")
        val triggerAt = resolveTriggerMs(obj) ?: return
        if (triggerAt <= System.currentTimeMillis() - 60_000L) return
        scheduleTriggerMs(context, id, title, maxOf(triggerAt, System.currentTimeMillis() + 1000L))
    }

    private fun scheduleTriggerMs(context: Context, id: String, title: String, triggerAtMs: Long) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(context, AlarmReceiver::class.java).apply {
            action = AlarmReceiver.ACTION_FIRE_ALARM
            putExtra("alarm_id", id)
            putExtra("alarm_title", title)
        }
        val pi = PendingIntent.getBroadcast(
            context,
            id.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi)
            return
        }
        val info = AlarmManager.AlarmClockInfo(triggerAtMs, pi)
        am.setAlarmClock(info, pi)
    }

    private fun cancelPending(context: Context, id: String) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(context, AlarmReceiver::class.java).apply {
            action = AlarmReceiver.ACTION_FIRE_ALARM
        }
        val pi = PendingIntent.getBroadcast(
            context,
            id.hashCode(),
            intent,
            PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
        )
        if (pi != null) am.cancel(pi)
    }

    private fun resolveTriggerMs(obj: JSONObject): Long? {
        if (obj.has("triggerAtMs")) return obj.getLong("triggerAtMs")
        val snoozed = obj.optString("snoozedUntil", "")
        if (snoozed.isNotEmpty()) {
            try {
                val iso = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US)
                return iso.parse(snoozed.substring(0, 19))?.time
            } catch (_: Exception) { }
        }
        val date = obj.optString("date", "")
        val time = obj.optString("time", "09:00")
        if (date.isEmpty()) return null
        return try {
            val fmt = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.getDefault())
            fmt.parse("$date $time")?.time
        } catch (_: Exception) {
            null
        }
    }

    private fun loadAlarmsMap(context: Context): Map<String, JSONObject> {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_ALARMS, "[]") ?: "[]"
        val arr = JSONArray(raw)
        val map = LinkedHashMap<String, JSONObject>()
        for (i in 0 until arr.length()) {
            val o = arr.getJSONObject(i)
            map[o.getString("id")] = o
        }
        return map
    }

    private fun persistMap(context: Context, map: Map<String, JSONObject>) {
        val arr = JSONArray()
        for (v in map.values) arr.put(v)
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_ALARMS, arr.toString())
            .apply()
    }

    fun saveTimerState(context: Context, json: String) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_TIMER, json)
            .apply()
    }

    fun loadTimerState(context: Context): String? {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_TIMER, null)
    }
}
