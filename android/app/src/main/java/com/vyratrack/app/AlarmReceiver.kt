package com.vyratrack.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

class AlarmReceiver : BroadcastReceiver() {
    companion object {
        const val ACTION_FIRE_ALARM = "com.vyratrack.app.FIRE_ALARM"
    }

    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            Intent.ACTION_BOOT_COMPLETED,
            Intent.ACTION_TIME_CHANGED,
            Intent.ACTION_TIMEZONE_CHANGED -> {
                AlarmStorage.restoreAllAlarms(context)
            }
            ACTION_FIRE_ALARM -> {
                val id = intent.getStringExtra("alarm_id") ?: "alarm"
                val title = intent.getStringExtra("alarm_title") ?: "VYRA TRACK Alarm"
                val svc = Intent(context, AlarmRingingService::class.java).apply {
                    putExtra("alarm_id", id)
                    putExtra("alarm_title", title)
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(svc)
                } else {
                    context.startService(svc)
                }
            }
        }
    }
}
