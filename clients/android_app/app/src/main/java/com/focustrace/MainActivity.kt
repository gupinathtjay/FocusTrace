package com.focustrace

import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.widget.Button
import android.widget.EditText
import android.widget.Switch
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch

/**
 * FocusTrace Android Companion Console.
 * Connects Firebase Auth + Firestore + Backend Sync with explicit user consent controls.
 */
class MainActivity : AppCompatActivity() {
    private lateinit var consent: TrackingConsentManager
    private lateinit var repo: FirebaseSyncRepository

    private lateinit var tvConnectionStatus: TextView
    private lateinit var tvTelemetrySummary: TextView
    private lateinit var etApiBase: EditText
    private lateinit var etEmail: EditText
    private lateinit var etPassword: EditText
    private lateinit var switchUsageStats: Switch
    private lateinit var switchAccessibility: Switch
    private lateinit var switchPausePrivacy: Switch

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        consent = TrackingConsentManager(applicationContext)
        repo = FirebaseSyncRepository(applicationContext)

        tvConnectionStatus = findViewById(R.id.tvConnectionStatus)
        tvTelemetrySummary = findViewById(R.id.tvTelemetrySummary)
        etApiBase = findViewById(R.id.etApiBase)
        etEmail = findViewById(R.id.etEmail)
        etPassword = findViewById(R.id.etPassword)
        switchUsageStats = findViewById(R.id.switchUsageStats)
        switchAccessibility = findViewById(R.id.switchAccessibility)
        switchPausePrivacy = findViewById(R.id.switchPausePrivacy)

        etApiBase.setText(consent.apiBase)
        switchUsageStats.isChecked = consent.usageConsentGranted
        switchAccessibility.isChecked = consent.accessibilityConsentGranted
        switchPausePrivacy.isChecked = consent.monitoringPaused

        findViewById<Button>(R.id.btnSignIn).setOnClickListener {
            consent.apiBase = etApiBase.text.toString()
            val email = etEmail.text.toString()
            val pass = etPassword.text.toString()
            if (email.isBlank() || pass.isBlank()) {
                tvConnectionStatus.text = "Enter Firebase email and password."
                return@setOnClickListener
            }
            lifecycleScope.launch {
                val res = repo.signInAndLinkDevice(email, pass)
                tvConnectionStatus.text = res.fold(
                    onSuccess = { "Connected as $it · Device ID ${consent.deviceId ?: "linked"}" },
                    onFailure = { "Sign-in failed: ${it.message}" }
                )
                refreshSummary()
            }
        }

        switchUsageStats.setOnCheckedChangeListener { _, checked ->
            consent.usageConsentGranted = checked
            refreshSummary()
        }

        switchAccessibility.setOnCheckedChangeListener { _, checked ->
            consent.accessibilityConsentGranted = checked
            refreshSummary()
        }

        switchPausePrivacy.setOnCheckedChangeListener { _, checked ->
            consent.monitoringPaused = checked
            refreshSummary()
        }

        findViewById<Button>(R.id.btnGrantUsage).setOnClickListener {
            startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
        }

        findViewById<Button>(R.id.btnGrantAccessibility).setOnClickListener {
            startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
        }

        findViewById<Button>(R.id.btnStartMonitoring).setOnClickListener {
            val svcIntent = Intent(this, UsageMonitorService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(svcIntent)
            } else {
                startService(svcIntent)
            }
            refreshSummary()
        }

        findViewById<Button>(R.id.btnOpenFocusBrowser).setOnClickListener {
            startActivity(Intent(this, FocusBrowserActivity::class.java))
        }

        findViewById<Button>(R.id.btnSyncNow).setOnClickListener {
            consent.apiBase = etApiBase.text.toString()
            lifecycleScope.launch {
                val flushed = repo.flushOfflineQueue()
                tvTelemetrySummary.text = "Synced $flushed queued events · Remaining queue: ${consent.getPendingQueueCount()}"
            }
        }
    }

    override fun onResume() {
        super.onResume()
        refreshSummary()
    }

    private fun refreshSummary() {
        val uid = repo.currentUid()
        if (uid != null) {
            tvConnectionStatus.text = "Firebase UID: $uid · Device: ${consent.deviceId ?: "not registered"}"
        }
        val usageOk = consent.hasSystemUsageAccess()
        val accOk = consent.isAccessibilityServiceEnabled()
        tvTelemetrySummary.text = buildString {
            append("UsageStats Access: ${if (usageOk) "GRANTED" else "Not granted"} (MEASURED)\n")
            append("Chrome Domain Detector: ${if (accOk) "ENABLED" else "Disabled"} (ESTIMATED)\n")
            append("Privacy Pause: ${if (consent.monitoringPaused) "PAUSED" else "Active"}\n")
            append("Offline Sync Queue: ${consent.getPendingQueueCount()} pending events")
        }
    }
}
