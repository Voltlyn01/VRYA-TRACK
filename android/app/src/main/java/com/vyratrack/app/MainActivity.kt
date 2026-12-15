package com.vyratrack.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat

class MainActivity : ComponentActivity() {
    companion object {
        private const val BASE_URL = "https://vyratrack.vercel.app/"
        private val ALLOWED_WEBVIEW_HOSTS = setOf(
            "vyratrack.vercel.app",
            "vrya-track.firebaseapp.com",
            "accounts.google.com"
        )
        private val TRUSTED_BRIDGE_HOSTS = setOf("vyratrack.vercel.app")
    }

    private lateinit var webView: WebView
    @Volatile
    private var currentOriginHost: String? = "vyratrack.vercel.app"

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        VyraNotificationHelper.ensureAllChannels(this)
        WebView.setWebContentsDebuggingEnabled(false)

        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            @Suppress("DEPRECATION")
            settings.allowFileAccessFromFileURLs = false
            @Suppress("DEPRECATION")
            settings.allowUniversalAccessFromFileURLs = false
            settings.setSupportMultipleWindows(false)
            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
                override fun onPageStarted(view: WebView?, url: String?, favicon: android.graphics.Bitmap?) {
                    super.onPageStarted(view, url, favicon)
                    val parsed = url?.let { Uri.parse(it) }
                    currentOriginHost = if (parsed?.scheme == "https") parsed.host else null
                }

                override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                    val uri = request?.url ?: return true
                    if (uri.scheme == "https" && uri.host in ALLOWED_WEBVIEW_HOSTS) {
                        return false
                    }
                    if (uri.scheme == "https" || uri.scheme == "http") {
                        try {
                            startActivity(Intent(Intent.ACTION_VIEW, uri))
                        } catch (_: Exception) { }
                    }
                    return true
                }
            }
            addJavascriptInterface(VyraNativeBridge(), "VyraNative")
        }

        setContentView(webView)
        val route = intent?.getStringExtra("route") ?: ""
        webView.loadUrl(if (route.startsWith("#/")) BASE_URL + route else BASE_URL)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val route = intent.getStringExtra("route") ?: return
        if (route.startsWith("#/")) {
            webView.post { webView.evaluateJavascript("window.location.hash = '$route';", null) }
        }
    }

    override fun onBackPressed() {
        if (webView.canGoBack()) webView.goBack() else super.onBackPressed()
    }

    inner class VyraNativeBridge {
        private fun isTrustedOrigin(): Boolean = currentOriginHost in TRUSTED_BRIDGE_HOSTS

        @JavascriptInterface
        fun hasNotificationPermission(): Boolean {
            if (!isTrustedOrigin()) return false
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true
            return ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        }

        @JavascriptInterface
        fun requestNotificationPermission() {
            if (!isTrustedOrigin()) return
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                ActivityCompat.requestPermissions(this@MainActivity, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1001)
            }
        }

        @JavascriptInterface
        fun openNotificationSettings() {
            if (!isTrustedOrigin()) return
            val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
            }
            startActivity(intent)
        }

        @JavascriptInterface
        fun hasExactAlarmPermission(): Boolean {
            if (!isTrustedOrigin()) return false
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true
            val am = getSystemService(Context.ALARM_SERVICE) as AlarmManager
            return am.canScheduleExactAlarms()
        }

        @JavascriptInterface
        fun openExactAlarmSettings() {
            if (!isTrustedOrigin()) return
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:$packageName")))
            } else {
                openNotificationSettings()
            }
        }

        @JavascriptInterface
        fun hasOverlayPermission(): Boolean {
            if (!isTrustedOrigin()) return false
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true
            return Settings.canDrawOverlays(this@MainActivity)
        }

        @JavascriptInterface
        fun openOverlaySettings() {
            if (!isTrustedOrigin()) return
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
            }
        }

        @JavascriptInterface
        fun hasFullScreenIntentPermission(): Boolean {
            if (!isTrustedOrigin()) return false
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return true
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            return nm.canUseFullScreenIntent()
        }

        @JavascriptInterface
        fun openFullScreenIntentSettings() {
            if (!isTrustedOrigin()) return
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startActivity(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:$packageName")))
            } else {
                openNotificationSettings()
            }
        }

        @JavascriptInterface
        fun scheduleAlarm(alarmJson: String) {
            if (!isTrustedOrigin()) return
            AlarmStorage.saveAndScheduleAlarm(this@MainActivity, alarmJson)
        }

        @JavascriptInterface
        fun cancelAlarm(alarmId: String) {
            if (!isTrustedOrigin()) return
            AlarmStorage.removeAlarm(this@MainActivity, alarmId)
        }

        @JavascriptInterface
        fun scheduleTaskReminder(taskJson: String) {
            if (!isTrustedOrigin()) return
            AlarmStorage.saveAndScheduleTaskReminder(this@MainActivity, taskJson)
        }

        @JavascriptInterface
        fun cancelTaskReminder(taskId: String) {
            if (!isTrustedOrigin()) return
            AlarmStorage.removeTaskReminder(this@MainActivity, taskId)
        }

        @JavascriptInterface
        fun scheduleDailyMotivation(configJson: String) {
            if (!isTrustedOrigin()) return
            AlarmStorage.saveAndScheduleDailyMotivation(this@MainActivity, configJson)
        }

        @JavascriptInterface
        fun updateNativeSettings(settingsJson: String) {
            if (!isTrustedOrigin()) return
            AlarmStorage.saveSettings(this@MainActivity, settingsJson)
        }

        @JavascriptInterface
        fun startTimer(totalMs: Long, label: String, tone: String) {
            if (!isTrustedOrigin()) return
            val svc = Intent(this@MainActivity, TimerForegroundService::class.java).apply {
                action = TimerForegroundService.ACTION_START
                putExtra("totalMs", totalMs)
                putExtra("label", label)
                putExtra("tone", tone)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(svc) else startService(svc)
        }

        @JavascriptInterface
        fun pauseTimer() {
            if (!isTrustedOrigin()) return
            startService(Intent(this@MainActivity, TimerForegroundService::class.java).apply {
                action = TimerForegroundService.ACTION_PAUSE
            })
        }

        @JavascriptInterface
        fun resumeTimer() {
            if (!isTrustedOrigin()) return
            val svc = Intent(this@MainActivity, TimerForegroundService::class.java).apply {
                action = TimerForegroundService.ACTION_RESUME
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(svc) else startService(svc)
        }

        @JavascriptInterface
        fun resetTimer() {
            if (!isTrustedOrigin()) return
            startService(Intent(this@MainActivity, TimerForegroundService::class.java).apply {
                action = TimerForegroundService.ACTION_RESET
            })
        }

        @JavascriptInterface
        fun getTimerState(): String {
            if (!isTrustedOrigin()) return "{}"
            return AlarmStorage.loadTimerState(this@MainActivity) ?: "{}"
        }

        @JavascriptInterface
        fun showFloatingTimer(label: String) {
            if (!isTrustedOrigin()) return
            if (hasOverlayPermission()) {
                startService(Intent(this@MainActivity, FloatingTimerService::class.java))
            }
        }

        @JavascriptInterface
        fun hideFloatingTimer() {
            if (!isTrustedOrigin()) return
            stopService(Intent(this@MainActivity, FloatingTimerService::class.java))
        }
    }
}
