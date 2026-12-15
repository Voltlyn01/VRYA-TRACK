package com.vyratrack.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.Build
import android.os.IBinder
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.core.app.NotificationCompat

class AlarmRingingService : Service() {
    companion object {
        const val CHANNEL_ID = "vyra_alarm_channel"
        const val ACTION_DISMISS = "com.vyratrack.app.DISMISS_ALARM"
        const val ACTION_SNOOZE = "com.vyratrack.app.SNOOZE_ALARM"
    }

    private var player: MediaPlayer? = null
    private var vibrator: Vibrator? = null
    private var currentId = "alarm"
    private var currentTitle = "VYRA TRACK Alarm"

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_DISMISS -> {
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_SNOOZE -> {
                val id = intent.getStringExtra("alarm_id") ?: currentId
                val title = intent.getStringExtra("alarm_title") ?: currentTitle
                AlarmStorage.scheduleSnooze(this, id, title, 5)
                stopSelf()
                return START_NOT_STICKY
            }
        }

        currentId = intent?.getStringExtra("alarm_id") ?: "alarm"
        currentTitle = intent?.getStringExtra("alarm_title") ?: "VYRA TRACK Alarm"

        ensureChannel()
        val dismissPi = PendingIntent.getService(
            this, 1,
            Intent(this, AlarmRingingService::class.java).apply { action = ACTION_DISMISS },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val snoozePi = PendingIntent.getService(
            this, 2,
            Intent(this, AlarmRingingService::class.java).apply {
                action = ACTION_SNOOZE
                putExtra("alarm_id", currentId)
                putExtra("alarm_title", currentTitle)
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notif = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("Alarm: $currentTitle")
            .setContentText("Tap Snooze or Dismiss")
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setOngoing(true)
            .addAction(0, "Snooze 5m", snoozePi)
            .addAction(0, "Dismiss", dismissPi)
            .build()

        startForeground(101, notif)
        startAlarmSoundAndVibration()
        return START_NOT_STICKY
    }

    private fun startAlarmSoundAndVibration() {
        try {
            val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
                ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
            player = MediaPlayer().apply {
                setDataSource(this@AlarmRingingService, uri)
                setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                )
                isLooping = true
                prepare()
                start()
            }
        } catch (_: Exception) { }

        try {
            vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
            }
            val pattern = longArrayOf(0, 500, 300, 500)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator?.vibrate(VibrationEffect.createWaveform(pattern, 0))
            } else {
                @Suppress("DEPRECATION")
                vibrator?.vibrate(pattern, 0)
            }
        } catch (_: Exception) { }
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val ch = NotificationChannel(CHANNEL_ID, "VYRA TRACK Alarms", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Clock alarms"
                setSound(null, null)
            }
            (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(ch)
        }
    }

    override fun onDestroy() {
        player?.stop()
        player?.release()
        player = null
        vibrator?.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
