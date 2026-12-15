package com.vyratrack.app

import android.app.Service
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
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

    private val updater = object : Runnable {
        override fun run() {
            val raw = AlarmStorage.loadTimerState(this@FloatingTimerService)
            if (raw != null) {
                val obj = JSONObject(raw)
                val running = obj.optBoolean("running", false)
                val paused = obj.optBoolean("paused", false)
                val endAt = obj.optLong("endAt", 0L)
                val rem = if (running) maxOf(0L, endAt - System.currentTimeMillis()) else obj.optLong("remainingMs", 0L)
                val sec = (rem + 999L) / 1000L
                timeText?.text = String.format("%02d:%02d", sec / 60, sec % 60)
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
            x = 40
            y = 220
        }

        val container = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(24, 16, 24, 16)
            setBackgroundColor(Color.parseColor("#171B25"))
        }

        timeText = TextView(this).apply {
            text = "00:00"
            setTextColor(Color.parseColor("#F5E5B5"))
            textSize = 16f
            setPadding(0, 0, 20, 0)
        }

        toggleBtn = Button(this).apply {
            text = "Pause"
            setOnClickListener {
                val raw = AlarmStorage.loadTimerState(this@FloatingTimerService) ?: return@setOnClickListener
                val running = JSONObject(raw).optBoolean("running", false)
                val act = if (running) TimerForegroundService.ACTION_PAUSE else TimerForegroundService.ACTION_RESUME
                startService(Intent(this@FloatingTimerService, TimerForegroundService::class.java).apply { action = act })
            }
        }

        val stopBtn = Button(this).apply {
            text = "Stop"
            setOnClickListener {
                startService(Intent(this@FloatingTimerService, TimerForegroundService::class.java).apply {
                    action = TimerForegroundService.ACTION_RESET
                })
                stopSelf()
            }
        }

        container.addView(timeText)
        container.addView(toggleBtn)
        container.addView(stopBtn)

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
