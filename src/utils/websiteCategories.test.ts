import test from 'node:test';
import assert from 'node:assert/strict';
import {
  categorizeDomain,
  inferSiteName,
  isDistractingWebsiteCategory,
  normalizeDomain,
  normalizeWebsiteCategorySlug,
} from './websiteCategories';

test('normalizeDomain extracts clean hostname from full URLs and subdomains', () => {
  assert.equal(normalizeDomain('https://www.YouTube.com/watch?v=123'), 'youtube.com');
  assert.equal(normalizeDomain('HTTP://docs.python.org:443/3/library/'), 'docs.python.org');
  assert.equal(normalizeDomain('  www.facebook.com/feed  '), 'facebook.com');
  assert.equal(normalizeDomain(''), '');
});

test('categorizeDomain classifies domains into all 5 categories deterministically', () => {
  assert.equal(categorizeDomain('github.com'), 'productive');
  assert.equal(categorizeDomain('facebook.com'), 'social_media');
  assert.equal(categorizeDomain('youtube.com'), 'entertainment');
  assert.equal(categorizeDomain('notion.so'), 'productivity');
  assert.equal(categorizeDomain('random-example-site.io'), 'other');
});

test('isDistractingWebsiteCategory and normalizeWebsiteCategorySlug handle legacy and 5-category slugs', () => {
  assert.equal(isDistractingWebsiteCategory('social_media'), true);
  assert.equal(isDistractingWebsiteCategory('entertainment'), true);
  assert.equal(isDistractingWebsiteCategory('productive'), false);
  assert.equal(isDistractingWebsiteCategory('productivity'), false);
  assert.equal(normalizeWebsiteCategorySlug('communication', 'facebook.com'), 'social_media');
  assert.equal(normalizeWebsiteCategorySlug('utility', 'notion.so'), 'productivity');
  assert.equal(normalizeWebsiteCategorySlug(undefined, 'youtube.com'), 'entertainment');
  assert.equal(inferSiteName('stackoverflow.com'), 'Stack Overflow');
});
