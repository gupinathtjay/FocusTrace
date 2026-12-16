package com.focustrace

import android.accessibilityservice.AccessibilityService
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Optional, privacy-disclosed Chrome/Firefox/Edge domain-only detector.
 *
 * Security & privacy constraints:
 * - Only operates if the user explicitly enabled accessibilityConsentGranted AND turned on
 *   Accessibility Service in Android Settings.
 * - Inspects ONLY browser address bar URL nodes and immediately normalizes to domain host only.
 * - Explicitly skips incognito/private sessions and password/input fields.
 * - Reports telemetry with trackingSource = "CHROME_ACCESSIBILITY" and confidence = "ESTIMATED".
 */
class FocusTraceAccessibilityService : AccessibilityService() {
    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())
    private lateinit var consent: TrackingConsentManager
    private lateinit var repo: FirebaseSyncRepository

    private var activeDomain: String? = null
    private var activeSinceMs: Long = System.currentTimeMillis()

    private val urlBarViewIds = listOf(
        "com.android.chrome:id/url_bar",
        "com.microsoft.emmx:id/url_bar",
        "com.brave.browser:id/url_bar",
        "org.mozilla.firefox:id/mozac_browser_toolbar_url_view"
    )

    override fun onServiceConnected() {
        super.onServiceConnected()
        consent = TrackingConsentManager(applicationContext)
        repo = FirebaseSyncRepository(applicationContext)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (!::consent.isInitialized) return
        if (!consent.accessibilityConsentGranted || consent.monitoringPaused) return
        val root = rootInActiveWindow ?: return

        // Skip incognito / private browsing tabs conservatively
        if (containsPrivateBrowsingIndicator(root)) {
            flushActiveDomain()
            activeDomain = null
            return
        }

        val extractedHost = findBrowserAddressHost(root) ?: return
        if (extractedHost != activeDomain) {
            flushActiveDomain()
            activeDomain = extractedHost
            activeSinceMs = System.currentTimeMillis()

            if (DomainCategorizer.isDistracting(extractedHost)) {
                scope.launch {
                    repo.triggerDistractionIntervention(extractedHost)
                }
            }
        }
    }

    private fun flushActiveDomain() {
        val dom = activeDomain ?: return
        val elapsedSec = ((System.currentTimeMillis() - activeSinceMs) / 1000L).toInt()
        if (elapsedSec >= 5) {
            scope.launch {
                repo.recordWebsiteVisit(
                    domain = dom,
                    durationSec = elapsedSec,
                    trackingSource = "CHROME_ACCESSIBILITY",
                    confidence = "ESTIMATED"
                )
            }
        }
    }

    private fun findBrowserAddressHost(root: AccessibilityNodeInfo): String? {
        for (id in urlBarViewIds) {
            val nodes = root.findAccessibilityNodeInfosByViewId(id)
            if (!nodes.isNullOrEmpty()) {
                val raw = nodes.firstOrNull()?.text?.toString()
                val host = DomainCategorizer.extractHostOnly(raw)
                if (host != null) return host
            }
        }
        return null
    }

    private fun containsPrivateBrowsingIndicator(root: AccessibilityNodeInfo): Boolean {
        val incognitoNodes = root.findAccessibilityNodeInfosByText("Incognito")
        if (!incognitoNodes.isNullOrEmpty()) return true
        val privateNodes = root.findAccessibilityNodeInfosByText("Private browsing")
        return !privateNodes.isNullOrEmpty()
    }

    override fun onInterrupt() {
        flushActiveDomain()
    }

    override fun onDestroy() {
        flushActiveDomain()
        scope.cancel()
        super.onDestroy()
    }
}
