package com.vyratrack.app

import android.app.NotificationChannel
import android.app.NotificationManager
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
import androidx.core.app.NotificationCompat
import org.json.JSONObject

class TimerForegroundService : Service() {
    companion object {
        const val CHANNEL_ID = "vyra_timer_channel"
        const val ACTION_START = "com.vyratrack.app.TIMER_START"
        const val ACTION_PAUSE = "com.vyratrack.app.TIMER_PAUSE"
        const val ACTION_RESUME = "com.vyratrack.app.TIMER_RESUME"
        const val ACTION_RESET = "com.vyratrack.app.TIMER_RESET"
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
        ensureChannel()
        when (intent?.action) {
            ACTION_START -> {
                totalMs = intent.getLongExtra("totalMs", 60_000L)
                remainingMs = totalMs
                label = intent.getStringExtra("label") ?: "Timer"
                tone = intent.getStringExtra("tone") ?: "chime"
                endAt = System.currentTimeMillis() + totalMs
                running = true
                paused = false
                persist()
                startForeground(102, buildNotif())
                handler.removeCallbacks(ticker)
                handler.post(ticker)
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
                remainingMs = 0L
                endAt = 0L
                persist()
                handler.removeCallbacks(ticker)
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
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
        return if (h > 0) String.format("%02d:%02d:%02d", h, m, s) else String.format("%02d:%02d", m, s)
    }

    private fun buildNotif() = NotificationCompat.Builder(this, CHANNEL_ID)
        .setSmallIcon(android.R.drawable.ic_menu_recent_history)
        .setContentTitle("$label — ${formatMs(remainingMs)}")
        .setContentText(if (running) "Countdown running in background" else "Paused")
        .setOngoing(running)
        .setOnlyAlertOnce(true)
        .build()

    private fun updateNotification() {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(102, buildNotif())
    }

    private fun fireCompletionAlert() {
        try {
            val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
                ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
            RingtoneManager.getRingtone(this, uri)?.play()
        } catch (_: Exception) { }

        try {
            val vib = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vib.vibrate(VibrationEffect.createOneShot(800, VibrationEffect.DEFAULT_AMPLITUDE))
            }
        } catch (_: Exception) { }

        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val doneNotif = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("Timer Complete: $label")
            .setContentText("Your countdown timer has finished.")
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .build()
        nm.notify(103, doneNotif)
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val ch = NotificationChannel(CHANNEL_ID, "VYRA TRACK Timers", NotificationManager.IMPORTANCE_LOW)
            (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(ch)
        }
    }

    override fun onDestroy() {
        handler.removeCallbacks(ticker)
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
