package com.vyratrack.app

import android.app.Service
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject

class FloatingTimerService : Service() {
    private var wm: WindowManager? = null
    private var rootView: LinearLayout? = null
    private var timeText: TextView? = null
    private var toggleBtn: Button? = null
    private val handler = Handler(Looper.getMainLooper())

    private fun formatHms(ms: Long): String {
        val sec = (ms + 999L) / 1000L
        val h = sec / 3600
        val m = (sec % 3600) / 60
        val s = sec % 60
        return String.format("%02d:%02d:%02d", h, m, s)
    }

    private val updater = object : Runnable {
        override fun run() {
            val raw = AlarmStorage.loadTimerState(this@FloatingTimerService)
            if (raw != null) {
                val obj = JSONObject(raw)
                val running = obj.optBoolean("running", false)
                val paused = obj.optBoolean("paused", false)
                val endAt = obj.optLong("endAt", 0L)
                val rem = if (running) maxOf(0L, endAt - System.currentTimeMillis()) else obj.optLong("remainingMs", 0L)
                timeText?.text = formatHms(rem)
                toggleBtn?.text = if (running) "Pause" else if (paused) "Resume" else "Start"
            }
            handler.postDelayed(this, 500L)
        }
    }

    override fun onCreate() {
        super.onCreate()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {
            stopSelf()
            return
        }

        wm = getSystemService(WINDOW_SERVICE) as WindowManager
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            type,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = 36
            y = 220
        }

        val bg = GradientDrawable().apply {
            setColor(Color.parseColor("#EE171B25"))
            cornerRadius = 28f
            setStroke(2, Color.parseColor("#80652F"))
        }

        val container = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(24, 14, 16, 14)
            background = bg
        }

        timeText = TextView(this).apply {
            text = "00:00:00"
            setTextColor(Color.parseColor("#F5E5B5"))
            textSize = 15f
            typeface = Typeface.MONOSPACE
            setPadding(0, 0, 16, 0)
            setOnClickListener {
                // Tap timer text to expand the app directly to the Timer screen
                val open = Intent(this@FloatingTimerService, MainActivity::class.java).apply {
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                    putExtra("route", "#/calendar")
                }
                startActivity(open)
            }
        }

        toggleBtn = Button(this).apply {
            text = "Pause"
            textSize = 11f
            setBackgroundColor(Color.parseColor("#A51F35"))
            setTextColor(Color.WHITE)
            setPadding(16, 4, 16, 4)
            setOnClickListener {
                val raw = AlarmStorage.loadTimerState(this@FloatingTimerService) ?: return@setOnClickListener
                val obj = JSONObject(raw)
                val running = obj.optBoolean("running", false)
                val paused = obj.optBoolean("paused", false)
                val act = if (running) {
                    TimerForegroundService.ACTION_PAUSE
                } else if (paused) {
                    TimerForegroundService.ACTION_RESUME
                } else {
                    TimerForegroundService.ACTION_START
                }
                val svc = Intent(this@FloatingTimerService, TimerForegroundService::class.java).apply {
                    action = act
                    if (act == TimerForegroundService.ACTION_START) {
                        putExtra("totalMs", obj.optLong("totalMs", 15 * 60_000L))
                        putExtra("label", obj.optString("label", "Timer"))
                        putExtra("tone", obj.optString("tone", "chime"))
                    }
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && act != TimerForegroundService.ACTION_PAUSE) {
                    startForegroundService(svc)
                } else {
                    startService(svc)
                }
            }
        }

        val resetBtn = Button(this).apply {
            text = "Reset"
            textSize = 11f
            setBackgroundColor(Color.parseColor("#1E2430"))
            setTextColor(Color.parseColor("#C2C0C0"))
            setPadding(14, 4, 14, 4)
            setOnClickListener {
                startService(Intent(this@FloatingTimerService, TimerForegroundService::class.java).apply {
                    action = TimerForegroundService.ACTION_RESET
                })
            }
        }

        val closeBtn = Button(this).apply {
            text = "✕"
            textSize = 11f
            setBackgroundColor(Color.TRANSPARENT)
            setTextColor(Color.parseColor("#9296A1"))
            setPadding(12, 4, 8, 4)
            setOnClickListener {
                // Hide floating overlay only; keep background timer service running
                stopSelf()
            }
        }

        container.addView(timeText)
        container.addView(toggleBtn, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { setMargins(0, 0, 8, 0) })
        container.addView(resetBtn, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { setMargins(0, 0, 4, 0) })
        container.addView(closeBtn)

        container.setOnTouchListener(object : View.OnTouchListener {
            private var initX = 0
            private var initY = 0
            private var touchX = 0f
            private var touchY = 0f
            override fun onTouch(v: View?, event: MotionEvent): Boolean {
                when (event.action) {
                    MotionEvent.ACTION_DOWN -> {
                        initX = params.x; initY = params.y
                        touchX = event.rawX; touchY = event.rawY
                        return true
                    }
                    MotionEvent.ACTION_MOVE -> {
                        params.x = initX + (event.rawX - touchX).toInt()
                        params.y = initY + (event.rawY - touchY).toInt()
                        wm?.updateViewLayout(container, params)
                        return true
                    }
                }
                return false
            }
        })

        rootView = container
        wm?.addView(container, params)
        handler.post(updater)
    }

    override fun onDestroy() {
        handler.removeCallbacks(updater)
        rootView?.let { wm?.removeView(it) }
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
