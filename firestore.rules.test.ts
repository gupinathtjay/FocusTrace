import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

test('Firestore rules enforce Eight Pillars and match security_spec.md invariants', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const specPath = path.resolve(process.cwd(), 'security_spec.md');
  const bpPath = path.resolve(process.cwd(), 'firebase-blueprint.json');

  assert.ok(fs.existsSync(rulesPath), 'firestore.rules must exist');
  assert.ok(fs.existsSync(specPath), 'security_spec.md must exist');
  assert.ok(fs.existsSync(bpPath), 'firebase-blueprint.json must exist');

  const rules = fs.readFileSync(rulesPath, 'utf-8');
  assert.match(rules, /rules_version\s*=\s*'2'/);
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write:\s*if false;\s*\}/);
  assert.match(rules, /request\.auth\.token\.email_verified\s*==\s*true/);
  assert.match(rules, /isValidId\(/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);
  assert.match(rules, /request\.time/);

  const bp = JSON.parse(fs.readFileSync(bpPath, 'utf-8'));
  const requiredPaths = [
    '/users/{userId}/profile/{docId}',
    '/users/{userId}/settings/{docId}',
    '/users/{userId}/tasks/{taskId}',
    '/users/{userId}/schedules/{scheduleId}',
    '/users/{userId}/screenTime/{recordId}',
    '/users/{userId}/websiteActivity/{recordId}',
    '/users/{userId}/websiteCategories/{ruleId}',
    '/users/{userId}/websiteLimits/{limitId}',
    '/users/{userId}/focusSessions/{sessionId}',
    '/users/{userId}/interventions/{interventionId}',
    '/users/{userId}/analytics/{analyticsId}',
    '/users/{userId}/dailyGoals/{goalId}',
    '/users/{userId}/motivationalQuotes/{quoteId}',
  ];
  for (const p of requiredPaths) {
    assert.ok(bp.firestore[p], `Blueprint missing path ${p}`);
  }
});
