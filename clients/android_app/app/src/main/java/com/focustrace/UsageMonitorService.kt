package com.focustrace

import android.app.Service
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.os.IBinder
import kotlinx.coroutines.*
import java.net.HttpURLConnection
import java.net.URL

/**
 * Permission-aware Android UsageStatsManager service.
 * Requires explicit user grant in Settings -> Usage Access before telemetry begins.
 */
class UsageMonitorService : Service() {
    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())
    private val distractingPackages = setOf(
        "com.facebook.katana",
        "com.instagram.android",
        "com.google.android.youtube",
        "com.zhiliaoapp.musically"
    )

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val apiBase = intent?.getStringExtra("API_BASE") ?: "http://10.0.2.2:3000/api"
        val token = intent?.getStringExtra("TOKEN") ?: ""
        if (token.isNotBlank()) {
            scope.launch { monitorLoop(apiBase, token) }
        }
        return START_STICKY
    }

    private suspend fun monitorLoop(apiBase: String, token: String) {
        val usm = getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        var lastForegroundPkg: String? = null

        while (currentCoroutineContext().isActive) {
            val end = System.currentTimeMillis()
            val start = end - 15_000
            val stats = usm.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, start, end)
            val top = stats?.maxByOrNull { it.lastTimeUsed }?.packageName

            if (top != null && top != lastForegroundPkg) {
                lastForegroundPkg = top
                if (top in distractingPackages) {
                    notifyInterventionAttempt(apiBase, token, top)
                }
            }
            delay(5_000)
        }
    }

    private fun notifyInterventionAttempt(apiBase: String, token: String, pkg: String) {
        val url = URL("$apiBase/interventions/attempt")
        val conn = (url.openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            setRequestProperty("Authorization", "Bearer $token")
            setRequestProperty("Content-Type", "application/json")
            doOutput = true
        }
        val body = """{"appName":"$pkg","sourcePlatform":"ANDROID"}"""
        conn.outputStream.use { it.write(body.toByteArray()) }
        conn.responseCode
        conn.disconnect()
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
