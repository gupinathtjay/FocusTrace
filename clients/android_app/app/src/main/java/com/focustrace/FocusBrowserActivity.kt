package com.focustrace

import android.annotation.SuppressLint
import android.app.AlertDialog
import android.os.Bundle
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch

/**
 * Built-in FocusTrace Study Browser fallback on Android.
 * Measures exact domain foreground duration directly in WebView (ANDROID_FOCUS_BROWSER / MEASURED)
 * and enforces configured daily website limits & AO* interventions cleanly.
 */
class FocusBrowserActivity : AppCompatActivity() {
    private lateinit var webView: WebView
    private lateinit var etUrl: EditText
    private lateinit var tvBanner: TextView
    private lateinit var repo: FirebaseSyncRepository

    private var activeDomain: String? = null
    private var activeStartedMs: Long = System.currentTimeMillis()
    private var cachedLimits: List<WebsiteLimitRule> = emptyList()

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_focus_browser)

        repo = FirebaseSyncRepository(applicationContext)
        webView = findViewById(R.id.focusWebView)
        etUrl = findViewById(R.id.etBrowserUrl)
        tvBanner = findViewById(R.id.tvBrowserBanner)
        val btnGo = findViewById<Button>(R.id.btnGoUrl)

        webView.settings.javaScriptEnabled = true
        webView.settings.domStorageEnabled = true

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val urlStr = request?.url?.toString() ?: return false
                handleNavigationTo(urlStr)
                return true
            }
        }

        btnGo.setOnClickListener {
            val raw = etUrl.text.toString().trim()
            if (raw.isNotBlank()) {
                val normalized = if (raw.startsWith("http://") || raw.startsWith("https://")) raw else "https://$raw"
                handleNavigationTo(normalized)
            }
        }

        lifecycleScope.launch {
            cachedLimits = repo.fetchWebsiteLimits()
            handleNavigationTo("https://github.com")
        }
    }

    private fun handleNavigationTo(urlStr: String) {
        flushActiveDomain()
        val domain = DomainCategorizer.extractHostOnly(urlStr)

        if (domain != null) {
            val rule = cachedLimits.firstOrNull {
                it.enabled && (it.domain == domain || domain.endsWith(".${it.domain}"))
            }
            if (rule != null && rule.usedTodayMin >= rule.dailyLimitMin && rule.strictBlock) {
                showStrictBlockDialog(domain, rule.usedTodayMin, rule.dailyLimitMin)
                return
            }

            activeDomain = domain
            activeStartedMs = System.currentTimeMillis()
            val cat = DomainCategorizer.categorize(domain)
            tvBanner.text = "Tracking: $domain [$cat] · ANDROID_FOCUS_BROWSER (MEASURED)"

            if (DomainCategorizer.isDistracting(domain) || rule != null) {
                lifecycleScope.launch {
                    val intResp = repo.triggerDistractionIntervention(domain)
                    if (intResp?.optBoolean("blocked", false) == true) {
                        showStrictBlockDialog(domain, rule?.usedTodayMin ?: 0, rule?.dailyLimitMin ?: 0)
                    } else if (intResp?.optBoolean("intervene", false) == true) {
                        val task = intResp.optJSONObject("recommendedTask")?.optString("title") ?: "Review pending tasks"
                        tvBanner.text = "FocusTrace Reminder: Finish '$task' before browsing $domain"
                    }
                }
            }
        }

        etUrl.setText(urlStr)
        webView.loadUrl(urlStr)
    }

    private fun showStrictBlockDialog(domain: String, usedMin: Int, limitMin: Int) {
        val blockedHtml = """
            <html><body style="background:#080B12;color:#F9FAFB;font-family:sans-serif;padding:28px;">
            <h2 style="color:#FCA5A5;">$domain Blocked by FocusTrace</h2>
            <p>Daily limit reached ($usedMin / $limitMin min). Finish your prioritized tasks first.</p>
            </body></html>
        """.trimIndent()
        webView.loadData(blockedHtml, "text/html", "UTF-8")

        AlertDialog.Builder(this)
            .setTitle("Website Limit Enforced")
            .setMessage("$domain is paused under Strict Mode ($usedMin/${limitMin}m used today).")
            .setPositiveButton("Back to Tasks") { _, _ -> finish() }
            .setCancelable(false)
            .show()
    }

    private fun flushActiveDomain() {
        val dom = activeDomain ?: return
        val elapsedSec = ((System.currentTimeMillis() - activeStartedMs) / 1000L).toInt()
        if (elapsedSec >= 3) {
            lifecycleScope.launch {
                repo.recordWebsiteVisit(
                    domain = dom,
                    durationSec = elapsedSec,
                    trackingSource = "ANDROID_FOCUS_BROWSER",
                    confidence = "MEASURED"
                )
            }
        }
    }

    override fun onPause() {
        flushActiveDomain()
        activeStartedMs = System.currentTimeMillis()
        super.onPause()
    }

    override fun onDestroy() {
        flushActiveDomain()
        super.onDestroy()
    }
}
