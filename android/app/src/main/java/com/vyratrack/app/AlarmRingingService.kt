package com.vyratrack.app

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
        const val ACTION_DISMISS = "com.vyratrack.app.DISMISS_ALARM"
        const val ACTION_SNOOZE = "com.vyratrack.app.SNOOZE_ALARM"
    }

    private var player: MediaPlayer? = null
    private var vibrator: Vibrator? = null
    private var currentId = "alarm"
    private var currentTitle = "VYRA TRACK Alarm"

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val settings = AlarmStorage.loadSettings(this)
        when (intent?.action) {
            ACTION_DISMISS -> {
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_SNOOZE -> {
                val id = intent.getStringExtra("alarm_id") ?: currentId
                val title = intent.getStringExtra("alarm_title") ?: currentTitle
                val mins = intent.getIntExtra("snooze_minutes", settings.optInt("snoozeMinutes", 5))
                AlarmStorage.scheduleSnooze(this, id, title, mins)
                stopSelf()
                return START_NOT_STICKY
            }
        }

        currentId = intent?.getStringExtra("alarm_id") ?: "alarm"
        currentTitle = intent?.getStringExtra("alarm_title") ?: "VYRA TRACK Alarm"
        val scheduledTime = intent?.getStringExtra("alarm_time") ?: ""
        val tone = intent?.getStringExtra("alarm_tone") ?: settings.optString("defaultAlarmTone", "alarm")

        VyraNotificationHelper.ensureAllChannels(this)

        val dismissPi = PendingIntent.getService(
            this, 1,
            Intent(this, AlarmRingingService::class.java).apply { action = ACTION_DISMISS },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val defaultSnooze = settings.optInt("snoozeMinutes", 5)
        val snoozePi = PendingIntent.getService(
            this, 2,
            Intent(this, AlarmRingingService::class.java).apply {
                action = ACTION_SNOOZE
                putExtra("alarm_id", currentId)
                putExtra("alarm_title", currentTitle)
                putExtra("snooze_minutes", defaultSnooze)
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val fullScreenIntent = Intent(this, AlarmActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION
            putExtra("alarm_id", currentId)
            putExtra("alarm_title", currentTitle)
            putExtra("alarm_time", scheduledTime)
        }
        val fullScreenPi = PendingIntent.getActivity(
            this,
            101,
            fullScreenIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val useFullScreen = settings.optBoolean("fullScreenAlarm", true)
        val builder = NotificationCompat.Builder(this, VyraNotificationHelper.CHANNEL_ALARMS)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("Alarm: $currentTitle")
            .setContentText(if (scheduledTime.isNotEmpty()) "Scheduled $scheduledTime · Snooze or Dismiss" else "Tap to open alarm")
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setContentIntent(fullScreenPi)
            .addAction(0, "Snooze ${defaultSnooze}m", snoozePi)
            .addAction(0, "Dismiss", dismissPi)

        if (useFullScreen) {
            builder.setFullScreenIntent(fullScreenPi, true)
        }

        startForeground(101, builder.build())
        startAlarmSoundAndVibration(tone, settings.optBoolean("alarmVibration", true))
        return START_NOT_STICKY
    }

    private fun startAlarmSoundAndVibration(tone: String, vibrateEnabled: Boolean) {
        if (tone != "silent") {
            try {
                val ringtoneType = when (tone) {
                    "ringtone" -> RingtoneManager.TYPE_RINGTONE
                    "notification", "chime" -> RingtoneManager.TYPE_NOTIFICATION
                    else -> RingtoneManager.TYPE_ALARM
                }
                val uri = RingtoneManager.getDefaultUri(ringtoneType)
                    ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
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
        }

        if (vibrateEnabled) {
            try {
                vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
                } else {
                    @Suppress("DEPRECATION")
                    getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
                }
                val pattern = longArrayOf(0, 600, 300, 600, 300)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator?.vibrate(VibrationEffect.createWaveform(pattern, 0))
                } else {
                    @Suppress("DEPRECATION")
                    vibrator?.vibrate(pattern, 0)
                }
            } catch (_: Exception) { }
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
