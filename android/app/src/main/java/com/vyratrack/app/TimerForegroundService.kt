package com.vyratrack.app

import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.RingtoneManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import androidx.core.app.NotificationCompat
import org.json.JSONObject

class TimerForegroundService : Service() {
    companion object {
        const val ACTION_START = "com.vyratrack.app.TIMER_START"
        const val ACTION_PAUSE = "com.vyratrack.app.TIMER_PAUSE"
        const val ACTION_RESUME = "com.vyratrack.app.TIMER_RESUME"
        const val ACTION_RESET = "com.vyratrack.app.TIMER_RESET"
        const val ACTION_RESTORE = "com.vyratrack.app.TIMER_RESTORE"
    }

    private val handler = Handler(Looper.getMainLooper())
    private var running = false
    private var paused = false
    private var totalMs = 0L
    private var remainingMs = 0L
    private var endAt = 0L
    private var label = "Timer"
    private var tone = "chime"

    private val ticker = object : Runnable {
        override fun run() {
            if (!running) return
            remainingMs = maxOf(0L, endAt - System.currentTimeMillis())
            persist()
            updateNotification()
            if (remainingMs <= 0L) {
                running = false
                paused = false
                persist()
                fireCompletionAlert()
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
                return
            }
            handler.postDelayed(this, 1000L)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        VyraNotificationHelper.ensureAllChannels(this)
        val settings = AlarmStorage.loadSettings(this)

        when (intent?.action) {
            ACTION_START -> {
                totalMs = intent.getLongExtra("totalMs", 60_000L)
                remainingMs = totalMs
                label = intent.getStringExtra("label") ?: "Timer"
                tone = intent.getStringExtra("tone") ?: settings.optString("defaultTimerTone", "chime")
                endAt = System.currentTimeMillis() + totalMs
                running = true
                paused = false
                persist()
                startForeground(102, buildNotif())
                handler.removeCallbacks(ticker)
                handler.post(ticker)

                if (settings.optBoolean("autoShowFloatingTimer", false) &&
                    (Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(this))
                ) {
                    startService(Intent(this, FloatingTimerService::class.java))
                }
            }
            ACTION_PAUSE -> {
                if (running) {
                    remainingMs = maxOf(0L, endAt - System.currentTimeMillis())
                    running = false
                    paused = true
                    persist()
                    handler.removeCallbacks(ticker)
                    updateNotification()
                }
            }
            ACTION_RESUME -> {
                if (!running && remainingMs > 0L) {
                    endAt = System.currentTimeMillis() + remainingMs
                    running = true
                    paused = false
                    persist()
                    startForeground(102, buildNotif())
                    handler.removeCallbacks(ticker)
                    handler.post(ticker)
                }
            }
            ACTION_RESET -> {
                running = false
                paused = false
                remainingMs = totalMs
                endAt = 0L
                persist()
                handler.removeCallbacks(ticker)
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
            }
            ACTION_RESTORE -> {
                startForeground(102, buildNotif())
                val raw = AlarmStorage.loadTimerState(this)
                if (raw == null) {
                    stopForeground(STOP_FOREGROUND_REMOVE)
                    stopSelf()
                    return START_NOT_STICKY
                }
                val obj = JSONObject(raw)
                running = obj.optBoolean("running", false)
                paused = obj.optBoolean("paused", false)
                totalMs = obj.optLong("totalMs", 0L)
                remainingMs = obj.optLong("remainingMs", 0L)
                endAt = obj.optLong("endAt", 0L)
                label = obj.optString("label", "Timer")
                tone = obj.optString("tone", "chime")
                if (running) {
                    val left = endAt - System.currentTimeMillis()
                    if (left <= 0L) {
                        running = false
                        remainingMs = 0L
                        persist()
                        fireCompletionAlert()
                        stopForeground(STOP_FOREGROUND_REMOVE)
                        stopSelf()
                        return START_NOT_STICKY
                    }
                    remainingMs = left
                    updateNotification()
                    handler.removeCallbacks(ticker)
                    handler.post(ticker)
                } else {
                    stopForeground(STOP_FOREGROUND_REMOVE)
                    stopSelf()
                }
            }
        }
        return START_STICKY
    }

    private fun persist() {
        val obj = JSONObject().apply {
            put("running", running)
            put("paused", paused)
            put("totalMs", totalMs)
            put("remainingMs", remainingMs)
            put("endAt", endAt)
            put("label", label)
            put("tone", tone)
        }
        AlarmStorage.saveTimerState(this, obj.toString())
    }

    private fun formatMs(ms: Long): String {
        val sec = (ms + 999L) / 1000L
        val h = sec / 3600
        val m = (sec % 3600) / 60
        val s = sec % 60
        return String.format("%02d:%02d:%02d", h, m, s)
    }

    private fun buildNotif(): android.app.Notification {
        val openPi = VyraNotificationHelper.buildOpenAppIntent(this, "#/calendar", 1020)
        val toggleIntent = Intent(this, TimerForegroundService::class.java).apply {
            action = if (running) ACTION_PAUSE else ACTION_RESUME
        }
        val togglePi = PendingIntent.getService(
            this, 1021, toggleIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val stopIntent = Intent(this, TimerForegroundService::class.java).apply {
            action = ACTION_RESET
        }
        val stopPi = PendingIntent.getService(
            this, 1022, stopIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        return NotificationCompat.Builder(this, VyraNotificationHelper.CHANNEL_TIMER)
            .setSmallIcon(android.R.drawable.ic_menu_recent_history)
            .setContentTitle("$label — ${formatMs(remainingMs)}")
            .setContentText(if (running) "Countdown running in background" else "Paused")
            .setOngoing(running)
            .setOnlyAlertOnce(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(openPi)
            .addAction(0, if (running) "Pause" else "Resume", togglePi)
            .addAction(0, "Stop", stopPi)
            .build()
    }

    private fun updateNotification() {
        val settings = AlarmStorage.loadSettings(this)
        if (!settings.optBoolean("persistentTimerNotif", true)) return
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(102, buildNotif())
    }

    private fun fireCompletionAlert() {
        val openPi = VyraNotificationHelper.buildOpenAppIntent(this, "#/calendar", 1025)
        val doneNotif = NotificationCompat.Builder(this, VyraNotificationHelper.CHANNEL_TIMER_DONE)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("Timer Complete: $label")
            .setContentText("Your countdown timer has finished.")
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setContentIntent(openPi)
            .build()
        (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(1025, doneNotif)

        if (tone != "silent") {
            try {
                val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
                    ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
                RingtoneManager.getRingtone(this, uri)?.play()
            } catch (_: Exception) { }
        }

        try {
            val vib = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vib.vibrate(VibrationEffect.createOneShot(800, VibrationEffect.DEFAULT_AMPLITUDE))
            } else {
                @Suppress("DEPRECATION")
                vib.vibrate(800)
            }
        } catch (_: Exception) { }
    }

    override fun onDestroy() {
        handler.removeCallbacks(ticker)
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
