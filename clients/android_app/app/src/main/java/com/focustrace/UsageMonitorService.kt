package com.focustrace

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.app.usage.UsageStatsManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.IBinder
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Foreground Android UsageStatsManager service.
 *
 * Telemetry transparency:
 * - App screen-time (MEASURED) uses UsageStatsManager only after explicit user consent.
 * - Mobile Chrome foreground time is reported accurately as the Chrome application;
 *   per-domain Chrome tracking requires optional FocusTraceAccessibilityService or FocusBrowserActivity.
 * - Tracks screen ON/OFF/UNLOCK transitions for sleep/wake duration estimation.
 */
class UsageMonitorService : Service() {
    companion object {
        private const val CHANNEL_ID = "focustrace_monitor_channel"
        private const val NOTIF_ID = 4101
    }

    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())
    private lateinit var consent: TrackingConsentManager
    private lateinit var repo: FirebaseSyncRepository

    private val packageCatalog = mapOf(
        "com.facebook.katana" to ("Facebook" to "entertainment"),
        "com.instagram.android" to ("Instagram" to "entertainment"),
        "com.google.android.youtube" to ("YouTube" to "entertainment"),
        "com.zhiliaoapp.musically" to ("TikTok" to "entertainment"),
        "com.twitter.android" to ("X" to "entertainment"),
        "com.reddit.frontpage" to ("Reddit" to "entertainment"),
        "com.whatsapp" to ("WhatsApp" to "communication"),
        "com.discord" to ("Discord" to "communication"),
        "com.android.chrome" to ("Chrome (App Foreground)" to "utility"),
        "notion.id" to ("Notion" to "productive")
    )

    private val distractingPackages = setOf(
        "com.facebook.katana",
        "com.instagram.android",
        "com.google.android.youtube",
        "com.zhiliaoapp.musically",
        "com.twitter.android",
        "com.reddit.frontpage"
    )

    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context?, intent: Intent?) {
            val action = intent?.action ?: return
            if (action == Intent.ACTION_SCREEN_OFF) {
                consent.lastScreenOffAtMs = System.currentTimeMillis()
            } else if (action == Intent.ACTION_USER_PRESENT) {
                handleFirstMorningUnlock()
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        consent = TrackingConsentManager(applicationContext)
        repo = FirebaseSyncRepository(applicationContext)
        ensureChannel()
        startForeground(NOTIF_ID, buildForegroundNotification("FocusTrace monitoring active (UsageStats MEASURED)"))

        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_OFF)
            addAction(Intent.ACTION_SCREEN_ON)
            addAction(Intent.ACTION_USER_PRESENT)
        }
        registerReceiver(screenReceiver, filter)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (!consent.usageConsentGranted || !consent.hasSystemUsageAccess() || consent.monitoringPaused) {
            stopSelf()
            return START_NOT_STICKY
        }
        scope.launch { monitorLoop() }
        return START_STICKY
    }

    private suspend fun monitorLoop() {
        val usm = getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        var lastPkg: String? = null
        var activeSinceMs = System.currentTimeMillis()

        while (currentCoroutineContext().isActive) {
            if (consent.monitoringPaused) {
                delay(10_000)
                continue
            }

            val now = System.currentTimeMillis()
            val stats = usm.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, now - 20_000, now)
            val topPkg = stats?.maxByOrNull { it.lastTimeUsed }?.packageName

            if (topPkg != null && topPkg != lastPkg) {
                val prev = lastPkg
                val elapsedSec = ((now - activeSinceMs) / 1000L).toInt()
                if (prev != null && elapsedSec >= 10) {
                    val info = packageCatalog[prev]
                    val label = info?.first ?: prev
                    val category = info?.second ?: "utility"
                    repo.recordAppActivity(label, category, elapsedSec)
                }

                lastPkg = topPkg
                activeSinceMs = now

                if (topPkg in distractingPackages) {
                    val appTitle = packageCatalog[topPkg]?.first ?: topPkg
                    val resp = repo.triggerDistractionIntervention(appTitle)
                    if (resp?.optBoolean("intervene", false) == true) {
                        val recTitle = resp.optJSONObject("recommendedTask")?.optString("title") ?: "Check FocusTrace tasks"
                        showInterventionNotification(appTitle, recTitle)
                    }
                }
            } else if (lastPkg != null && (now - activeSinceMs) >= 60_000) {
                val info = packageCatalog[lastPkg]
                val label = info?.first ?: lastPkg!!
                val category = info?.second ?: "utility"
                repo.recordAppActivity(label, category, 60)
                activeSinceMs = now
            }

            delay(5_000)
        }
    }

    private fun handleFirstMorningUnlock() {
        val now = System.currentTimeMillis()
        val dateKey = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(now))
        if (consent.firstWakeDateKey == dateKey) return

        val offMs = consent.lastScreenOffAtMs
        if (offMs > 0L) {
            val sleepMin = ((now - offMs) / 60_000L).toInt()
            if (sleepMin in 180..720) {
                consent.firstWakeDateKey = dateKey
                val wakeHHMM = SimpleDateFormat("HH:mm", Locale.US).format(Date(now))
                scope.launch {
                    repo.recordWakeRoutineIfFirstUnlock(wakeHHMM, sleepMin)
                }
            }
        }
    }

    private fun showInterventionNotification(appTitle: String, recommendedTask: String) {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
        val notif = builder
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("FocusTrace Priority Check — $appTitle")
            .setContentText("Next priority: $recommendedTask")
            .setAutoCancel(true)
            .build()
        nm.notify(4102, notif)
    }

    private fun buildForegroundNotification(text: String): Notification {
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
        return builder
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("FocusTrace Companion")
            .setContentText(text)
            .setOngoing(true)
            .build()
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val ch = NotificationChannel(CHANNEL_ID, "FocusTrace Monitoring", NotificationManager.IMPORTANCE_LOW)
            nm.createNotificationChannel(ch)
        }
    }

    override fun onDestroy() {
        try {
            unregisterReceiver(screenReceiver)
        } catch (_: Exception) {
        }
        scope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
