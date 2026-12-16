package com.focustrace

import android.app.AppOpsManager
import android.content.Context
import android.os.Build
import android.os.Process
import android.provider.Settings
import org.json.JSONArray
import org.json.JSONObject

/**
 * Manages explicit user consents, device preferences, offline telemetry queues,
 * and runtime permission checks for FocusTrace Android companion.
 */
class TrackingConsentManager(private val context: Context) {
    private val prefs = context.getSharedPreferences("focustrace_prefs", Context.MODE_PRIVATE)

    var apiBase: String
        get() = prefs.getString("api_base", "http://10.0.2.2:3000/api") ?: "http://10.0.2.2:3000/api"
        set(value) = prefs.edit().putString("api_base", value.trim().trimEnd('/')).apply()

    var deviceId: String?
        get() = prefs.getString("device_id", null)
        set(value) = prefs.edit().putString("device_id", value).apply()

    var usageConsentGranted: Boolean
        get() = prefs.getBoolean("consent_usage", false)
        set(value) = prefs.edit().putBoolean("consent_usage", value).apply()

    var accessibilityConsentGranted: Boolean
        get() = prefs.getBoolean("consent_accessibility", false)
        set(value) = prefs.edit().putBoolean("consent_accessibility", value).apply()

    var monitoringPaused: Boolean
        get() = prefs.getBoolean("monitoring_paused", false)
        set(value) = prefs.edit().putBoolean("monitoring_paused", value).apply()

    var lastScreenOffAtMs: Long
        get() = prefs.getLong("last_screen_off_ms", 0L)
        set(value) = prefs.edit().putLong("last_screen_off_ms", value).apply()

    var firstWakeDateKey: String?
        get() = prefs.getString("first_wake_date_key", null)
        set(value) = prefs.edit().putString("first_wake_date_key", value).apply()

    fun hasSystemUsageAccess(): Boolean {
        val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
        val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            appOps.unsafeCheckOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                context.packageName
            )
        } else {
            @Suppress("DEPRECATION")
            appOps.checkOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                context.packageName
            )
        }
        return mode == AppOpsManager.MODE_ALLOWED
    }

    fun isAccessibilityServiceEnabled(): Boolean {
        val enabledServices = Settings.Secure.getString(
            context.contentResolver,
            Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
        ) ?: return false
        return enabledServices.contains("${context.packageName}/.FocusTraceAccessibilityService") ||
            enabledServices.contains(FocusTraceAccessibilityService::class.java.name)
    }

    @Synchronized
    fun enqueuePendingVisit(visit: JSONObject) {
        val arr = readQueueArray("pending_website_visits")
        arr.put(visit)
        // Bound offline queue size safely
        val bounded = if (arr.length() > 300) {
            val slice = JSONArray()
            for (i in (arr.length() - 300) until arr.length()) {
                slice.put(arr.get(i))
            }
            slice
        } else {
            arr
        }
        prefs.edit().putString("pending_website_visits", bounded.toString()).apply()
    }

    @Synchronized
    fun peekPendingVisits(): List<JSONObject> {
        val arr = readQueueArray("pending_website_visits")
        return List(arr.length()) { idx -> arr.getJSONObject(idx) }
    }

    @Synchronized
    fun clearPendingVisits() {
        prefs.edit().remove("pending_website_visits").apply()
    }

    @Synchronized
    fun enqueuePendingActivity(activity: JSONObject) {
        val arr = readQueueArray("pending_activities")
        arr.put(activity)
        prefs.edit().putString("pending_activities", arr.toString()).apply()
    }

    @Synchronized
    fun peekPendingActivities(): List<JSONObject> {
        val arr = readQueueArray("pending_activities")
        return List(arr.length()) { idx -> arr.getJSONObject(idx) }
    }

    @Synchronized
    fun clearPendingActivities() {
        prefs.edit().remove("pending_activities").apply()
    }

    fun getPendingQueueCount(): Int {
        return readQueueArray("pending_website_visits").length() +
            readQueueArray("pending_activities").length()
    }

    private fun readQueueArray(key: String): JSONArray {
        val raw = prefs.getString(key, null) ?: return JSONArray()
        return try {
            JSONArray(raw)
        } catch (_: Exception) {
            JSONArray()
        }
    }
}
