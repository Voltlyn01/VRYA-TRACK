package com.vyratrack.app

import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

class AlarmReceiver : BroadcastReceiver() {
    companion object {
        const val ACTION_FIRE_ALARM = "com.vyratrack.app.FIRE_ALARM"
        const val ACTION_FIRE_TASK_REMINDER = "com.vyratrack.app.FIRE_TASK_REMINDER"
        const val ACTION_SNOOZE_TASK = "com.vyratrack.app.SNOOZE_TASK"
        const val ACTION_FIRE_DAILY_MOTIVATION = "com.vyratrack.app.FIRE_DAILY_MOTIVATION"
    }

    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            Intent.ACTION_BOOT_COMPLETED,
            Intent.ACTION_TIME_CHANGED,
            Intent.ACTION_TIMEZONE_CHANGED -> {
                AlarmStorage.restoreAllAlarms(context)
                val timerRaw = AlarmStorage.loadTimerState(context)
                val timerRunning = timerRaw != null && try {
                    org.json.JSONObject(timerRaw).optBoolean("running", false)
                } catch (_: Exception) { false }
                if (timerRunning) {
                    val restoreTimer = Intent(context, TimerForegroundService::class.java).apply {
                        action = TimerForegroundService.ACTION_RESTORE
                    }
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        context.startForegroundService(restoreTimer)
                    } else {
                        context.startService(restoreTimer)
                    }
                }
            }
            ACTION_FIRE_ALARM -> {
                val settings = AlarmStorage.loadSettings(context)
                if (!settings.optBoolean("alarmsEnabled", true)) return
                val id = intent.getStringExtra("alarm_id") ?: "alarm"
                val title = intent.getStringExtra("alarm_title") ?: "VYRA TRACK Alarm"
                val time = intent.getStringExtra("alarm_time") ?: ""
                val tone = intent.getStringExtra("alarm_tone") ?: "alarm"
                val svc = Intent(context, AlarmRingingService::class.java).apply {
                    putExtra("alarm_id", id)
                    putExtra("alarm_title", title)
                    putExtra("alarm_time", time)
                    putExtra("alarm_tone", tone)
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(svc)
                } else {
                    context.startService(svc)
                }
            }
            ACTION_FIRE_TASK_REMINDER -> {
                val id = intent.getStringExtra("task_id") ?: return
                val title = intent.getStringExtra("task_title") ?: "Task Reminder"
                val body = intent.getStringExtra("task_body") ?: "Scheduled task reminder"
                VyraNotificationHelper.showTaskReminderNotification(context, id, title, body)
            }
            ACTION_SNOOZE_TASK -> {
                val id = intent.getStringExtra("task_id") ?: return
                val title = intent.getStringExtra("task_title") ?: "Task Reminder"
                val body = intent.getStringExtra("task_body") ?: "Snoozed reminder"
                AlarmStorage.scheduleTaskSnooze(context, id, title, body, 15)
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                nm.cancel(2000 + (id.hashCode() and 0x7FFF))
            }
            ACTION_FIRE_DAILY_MOTIVATION -> {
                val slotId = intent.getStringExtra("slot_id") ?: "ist_0700"
                val hour = intent.getIntExtra("slot_hour", 7)
                val minute = intent.getIntExtra("slot_minute", 0)
                val title = intent.getStringExtra("slot_title") ?: "VYRA TRACK"
                val body = intent.getStringExtra("slot_body") ?: "Stay focused!"
                val tzId = intent.getStringExtra("timezone") ?: "Asia/Kolkata"

                VyraNotificationHelper.showDailyMotivationNotification(context, slotId, title, body)
                AlarmStorage.scheduleNextDailySlot(
                    context,
                    AlarmStorage.DailySlot(slotId, hour, minute, title, body),
                    tzId
                )
            }
        }
    }
}
