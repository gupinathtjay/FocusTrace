package com.focustrace

import android.content.Context
import android.os.Build
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.SetOptions
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

data class WebsiteLimitRule(
    val domain: String,
    val dailyLimitMin: Int,
    val timedAccessMin: Int,
    val strictBlock: Boolean,
    val usedTodayMin: Int,
    val enabled: Boolean
)

/**
 * Handles Firebase Authentication (same project as web), user-isolated Firestore sync
 * targeting the configured FocusTrace database ID, and FocusTrace Express API synchronization
 * with offline queue flushing.
 */
class FirebaseSyncRepository(private val context: Context) {
    companion object {
        const val FIRESTORE_DATABASE_ID = "ai-studio-51a0caa3-a942-468d-9603-f1b6ef6e856d"
    }

    private val auth: FirebaseAuth by lazy { FirebaseAuth.getInstance() }
    private val firestore: FirebaseFirestore by lazy {
        FirebaseFirestore.getInstance(FIRESTORE_DATABASE_ID)
    }
    private val consent = TrackingConsentManager(context)

    fun currentUid(): String? = auth.currentUser?.uid

    suspend fun signInAndLinkDevice(email: String, password: String): Result<String> = withContext(Dispatchers.IO) {
        try {
            val authResult = auth.signInWithEmailAndPassword(email.trim(), password).await()
            val user = authResult.user ?: return@withContext Result.failure(Exception("No Firebase user returned"))
            if (!user.isEmailVerified) {
                return@withContext Result.failure(Exception("Please verify your email in the FocusTrace web app before syncing."))
            }
            val idToken = user.getIdToken(true).await().token
                ?: return@withContext Result.failure(Exception("Unable to fetch Firebase ID token"))

            // Exchange / verify session with FocusTrace backend and register Android device
            postJson("/auth/session", idToken, JSONObject())
            val regPayload = JSONObject().apply {
                put("name", "${Build.MANUFACTURER} ${Build.MODEL}")
                put("deviceType", "ANDROID")
                put("os", "Android ${Build.VERSION.RELEASE}")
                put("browserOrVersion", "FocusTrace-Android-2.0")
            }
            val regResp = postJson("/devices/register", idToken, regPayload)
            regResp?.optJSONObject("device")?.optString("id")?.takeIf { it.isNotBlank() }?.let {
                consent.deviceId = it
            }

            syncDeviceMetadataToFirestore(user.uid)
            Result.success(user.email ?: user.uid)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun getFreshToken(): String? = withContext(Dispatchers.IO) {
        val user = auth.currentUser ?: return@withContext null
        if (!user.isEmailVerified) return@withContext null
        try {
            user.getIdToken(false).await().token
        } catch (_: Exception) {
            null
        }
    }

    suspend fun recordWebsiteVisit(
        domain: String,
        durationSec: Int,
        trackingSource: String,
        confidence: String
    ) {
        if (consent.monitoringPaused || durationSec < 3) return
        val visit = JSONObject().apply {
            put("domain", domain)
            put("durationSec", durationSec.coerceIn(1, 43200))
            put("visitCount", 1)
            put("trackingSource", trackingSource)
            put("confidence", confidence)
            consent.deviceId?.let { put("deviceId", it) }
            put("visitedAt", isoNow())
            put("dedupKey", "and-${domain}-${System.currentTimeMillis()}")
        }
        consent.enqueuePendingVisit(visit)
        flushOfflineQueue()
    }

    suspend fun recordAppActivity(
        appName: String,
        categorySlug: String,
        durationSec: Int
    ) {
        if (consent.monitoringPaused || durationSec < 5) return
        val item = JSONObject().apply {
            consent.deviceId?.let { put("deviceId", it) }
            put("sourceType", "APPLICATION")
            put("appOrDomain", appName)
            put("categorySlug", categorySlug)
            put("durationSec", durationSec.coerceIn(1, 43200))
            put("sourceOrigin", "ANDROID_APP")
            put("dedupKey", "and-app-${appName}-${System.currentTimeMillis() / 10000}")
        }
        consent.enqueuePendingActivity(item)
        flushOfflineQueue()
    }

    suspend fun triggerDistractionIntervention(targetName: String): JSONObject? = withContext(Dispatchers.IO) {
        val token = getFreshToken() ?: return@withContext null
        val payload = JSONObject().apply {
            put("appName", targetName)
            put("sourcePlatform", "ANDROID")
            consent.deviceId?.let { put("deviceId", it) }
            put("launchSignature", "and-${targetName}-${System.currentTimeMillis() / 15000}")
        }
        postJson("/interventions/attempt", token, payload)
    }

    suspend fun fetchWebsiteLimits(): List<WebsiteLimitRule> = withContext(Dispatchers.IO) {
        val token = getFreshToken() ?: return@withContext emptyList()
        val resp = getJson("/website-limits", token) ?: return@withContext emptyList()
        val arr = resp.optJSONArray("limits") ?: return@withContext emptyList()
        List(arr.length()) { i ->
            val obj = arr.getJSONObject(i)
            WebsiteLimitRule(
                domain = obj.getString("domain"),
                dailyLimitMin = obj.optInt("dailyLimitMin", 30),
                timedAccessMin = obj.optInt("timedAccessMin", 10),
                strictBlock = obj.optBoolean("strictBlock", false),
                usedTodayMin = obj.optInt("usedTodayMin", 0),
                enabled = obj.optBoolean("enabled", true)
            )
        }
    }

    suspend fun recordWakeRoutineIfFirstUnlock(wakeTimeHHMM: String, sleepDurationMin: Int) = withContext(Dispatchers.IO) {
        val token = getFreshToken() ?: return@withContext
        val payload = JSONObject().apply {
            put("actualWakeTime", wakeTimeHHMM)
            put("sleepDurationMin", sleepDurationMin.coerceIn(120, 840))
            put("dataOrigin", "AUTO_ANDROID")
            put("notes", "Estimated automatically from Android screen-off / first unlock window")
        }
        postJson("/routines", token, payload)
    }

    suspend fun flushOfflineQueue(): Int = withContext(Dispatchers.IO) {
        val token = getFreshToken() ?: return@withContext 0
        var syncedCount = 0

        val visits = consent.peekPendingVisits()
        if (visits.isNotEmpty()) {
            val payload = JSONObject().put("visits", JSONArray(visits))
            val res = postJson("/websites/sync", token, payload)
            if (res != null) {
                syncedCount += visits.size
                mirrorVisitsToFirestore(visits)
                consent.clearPendingVisits()
            }
        }

        val activities = consent.peekPendingActivities()
        if (activities.isNotEmpty()) {
            var allOk = true
            for (act in activities) {
                val res = postJson("/activity", token, act)
                if (res != null) {
                    syncedCount += 1
                } else {
                    allOk = false
                    break
                }
            }
            if (allOk) {
                consent.clearPendingActivities()
            }
        }

        syncedCount
    }

    private suspend fun mirrorVisitsToFirestore(visits: List<JSONObject>) {
        val uid = auth.currentUser?.uid ?: return
        try {
            for (v in visits.takeLast(15)) {
                val dom = v.optString("domain")
                val docData = mapOf(
                    "domain" to dom,
                    "durationSec" to v.optInt("durationSec", 0),
                    "trackingSource" to v.optString("trackingSource", "ANDROID_FOCUS_BROWSER"),
                    "confidence" to v.optString("confidence", "MEASURED"),
                    "visitedAt" to v.optString("visitedAt", isoNow())
                )
                firestore.collection("users")
                    .document(uid)
                    .collection("websiteVisits")
                    .document("${dom}_${System.currentTimeMillis()}")
                    .set(docData, SetOptions.merge())
                    .await()
            }
        } catch (_: Exception) {
            // Firestore rules/network failure is non-fatal while Express queue sync succeeds
        }
    }

    private suspend fun syncDeviceMetadataToFirestore(uid: String) {
        try {
            val data = mapOf(
                "name" to "${Build.MANUFACTURER} ${Build.MODEL}",
                "deviceType" to "ANDROID",
                "os" to "Android ${Build.VERSION.RELEASE}",
                "lastSyncAt" to isoNow()
            )
            firestore.collection("users")
                .document(uid)
                .collection("devices")
                .document(consent.deviceId ?: "android_primary")
                .set(data, SetOptions.merge())
                .await()
        } catch (_: Exception) {
        }
    }

    private fun getJson(path: String, token: String): JSONObject? {
        return try {
            val url = URL("${consent.apiBase}$path")
            val conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 8000
                readTimeout = 8000
                setRequestProperty("Authorization", "Bearer $token")
            }
            val code = conn.responseCode
            val text = (if (code in 200..299) conn.inputStream else conn.errorStream)
                ?.bufferedReader()?.readText()
            conn.disconnect()
            if (code in 200..299 && !text.isNullOrBlank()) JSONObject(text) else null
        } catch (_: Exception) {
            null
        }
    }

    private fun postJson(path: String, token: String, body: JSONObject): JSONObject? {
        return try {
            val url = URL("${consent.apiBase}$path")
            val conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 8000
                readTimeout = 8000
                doOutput = true
                setRequestProperty("Authorization", "Bearer $token")
                setRequestProperty("Content-Type", "application/json")
            }
            conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            val text = (if (code in 200..299) conn.inputStream else conn.errorStream)
                ?.bufferedReader()?.readText()
            conn.disconnect()
            if (code in 200..299 && !text.isNullOrBlank()) JSONObject(text) else null
        } catch (_: Exception) {
            null
        }
    }

    private fun isoNow(): String {
        val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        return sdf.format(Date())
    }
}
