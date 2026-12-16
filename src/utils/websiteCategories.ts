import type { WebsiteCategorySlug } from '../types/focustrace';

export const WEBSITE_CATEGORY_SLUGS: readonly WebsiteCategorySlug[] = [
  'productive',
  'social_media',
  'entertainment',
  'productivity',
  'other',
] as const;

export const WEBSITE_CATEGORY_LABELS: Record<WebsiteCategorySlug, string> = {
  productive: 'Productive',
  social_media: 'Social Media',
  entertainment: 'Entertainment',
  productivity: 'Productivity',
  other: 'Other',
};

const PRODUCTIVE_DOMAINS = new Set([
  'github.com',
  'gitlab.com',
  'bitbucket.org',
  'stackoverflow.com',
  'stackexchange.com',
  'docs.python.org',
  'developer.mozilla.org',
  'leetcode.com',
  'coursera.org',
  'edx.org',
  'udemy.com',
  'khanacademy.org',
  'arxiv.org',
  'scholar.google.com',
  'w3schools.com',
  'geeksforgeeks.org',
  'kaggle.com',
  'hackerrank.com',
  'codeforces.com',
  'npmjs.com',
  'pypi.org',
  'firebase.google.com',
  'console.firebase.google.com',
  'react.dev',
  'typescriptlang.org',
  'wikipedia.org',
]);

const SOCIAL_MEDIA_DOMAINS = new Set([
  'facebook.com',
  'fb.com',
  'instagram.com',
  'tiktok.com',
  'twitter.com',
  'x.com',
  'reddit.com',
  'linkedin.com',
  'snapchat.com',
  'threads.net',
  'pinterest.com',
  'tumblr.com',
  'discord.com',
]);

const ENTERTAINMENT_DOMAINS = new Set([
  'youtube.com',
  'youtu.be',
  'netflix.com',
  'twitch.tv',
  'spotify.com',
  'disneyplus.com',
  'primevideo.com',
  'hulu.com',
  '9gag.com',
  'crunchyroll.com',
  'steampowered.com',
  'imdb.com',
  'hotstar.com',
]);

const PRODUCTIVITY_DOMAINS = new Set([
  'notion.so',
  'docs.google.com',
  'drive.google.com',
  'sheets.google.com',
  'slides.google.com',
  'calendar.google.com',
  'mail.google.com',
  'figma.com',
  'slack.com',
  'trello.com',
  'linear.app',
  'asana.com',
  'jira.atlassian.com',
  'chatgpt.com',
  'chat.openai.com',
  'gemini.google.com',
  'claude.ai',
  'aistudio.google.com',
  'miro.com',
]);

const SITE_NAME_MAP: Record<string, string> = {
  'github.com': 'GitHub',
  'stackoverflow.com': 'Stack Overflow',
  'docs.python.org': 'Python Docs',
  'developer.mozilla.org': 'MDN Web Docs',
  'leetcode.com': 'LeetCode',
  'youtube.com': 'YouTube',
  'facebook.com': 'Facebook',
  'instagram.com': 'Instagram',
  'twitter.com': 'Twitter / X',
  'x.com': 'X',
  'reddit.com': 'Reddit',
  'tiktok.com': 'TikTok',
  'netflix.com': 'Netflix',
  'twitch.tv': 'Twitch',
  'notion.so': 'Notion',
  'docs.google.com': 'Google Docs',
  'figma.com': 'Figma',
  'gemini.google.com': 'Google Gemini',
  'claude.ai': 'Claude',
};

export function normalizeDomain(rawInput: string): string {
  const trimmed = rawInput.trim().toLowerCase();
  if (!trimmed) return '';
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const url = new URL(withProto);
    return url.hostname.replace(/^www\./, '').split(':')[0];
  } catch {
    return trimmed
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .split('/')[0]
      .split('?')[0]
      .split(':')[0];
  }
}

function matchesDomainSet(host: string, set: Set<string>): boolean {
  if (set.has(host)) return true;
  for (const candidate of set) {
    if (host.endsWith(`.${candidate}`)) return true;
  }
  return false;
}

export function categorizeDomain(rawDomain: string): WebsiteCategorySlug {
  const host = normalizeDomain(rawDomain);
  if (!host) return 'other';
  if (matchesDomainSet(host, PRODUCTIVE_DOMAINS)) return 'productive';
  if (matchesDomainSet(host, SOCIAL_MEDIA_DOMAINS)) return 'social_media';
  if (matchesDomainSet(host, ENTERTAINMENT_DOMAINS)) return 'entertainment';
  if (matchesDomainSet(host, PRODUCTIVITY_DOMAINS)) return 'productivity';
  if (host.includes('docs.') || host.includes('learn.') || host.includes('edu')) return 'productive';
  return 'other';
}

export function isDistractingWebsiteCategory(slug: string): boolean {
  return slug === 'social_media' || slug === 'entertainment';
}

export function normalizeWebsiteCategorySlug(slug: string | null | undefined, domain?: string): WebsiteCategorySlug {
  if (slug === 'productive' || slug === 'social_media' || slug === 'entertainment' || slug === 'productivity' || slug === 'other') {
    return slug;
  }
  if (slug === 'communication') return 'social_media';
  if (slug === 'utility') return 'productivity';
  return domain ? categorizeDomain(domain) : 'other';
}

export function inferSiteName(rawDomain: string): string {
  const host = normalizeDomain(rawDomain);
  if (!host) return 'Unknown Site';
  if (SITE_NAME_MAP[host]) return SITE_NAME_MAP[host];
  const base = host.split('.')[0] || host;
  return base.charAt(0).toUpperCase() + base.slice(1);
}
