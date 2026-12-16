import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRedirectCancelledFeedback,
  classifyEmailAuthError,
  classifyGoogleSignInFailure,
  collectAuthDiagnostics,
  extractFirebaseErrorCode,
} from './authHelpers';

test('extractFirebaseErrorCode parses FirebaseError code or message fallback', () => {
  assert.equal(extractFirebaseErrorCode({ code: 'auth/popup-blocked' }), 'auth/popup-blocked');
  assert.equal(
    extractFirebaseErrorCode(new Error('Firebase: Error (auth/unauthorized-domain).')),
    'auth/unauthorized-domain'
  );
  assert.equal(extractFirebaseErrorCode(new Error('Unexpected network hiccup')), 'auth/unknown');
});

test('popup-blocked triggers redirect fallback with calm message instead of raw code', () => {
  const result = classifyGoogleSignInFailure(
    { code: 'auth/popup-blocked', message: 'Firebase: Error (auth/popup-blocked).' },
    {
      elapsedMs: 120,
      hostname: 'ais-dev-demo.run.app',
      authDomain: 'neural-circlet-6drm3.firebaseapp.com',
    }
  );

  assert.equal(result.outcome, 'fallback_redirect');
  assert.equal(result.feedback.tone, 'info');
  assert.equal(result.feedback.message.includes('auth/popup-blocked'), false);
});

test('popup-closed-by-user falls back to redirect on immediate unexpected close, and cancels calmly on manual close', () => {
  const unexpectedClose = classifyGoogleSignInFailure(
    { code: 'auth/popup-closed-by-user' },
    {
      elapsedMs: 320,
      hostname: 'localhost',
      authDomain: 'neural-circlet-6drm3.firebaseapp.com',
      redirectAlreadyAttempted: false,
    }
  );
  assert.equal(unexpectedClose.outcome, 'fallback_redirect');

  const manualClose = classifyGoogleSignInFailure(
    { code: 'auth/popup-closed-by-user' },
    {
      elapsedMs: 4200,
      hostname: 'localhost',
      authDomain: 'neural-circlet-6drm3.firebaseapp.com',
      redirectAlreadyAttempted: false,
    }
  );
  assert.equal(manualClose.outcome, 'cancelled');
  assert.equal(manualClose.feedback.showRedirectOption, true);
  assert.equal(manualClose.feedback.message.includes('auth/'), false);
});

test('cancelled-popup-request and unauthorized-domain return non-alarming structured feedback without redirect loop', () => {
  const superseded = classifyGoogleSignInFailure(
    { code: 'auth/cancelled-popup-request' },
    { elapsedMs: 50, hostname: 'localhost' }
  );
  assert.equal(superseded.outcome, 'cancelled');
  assert.equal(superseded.feedback.showRedirectOption, true);

  const unauthDomain = classifyGoogleSignInFailure(
    { code: 'auth/unauthorized-domain' },
    {
      elapsedMs: 90,
      hostname: 'preview.example.run.app',
      authDomain: 'neural-circlet-6drm3.firebaseapp.com',
    }
  );
  assert.equal(unauthDomain.outcome, 'error');
  assert.equal(unauthDomain.feedback.showRedirectOption, false);
  assert.match(unauthDomain.feedback.message, /preview\.example\.run\.app/);
  assert.match(unauthDomain.feedback.suggestion || '', /neural-circlet-6drm3\.firebaseapp\.com/);
});

test('collectAuthDiagnostics highlights iframe, storage blocks, and cross-domain authDomain mismatches', () => {
  const report = collectAuthDiagnostics({
    hostname: 'ais-dev-jjn5qyebvv3n64t5utyawc-467680379788.asia-east1.run.app',
    origin: 'https://ais-dev-jjn5qyebvv3n64t5utyawc-467680379788.asia-east1.run.app',
    authDomain: 'neural-circlet-6drm3.firebaseapp.com',
    projectId: 'neural-circlet-6drm3',
    isEmbeddedIframe: true,
    cookieEnabled: true,
    localStorageAvailable: true,
    sessionStorageAvailable: false,
  });

  assert.equal(report.isEmbeddedIframe, true);
  assert.equal(report.sessionStorageAvailable, false);
  assert.ok(report.potentialIssues.some((msg) => /sessionStorage/i.test(msg)));
  assert.ok(report.potentialIssues.some((msg) => /iframe/i.test(msg)));
  assert.ok(report.potentialIssues.some((msg) => /Authorized Domains/i.test(msg)));

  const redirectNotice = buildRedirectCancelledFeedback(true);
  assert.equal(redirectNotice.tone, 'info');
  assert.match(redirectNotice.suggestion || '', /iframe/i);
});

test('classifyEmailAuthError maps common Firebase email/password error codes to helpful feedback', () => {
  const invalidCred = classifyEmailAuthError({ code: 'auth/invalid-credential' }, 'signin');
  assert.equal(invalidCred.code, 'auth/invalid-credential');
  assert.match(invalidCred.title, /email or password/i);
  assert.equal(invalidCred.message.includes('auth/'), false);

  const inUse = classifyEmailAuthError({ code: 'auth/email-already-in-use' }, 'signup');
  assert.equal(inUse.code, 'auth/email-already-in-use');
  assert.match(inUse.title, /already exists/i);

  const weak = classifyEmailAuthError({ code: 'auth/weak-password' }, 'signup');
  assert.equal(weak.code, 'auth/weak-password');
  assert.match(weak.message, /12 characters/i);

  const invalidEmail = classifyEmailAuthError({ code: 'auth/invalid-email' }, 'reset');
  assert.equal(invalidEmail.code, 'auth/invalid-email');
  assert.match(invalidEmail.title, /Invalid email/i);

  const tooMany = classifyEmailAuthError({ code: 'auth/too-many-requests' }, 'signin');
  assert.equal(tooMany.code, 'auth/too-many-requests');
  assert.match(tooMany.title, /Too many/i);

  const notAllowed = classifyEmailAuthError({ code: 'auth/operation-not-allowed' }, 'signup');
  assert.equal(notAllowed.code, 'auth/operation-not-allowed');
  assert.match(notAllowed.suggestion || '', /Firebase Console/i);
});


