package com.focustrace

import java.net.URI

/**
 * Domain-only URL normalizer and auto-categorizer matching FocusTrace's 5 website categories.
 * Privacy guarantee: never retains full paths, query parameters, or fragments.
 */
object DomainCategorizer {
    private val productiveDomains = setOf(
        "github.com", "gitlab.com", "stackoverflow.com", "docs.python.org",
        "developer.mozilla.org", "leetcode.com", "coursera.org", "arxiv.org",
        "scholar.google.com", "kaggle.com", "w3schools.com", "wikipedia.org"
    )

    private val socialDomains = setOf(
        "facebook.com", "fb.com", "instagram.com", "tiktok.com",
        "twitter.com", "x.com", "reddit.com", "threads.net", "discord.com"
    )

    private val entertainmentDomains = setOf(
        "youtube.com", "youtu.be", "netflix.com", "twitch.tv",
        "spotify.com", "9gag.com", "crunchyroll.com", "hotstar.com"
    )

    private val productivityDomains = setOf(
        "notion.so", "docs.google.com", "drive.google.com", "figma.com",
        "chatgpt.com", "gemini.google.com", "claude.ai", "calendar.google.com"
    )

    fun extractHostOnly(rawUrlOrText: String?): String? {
        val cleaned = rawUrlOrText?.trim()?.lowercase() ?: return null
        if (cleaned.isBlank() || cleaned.contains(" ")) return null
        if (cleaned.startsWith("chrome://") || cleaned.startsWith("about:") || cleaned.startsWith("file://")) {
            return null
        }
        return try {
            val withScheme = if (cleaned.startsWith("http://") || cleaned.startsWith("https://")) {
                cleaned
            } else {
                "https://$cleaned"
            }
            val host = URI(withScheme).host ?: return null
            val normalized = host.removePrefix("www.").substringBefore(":")
            if (normalized.contains(".")) normalized else null
        } catch (_: Exception) {
            null
        }
    }

    fun categorize(domain: String): String {
        val d = domain.lowercase()
        return when {
            productiveDomains.any { d == it || d.endsWith(".$it") } -> "productive"
            socialDomains.any { d == it || d.endsWith(".$it") } -> "social_media"
            entertainmentDomains.any { d == it || d.endsWith(".$it") } -> "entertainment"
            productivityDomains.any { d == it || d.endsWith(".$it") } -> "productivity"
            else -> "other"
        }
    }

    fun isDistracting(domain: String): Boolean {
        val cat = categorize(domain)
        return cat == "social_media" || cat == "entertainment"
    }
}
