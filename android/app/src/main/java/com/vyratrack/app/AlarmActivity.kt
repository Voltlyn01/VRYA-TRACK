package com.vyratrack.app

import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class AlarmActivity : ComponentActivity() {
    private val handler = Handler(Looper.getMainLooper())
    private lateinit var currentTimeView: TextView
    private var dismissArmed = false
    private var alarmId = "alarm"
    private var alarmTitle = "VYRA TRACK Alarm"
    private var scheduledTime = ""

    private val clockTicker = object : Runnable {
        override fun run() {
            currentTimeView.text = SimpleDateFormat("hh:mm:ss a", Locale.getDefault()).format(Date())
            handler.postDelayed(this, 1000L)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
            val km = getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
            km.requestDismissKeyguard(this, null)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                    WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
            )
        }

        alarmId = intent.getStringExtra("alarm_id") ?: "alarm"
        alarmTitle = intent.getStringExtra("alarm_title") ?: "VYRA TRACK Alarm"
        scheduledTime = intent.getStringExtra("alarm_time") ?: ""

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#080A0F"))
            setPadding(48, 72, 48, 72)
        }

        val brandBadge = TextView(this).apply {
            text = "VYRA TRACK ALARM"
            setTextColor(Color.parseColor("#D6AA42"))
            textSize = 13f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
        }

        currentTimeView = TextView(this).apply {
            text = SimpleDateFormat("hh:mm:ss a", Locale.getDefault()).format(Date())
            setTextColor(Color.parseColor("#F7F4EF"))
            textSize = 40f
            typeface = Typeface.MONOSPACE
            gravity = Gravity.CENTER
            setPadding(0, 24, 0, 8)
        }

        val titleView = TextView(this).apply {
            text = alarmTitle
            setTextColor(Color.parseColor("#F7F4EF"))
            textSize = 22f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setPadding(0, 12, 0, 6)
        }

        val schedView = TextView(this).apply {
            text = if (scheduledTime.isNotEmpty()) "Scheduled for $scheduledTime" else "Alarm Active"
            setTextColor(Color.parseColor("#9296A1"))
            textSize = 14f
            gravity = Gravity.CENTER
            setPadding(0, 0, 0, 36)
        }

        val snoozeRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
        }

        listOf(5, 10, 15).forEach { mins ->
            val btn = Button(this).apply {
                text = "Snooze ${mins}m"
                setBackgroundColor(Color.parseColor("#1E2430"))
                setTextColor(Color.parseColor("#F5E5B5"))
                setOnClickListener {
                    startService(Intent(this@AlarmActivity, AlarmRingingService::class.java).apply {
                        action = AlarmRingingService.ACTION_SNOOZE
                        putExtra("alarm_id", alarmId)
                        putExtra("alarm_title", alarmTitle)
                        putExtra("snooze_minutes", mins)
                    })
                    finish()
                }
            }
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { setMargins(8, 0, 8, 24) }
            snoozeRow.addView(btn, lp)
        }

        // Two-tap confirmation prevents accidental dismissal while half-asleep
        val dismissBtn = Button(this).apply {
            text = "Tap to Dismiss Alarm"
            setBackgroundColor(Color.parseColor("#A51F35"))
            setTextColor(Color.WHITE)
            setPadding(48, 28, 48, 28)
            setOnClickListener {
                if (!dismissArmed) {
                    dismissArmed = true
                    text = "Tap Again to Confirm Dismiss"
                    setBackgroundColor(Color.parseColor("#781629"))
                    handler.postDelayed({
                        dismissArmed = false
                        text = "Tap to Dismiss Alarm"
                        setBackgroundColor(Color.parseColor("#A51F35"))
                    }, 3500L)
                    return@setOnClickListener
                }
                startService(Intent(this@AlarmActivity, AlarmRingingService::class.java).apply {
                    action = AlarmRingingService.ACTION_DISMISS
                })
                finish()
            }
        }

        root.addView(brandBadge)
        root.addView(currentTimeView)
        root.addView(titleView)
        root.addView(schedView)
        root.addView(snoozeRow)
        root.addView(dismissBtn)

        setContentView(root)
        handler.post(clockTicker)
    }

    override fun onDestroy() {
        handler.removeCallbacks(clockTicker)
        super.onDestroy()
    }
}
