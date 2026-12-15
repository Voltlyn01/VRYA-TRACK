package com.vyratrack.app

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone

object AlarmStorage {
    private const val PREFS = "vyra_native_alarms"
    private const val KEY_ALARMS = "alarms_json"
    private const val KEY_TASK_REMINDERS = "task_reminders_json"
    private const val KEY_DAILY_CONFIG = "daily_motivation_json"
    private const val KEY_SETTINGS = "native_settings_json"
    private const val KEY_TIMER = "timer_json"

    data class DailySlot(val id: String, val hour: Int, val minute: Int, val title: String, val body: String)

    val DEFAULT_DAILY_SLOTS = listOf(
        DailySlot("ist_0700", 7, 0, "START YOUR DAY", "START YOUR DAY – SET TASKS."),
        DailySlot("ist_1100", 11, 0, "KEEP GOING", "KEEP ON COMPLETING YOUR TASKS."),
        DailySlot("ist_1600", 16, 0, "PROGRESS CHECK", "HOPE YOU ARE COMPLETING TASKS TIME TO TIME."),
        DailySlot("ist_2200", 22, 0, "FINISH STRONG", "GOOD WORK! COMPLETE ANYTHING THAT IS LEFT.")
    )

    // --- Settings ---
    fun saveSettings(context: Context, json: String) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString(KEY_SETTINGS, json).apply()
    }

    fun loadSettings(context: Context): JSONObject {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_SETTINGS, "{}") ?: "{}"
        return try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
    }

    // --- Clock Alarms ---
    fun saveAndScheduleAlarm(context: Context, alarmJson: String) {
        val obj = JSONObject(alarmJson)
        val id = obj.getString("id")
        val enabled = obj.optBoolean("enabled", true) && loadSettings(context).optBoolean("alarmsEnabled", true)

        val map = loadMap(context, KEY_ALARMS).toMutableMap()
        if (!enabled) {
            map.remove(id)
            persistMap(context, KEY_ALARMS, map)
            cancelPending(context, AlarmReceiver.ACTION_FIRE_ALARM, id.hashCode())
            return
        }

        map[id] = obj
        persistMap(context, KEY_ALARMS, map)
        scheduleExactAlarmObj(context, obj)
    }

    fun removeAlarm(context: Context, id: String) {
        val map = loadMap(context, KEY_ALARMS).toMutableMap()
        map.remove(id)
        persistMap(context, KEY_ALARMS, map)
        cancelPending(context, AlarmReceiver.ACTION_FIRE_ALARM, id.hashCode())
    }

    fun scheduleSnooze(context: Context, id: String, title: String, minutes: Int = 5) {
        val triggerAt = System.currentTimeMillis() + minutes * 60_000L
        val obj = JSONObject().apply {
            put("id", id)
            put("title", title)
            put("triggerAtMs", triggerAt)
            put("enabled", true)
        }
        val map = loadMap(context, KEY_ALARMS).toMutableMap()
        map[id] = obj
        persistMap(context, KEY_ALARMS, map)
        scheduleAlarmTriggerMs(context, id, title, "", "alarm", triggerAt)
    }

    private fun scheduleExactAlarmObj(context: Context, obj: JSONObject) {
        val id = obj.getString("id")
        val title = obj.optString("title", "VYRA TRACK Alarm")
        val timeStr = obj.optString("time", "")
        val tone = obj.optString("tone", "alarm")
        val triggerAt = resolveTriggerMs(obj, 0L) ?: return
        if (triggerAt <= System.currentTimeMillis() - 60_000L) return
        scheduleAlarmTriggerMs(context, id, title, timeStr, tone, maxOf(triggerAt, System.currentTimeMillis() + 1000L))
    }

    private fun scheduleAlarmTriggerMs(
        context: Context,
        id: String,
        title: String,
        timeStr: String,
        tone: String,
        triggerAtMs: Long
    ) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(context, AlarmReceiver::class.java).apply {
            action = AlarmReceiver.ACTION_FIRE_ALARM
            putExtra("alarm_id", id)
            putExtra("alarm_title", title)
            putExtra("alarm_time", timeStr)
            putExtra("alarm_tone", tone)
        }
        val pi = PendingIntent.getBroadcast(
            context, id.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi)
            return
        }
        am.setAlarmClock(AlarmManager.AlarmClockInfo(triggerAtMs, pi), pi)
    }

    // --- Task Reminders ---
    fun saveAndScheduleTaskReminder(context: Context, taskJson: String) {
        val obj = JSONObject(taskJson)
        val id = obj.getString("id")
        val settings = loadSettings(context)
        val enabled = obj.optBoolean("enabled", true) && settings.optBoolean("taskRemindersEnabled", true)

        val map = loadMap(context, KEY_TASK_REMINDERS).toMutableMap()
        if (!enabled) {
            map.remove(id)
            persistMap(context, KEY_TASK_REMINDERS, map)
            cancelPending(context, AlarmReceiver.ACTION_FIRE_TASK_REMINDER, ("task_$id").hashCode())
            return
        }

        map[id] = obj
        persistMap(context, KEY_TASK_REMINDERS, map)
        scheduleTaskObj(context, obj)
    }

    fun removeTaskReminder(context: Context, taskId: String) {
        val map = loadMap(context, KEY_TASK_REMINDERS).toMutableMap()
        map.remove(taskId)
        persistMap(context, KEY_TASK_REMINDERS, map)
        cancelPending(context, AlarmReceiver.ACTION_FIRE_TASK_REMINDER, ("task_$taskId").hashCode())
    }

    fun scheduleTaskSnooze(context: Context, taskId: String, title: String, body: String, minutes: Int = 15) {
        val triggerAt = System.currentTimeMillis() + minutes * 60_000L
        scheduleTaskTriggerMs(context, taskId, title, body, triggerAt)
    }

    private fun scheduleTaskObj(context: Context, obj: JSONObject) {
        val id = obj.getString("id")
        val title = obj.optString("title", "Task Reminder")
        val body = obj.optString("body", "Scheduled task due soon")
        val leadMs = obj.optLong("leadMinutes", 0L) * 60_000L
        val triggerAt = resolveTriggerMs(obj, leadMs) ?: return
        if (triggerAt <= System.currentTimeMillis() - 60_000L) return
        scheduleTaskTriggerMs(context, id, title, body, maxOf(triggerAt, System.currentTimeMillis() + 1000L))
    }

    private fun scheduleTaskTriggerMs(context: Context, id: String, title: String, body: String, triggerAtMs: Long) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(context, AlarmReceiver::class.java).apply {
            action = AlarmReceiver.ACTION_FIRE_TASK_REMINDER
            putExtra("task_id", id)
            putExtra("task_title", title)
            putExtra("task_body", body)
        }
        val pi = PendingIntent.getBroadcast(
            context, ("task_$id").hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi)
            } else {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi)
            }
        } else {
            am.setExact(AlarmManager.RTC_WAKEUP, triggerAtMs, pi)
        }
    }

    // --- Daily Motivation (4 slots in IST or configured timezone) ---
    fun saveAndScheduleDailyMotivation(context: Context, configJson: String) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString(KEY_DAILY_CONFIG, configJson).apply()
        restoreDailyMotivation(context)
    }

    fun restoreDailyMotivation(context: Context) {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_DAILY_CONFIG, "{}") ?: "{}"
        val cfg = try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
        val enabled = cfg.optBoolean("enabled", true)
        val tzId = cfg.optString("timezone", "Asia/Kolkata").ifEmpty { "Asia/Kolkata" }

        for (slot in DEFAULT_DAILY_SLOTS) {
            if (!enabled) {
                cancelPending(context, AlarmReceiver.ACTION_FIRE_DAILY_MOTIVATION, ("daily_${slot.id}").hashCode())
            } else {
                scheduleNextDailySlot(context, slot, tzId)
            }
        }
    }

    fun scheduleNextDailySlot(context: Context, slot: DailySlot, tzId: String = "Asia/Kolkata") {
        val tz = TimeZone.getTimeZone(tzId)
        val cal = Calendar.getInstance(tz).apply {
            set(Calendar.HOUR_OF_DAY, slot.hour)
            set(Calendar.MINUTE, slot.minute)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
            if (timeInMillis <= System.currentTimeMillis() + 5000L) {
                add(Calendar.DAY_OF_YEAR, 1)
            }
        }

        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(context, AlarmReceiver::class.java).apply {
            action = AlarmReceiver.ACTION_FIRE_DAILY_MOTIVATION
            putExtra("slot_id", slot.id)
            putExtra("slot_hour", slot.hour)
            putExtra("slot_minute", slot.minute)
            putExtra("slot_title", slot.title)
            putExtra("slot_body", slot.body)
            putExtra("timezone", tzId)
        }
        val pi = PendingIntent.getBroadcast(
            context, ("daily_${slot.id}").hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cal.timeInMillis, pi)
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cal.timeInMillis, pi)
        } else {
            am.setExact(AlarmManager.RTC_WAKEUP, cal.timeInMillis, pi)
        }
    }

    // --- Boot & Timezone Restoration ---
    fun restoreAllAlarms(context: Context) {
        val alarms = loadMap(context, KEY_ALARMS)
        for ((_, obj) in alarms) scheduleExactAlarmObj(context, obj)

        val tasks = loadMap(context, KEY_TASK_REMINDERS)
        for ((_, obj) in tasks) scheduleTaskObj(context, obj)

        restoreDailyMotivation(context)
    }

    private fun cancelPending(context: Context, actionStr: String, reqCode: Int) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(context, AlarmReceiver::class.java).apply { action = actionStr }
        val pi = PendingIntent.getBroadcast(
            context, reqCode, intent, PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
        )
        if (pi != null) am.cancel(pi)
    }

    private fun resolveTriggerMs(obj: JSONObject, leadMs: Long): Long? {
        if (obj.has("triggerAtMs") && obj.optLong("triggerAtMs", 0L) > 0L) {
            return obj.getLong("triggerAtMs") - leadMs
        }
        val snoozed = obj.optString("snoozedUntil", "")
        if (snoozed.isNotEmpty()) {
            try {
                val iso = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US)
                if (snoozed.endsWith("Z")) {
                    iso.timeZone = TimeZone.getTimeZone("UTC")
                }
                return iso.parse(snoozed.substring(0, 19))?.time
            } catch (_: Exception) { }
        }
        val date = obj.optString("date", "")
        val time = obj.optString("time", "09:00")
        if (date.isEmpty()) return null
        return try {
            val fmt = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.getDefault())
            val parsed = fmt.parse("$date $time")?.time ?: return null
            parsed - leadMs
        } catch (_: Exception) {
            null
        }
    }

    private fun loadMap(context: Context, key: String): Map<String, JSONObject> {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(key, "[]") ?: "[]"
        val arr = JSONArray(raw)
        val map = LinkedHashMap<String, JSONObject>()
        for (i in 0 until arr.length()) {
            val o = arr.getJSONObject(i)
            map[o.getString("id")] = o
        }
        return map
    }

    private fun persistMap(context: Context, key: String, map: Map<String, JSONObject>) {
        val arr = JSONArray()
        for (v in map.values) arr.put(v)
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString(key, arr.toString()).apply()
    }

    fun saveTimerState(context: Context, json: String) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString(KEY_TIMER, json).apply()
    }

    fun loadTimerState(context: Context): String? {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_TIMER, null)
    }
}
