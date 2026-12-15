package com.vyratrack.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import androidx.core.app.NotificationCompat

object VyraNotificationHelper {
    const val CHANNEL_TASKS = "vyra_task_reminders"
    const val CHANNEL_ALARMS = "vyra_alarm_channel"
    const val CHANNEL_TIMER = "vyra_timer_channel"
    const val CHANNEL_TIMER_DONE = "vyra_timer_done_channel"
    const val CHANNEL_DAILY = "vyra_daily_motivation"
    const val CHANNEL_UPDATES = "vyra_important_updates"

    fun ensureAllChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val notifSound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
        val soundAttrs = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()

        val channels = listOf(
            NotificationChannel(CHANNEL_TASKS, "Task Reminders", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Scheduled reminders for daily tasks and deadlines"
                enableVibration(true)
                vibrationPattern = longArrayOf(0, 250, 150, 250)
                setSound(notifSound, soundAttrs)
                lockscreenVisibility = NotificationCompat.VISIBILITY_PUBLIC
            },
            NotificationChannel(CHANNEL_ALARMS, "Alarm Notifications", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Full-screen clock alarms"
                enableVibration(false)
                setSound(null, null)
                lockscreenVisibility = NotificationCompat.VISIBILITY_PUBLIC
            },
            NotificationChannel(CHANNEL_TIMER, "Timer Notifications", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Ongoing countdown timer progress"
                setSound(null, null)
                lockscreenVisibility = NotificationCompat.VISIBILITY_PUBLIC
            },
            NotificationChannel(CHANNEL_TIMER_DONE, "Timer Completion Alerts", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Sound and vibration when a countdown timer finishes"
                enableVibration(true)
                vibrationPattern = longArrayOf(0, 400, 200, 400)
                setSound(notifSound, soundAttrs)
                lockscreenVisibility = NotificationCompat.VISIBILITY_PUBLIC
            },
            NotificationChannel(CHANNEL_DAILY, "Daily Motivation", NotificationManager.IMPORTANCE_DEFAULT).apply {
                description = "4 daily IST motivation check-ins (7 AM, 11 AM, 4 PM, 10 PM)"
                enableVibration(true)
                setSound(notifSound, soundAttrs)
                lockscreenVisibility = NotificationCompat.VISIBILITY_PUBLIC
            },
            NotificationChannel(CHANNEL_UPDATES, "Important Updates", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Important account and schedule updates"
                enableVibration(true)
                setSound(notifSound, soundAttrs)
                lockscreenVisibility = NotificationCompat.VISIBILITY_PUBLIC
            }
        )
        channels.forEach { nm.createNotificationChannel(it) }
    }

    fun buildOpenAppIntent(context: Context, route: String, requestCode: Int): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("route", route)
        }
        return PendingIntent.getActivity(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    fun showTaskReminderNotification(context: Context, taskId: String, title: String, body: String) {
        ensureAllChannels(context)
        val openPi = buildOpenAppIntent(context, "#/tasks", taskId.hashCode())
        val snoozeIntent = Intent(context, AlarmReceiver::class.java).apply {
            action = AlarmReceiver.ACTION_SNOOZE_TASK
            putExtra("task_id", taskId)
            putExtra("task_title", title)
            putExtra("task_body", body)
        }
        val snoozePi = PendingIntent.getBroadcast(
            context,
            ("snooze_$taskId").hashCode(),
            snoozeIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notif = NotificationCompat.Builder(context, CHANNEL_TASKS)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setContentIntent(openPi)
            .addAction(0, "Open Task", openPi)
            .addAction(0, "Snooze 15m", snoozePi)
            .build()

        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(2000 + (taskId.hashCode() and 0x7FFF), notif)
    }

    fun showDailyMotivationNotification(context: Context, slotId: String, title: String, body: String) {
        ensureAllChannels(context)
        val openPi = buildOpenAppIntent(context, "#/dashboard", slotId.hashCode())
        val notif = NotificationCompat.Builder(context, CHANNEL_DAILY)
            .setSmallIcon(android.R.drawable.ic_menu_today)
            .setContentTitle("VYRA TRACK — $title")
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setContentIntent(openPi)
            .build()

        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(3000 + (slotId.hashCode() and 0x7FFF), notif)
    }
}
