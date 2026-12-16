import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  applyActionCode,
  browserLocalPersistence,
  browserSessionPersistence,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  inMemoryPersistence,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  verifyPasswordResetCode,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  buildRedirectCancelledFeedback,
  classifyEmailAuthError,
  classifyGoogleSignInFailure,
  collectAuthDiagnostics,
  type AuthDiagnosticReport,
  type AuthUiFeedback,
} from '../utils/authHelpers';

const REDIRECT_PENDING_KEY = 'focustrace_google_redirect_pending';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const firebaseAuth = getAuth(app);
export const firestoreDb = getFirestore(app, firebaseConfig.firestoreDatabaseId);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: firebaseAuth.currentUser?.uid,
      email: firebaseAuth.currentUser?.email,
      emailVerified: firebaseAuth.currentUser?.emailVerified,
      isAnonymous: firebaseAuth.currentUser?.isAnonymous,
      tenantId: firebaseAuth.currentUser?.tenantId,
      providerInfo:
        firebaseAuth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(firestoreDb, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration (Firestore client offline).');
      return false;
    }
    // Permission denied or not-found when unauthenticated confirms server reachability
    return true;
  }
}

void testFirestoreConnection();

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

function isStorageUsable(kind: 'localStorage' | 'sessionStorage'): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const storage = window[kind];
    const probeKey = '__ft_auth_probe__';
    storage.setItem(probeKey, '1');
    storage.removeItem(probeKey);
    return true;
  } catch {
    return false;
  }
}

function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function setRedirectPendingFlag(active: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (active) {
      window.sessionStorage.setItem(REDIRECT_PENDING_KEY, String(Date.now()));
    } else {
      window.sessionStorage.removeItem(REDIRECT_PENDING_KEY);
    }
  } catch {
    // Ignore when sessionStorage is restricted by third-party shields
  }
}

function consumeRedirectPendingFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const val = window.sessionStorage.getItem(REDIRECT_PENDING_KEY);
    if (val) {
      window.sessionStorage.removeItem(REDIRECT_PENDING_KEY);
      return true;
    }
  } catch {
    // Ignore when sessionStorage is restricted
  }
  return false;
}

export function getFirebaseAuthDiagnostics(): AuthDiagnosticReport {
  return collectAuthDiagnostics({
    hostname: typeof window !== 'undefined' ? window.location.hostname : '',
    origin: typeof window !== 'undefined' ? window.location.origin : '',
    authDomain: firebaseAuth.config.authDomain ?? firebaseConfig.authDomain,
    projectId: firebaseConfig.projectId,
    isEmbeddedIframe: isEmbeddedIframe(),
    cookieEnabled: typeof navigator !== 'undefined' ? Boolean(navigator.cookieEnabled) : false,
    localStorageAvailable: isStorageUsable('localStorage'),
    sessionStorageAvailable: isStorageUsable('sessionStorage'),
  });
}

export function logFirebaseAuthDiagnostics(
  phase: string,
  extra?: Record<string, unknown>,
  level: 'info' | 'warn' = 'info'
): void {
  if (!import.meta.env.DEV) return;
  const report = getFirebaseAuthDiagnostics();
  const logger = level === 'warn' ? console.warn : console.info;
  logger(`[FocusTrace Auth][${phase}]`, {
    ...report,
    ...(extra || {}),
  });
}

// Configure persistence gracefully so third-party storage blocks fall back cleanly
const persistenceReadyPromise: Promise<void> = (async () => {
  if (typeof window === 'undefined') return;
  try {
    if (isStorageUsable('localStorage')) {
      await setPersistence(firebaseAuth, browserLocalPersistence);
    } else if (isStorageUsable('sessionStorage')) {
      await setPersistence(firebaseAuth, browserSessionPersistence);
    } else {
      await setPersistence(firebaseAuth, inMemoryPersistence);
    }
  } catch {
    await setPersistence(firebaseAuth, inMemoryPersistence).catch(() => {});
  }
})();

logFirebaseAuthDiagnostics('init');

export type GoogleSignInResult =
  | { status: 'signed_in'; user: User; idToken: string }
  | { status: 'redirecting'; feedback: AuthUiFeedback }
  | { status: 'cancelled'; feedback: AuthUiFeedback }
  | { status: 'error'; feedback: AuthUiFeedback };

export type EmailAuthResult =
  | {
      status: 'signed_in' | 'verification_required';
      user: User;
      idToken: string;
      displayName?: string;
      verificationSent?: boolean;
    }
  | { status: 'error'; feedback: AuthUiFeedback };

export type PasswordResetResult =
  | { status: 'sent'; feedback: AuthUiFeedback }
  | { status: 'error'; feedback: AuthUiFeedback };

export type RedirectResolutionResult =
  | { status: 'signed_in'; user: User; idToken: string }
  | { status: 'redirect_cancelled'; feedback: AuthUiFeedback }
  | { status: 'error'; feedback: AuthUiFeedback }
  | { status: 'none' };

let inFlightSignIn: Promise<GoogleSignInResult> | null = null;

export async function resolveGoogleRedirectSignIn(): Promise<RedirectResolutionResult> {
  await persistenceReadyPromise;
  const redirectWasPending = consumeRedirectPendingFlag();

  try {
    const result = await getRedirectResult(firebaseAuth);
    if (result?.user) {
      const idToken = await result.user.getIdToken();
      logFirebaseAuthDiagnostics('redirect_result_signed_in', { uid: result.user.uid });
      return { status: 'signed_in', user: result.user, idToken };
    }

    if (redirectWasPending) {
      logFirebaseAuthDiagnostics('redirect_result_empty', undefined, 'warn');
      return {
        status: 'redirect_cancelled',
        feedback: buildRedirectCancelledFeedback(isEmbeddedIframe()),
      };
    }

    return { status: 'none' };
  } catch (err) {
    const classified = classifyGoogleSignInFailure(err, {
      elapsedMs: 0,
      hostname: typeof window !== 'undefined' ? window.location.hostname : '',
      authDomain: firebaseAuth.config.authDomain ?? firebaseConfig.authDomain,
      isEmbeddedIframe: isEmbeddedIframe(),
      redirectAlreadyAttempted: true,
    });
    logFirebaseAuthDiagnostics(
      'redirect_result_error',
      { code: classified.code, rawMessage: err instanceof Error ? err.message : String(err) },
      'warn'
    );
    return { status: 'error', feedback: classified.feedback };
  }
}

export async function signInWithGoogleRedirectFallback(
  reasonFeedback?: AuthUiFeedback
): Promise<Exclude<GoogleSignInResult, { status: 'signed_in' | 'cancelled' }>> {
  await persistenceReadyPromise;
  setRedirectPendingFlag(true);
  logFirebaseAuthDiagnostics('redirect_attempt', {
    reason: reasonFeedback?.code || 'manual_redirect',
  });

  try {
    await signInWithRedirect(firebaseAuth, googleProvider);
    return {
      status: 'redirecting',
      feedback: reasonFeedback ?? {
        tone: 'info',
        title: 'Redirecting to Google Sign-In',
        message: 'Completing sign-in via full-page Google authentication…',
        showRedirectOption: false,
      },
    };
  } catch (err) {
    setRedirectPendingFlag(false);
    const classified = classifyGoogleSignInFailure(err, {
      elapsedMs: 0,
      hostname: typeof window !== 'undefined' ? window.location.hostname : '',
      authDomain: firebaseAuth.config.authDomain ?? firebaseConfig.authDomain,
      isEmbeddedIframe: isEmbeddedIframe(),
      redirectAlreadyAttempted: true,
    });
    logFirebaseAuthDiagnostics(
      'redirect_start_error',
      { code: classified.code, rawMessage: err instanceof Error ? err.message : String(err) },
      'warn'
    );
    return { status: 'error', feedback: classified.feedback };
  }
}

export async function signInWithGoogleSmart(): Promise<GoogleSignInResult> {
  if (inFlightSignIn) {
    return inFlightSignIn;
  }

  inFlightSignIn = (async (): Promise<GoogleSignInResult> => {
    await persistenceReadyPromise;
    const startedAt = Date.now();
    logFirebaseAuthDiagnostics('popup_attempt');

    try {
      const credential = await signInWithPopup(firebaseAuth, googleProvider);
      const idToken = await credential.user.getIdToken();
      logFirebaseAuthDiagnostics('popup_signed_in', {
        uid: credential.user.uid,
        elapsedMs: Date.now() - startedAt,
      });
      return { status: 'signed_in', user: credential.user, idToken };
    } catch (err) {
      const elapsedMs = Date.now() - startedAt;
      const classified = classifyGoogleSignInFailure(err, {
        elapsedMs,
        hostname: typeof window !== 'undefined' ? window.location.hostname : '',
        authDomain: firebaseAuth.config.authDomain ?? firebaseConfig.authDomain,
        isEmbeddedIframe: isEmbeddedIframe(),
        redirectAlreadyAttempted: false,
      });

      logFirebaseAuthDiagnostics(
        'popup_error',
        {
          code: classified.code,
          outcome: classified.outcome,
          elapsedMs,
          rawMessage: err instanceof Error ? err.message : String(err),
        },
        'warn'
      );

      if (classified.outcome === 'fallback_redirect') {
        return signInWithGoogleRedirectFallback(classified.feedback);
      }

      return {
        status: classified.outcome,
        feedback: classified.feedback,
      };
    }
  })();

  try {
    return await inFlightSignIn;
  } finally {
    inFlightSignIn = null;
  }
}

export async function signUpWithEmailPassword(
  email: string,
  password: string,
  displayName?: string
): Promise<EmailAuthResult> {
  await persistenceReadyPromise;
  logFirebaseAuthDiagnostics('email_signup_attempt');
  try {
    const credential = await createUserWithEmailAndPassword(firebaseAuth, email.trim(), password);
    const cleanName = displayName?.trim();
    if (cleanName) {
      await updateProfile(credential.user, { displayName: cleanName }).catch(() => {});
    }

    let verificationSent = false;
    try {
      const continueUrl = typeof window !== 'undefined' ? window.location.origin : undefined;
      await sendEmailVerification(
        credential.user,
        continueUrl ? { url: continueUrl, handleCodeInApp: false } : undefined
      );
      verificationSent = true;
    } catch (verifyErr) {
      logFirebaseAuthDiagnostics(
        'email_verification_send_error',
        { rawMessage: verifyErr instanceof Error ? verifyErr.message : String(verifyErr) },
        'warn'
      );
    }

    const idToken = await credential.user.getIdToken(true);
    logFirebaseAuthDiagnostics('email_signup_success', {
      uid: credential.user.uid,
      emailVerified: credential.user.emailVerified,
      verificationSent,
    });
    return {
      status: credential.user.emailVerified ? 'signed_in' : 'verification_required',
      user: credential.user,
      idToken,
      displayName: cleanName || credential.user.displayName || undefined,
      verificationSent,
    };
  } catch (err) {
    const feedback = classifyEmailAuthError(err, 'signup');
    logFirebaseAuthDiagnostics(
      'email_signup_error',
      { code: feedback.code, rawMessage: err instanceof Error ? err.message : String(err) },
      'warn'
    );
    return { status: 'error', feedback };
  }
}

export async function signInWithEmailPassword(
  email: string,
  password: string
): Promise<EmailAuthResult> {
  await persistenceReadyPromise;
  logFirebaseAuthDiagnostics('email_signin_attempt');
  try {
    const credential = await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
    const idToken = await credential.user.getIdToken(true);
    logFirebaseAuthDiagnostics('email_signin_success', {
      uid: credential.user.uid,
      emailVerified: credential.user.emailVerified,
    });
    return {
      status: credential.user.emailVerified ? 'signed_in' : 'verification_required',
      user: credential.user,
      idToken,
      displayName: credential.user.displayName || undefined,
    };
  } catch (err) {
    const feedback = classifyEmailAuthError(err, 'signin');
    logFirebaseAuthDiagnostics(
      'email_signin_error',
      { code: feedback.code, rawMessage: err instanceof Error ? err.message : String(err) },
      'warn'
    );
    return { status: 'error', feedback };
  }
}

export async function sendFirebaseVerificationEmail(user: User): Promise<PasswordResetResult> {
  await persistenceReadyPromise;
  try {
    const continueUrl = typeof window !== 'undefined' ? window.location.origin : undefined;
    await sendEmailVerification(
      user,
      continueUrl ? { url: continueUrl, handleCodeInApp: false } : undefined
    );
    return {
      status: 'sent',
      feedback: {
        tone: 'info',
        title: 'Verification email sent',
        message: `We sent a verification link to ${user.email || 'your email address'}. Open the link in your inbox, then click Check verification status.`,
        suggestion: 'Check your spam or promotions folder if it does not arrive within a minute.',
      },
    };
  } catch (err) {
    return { status: 'error', feedback: classifyEmailAuthError(err, 'signup') };
  }
}

export async function reloadFirebaseVerificationStatus(user: User): Promise<{
  emailVerified: boolean;
  idToken?: string;
}> {
  await reload(user);
  if (user.emailVerified) {
    const idToken = await user.getIdToken(true);
    return { emailVerified: true, idToken };
  }
  return { emailVerified: false };
}

export async function applyEmailActionOobCode(oobCode: string): Promise<{ ok: boolean; feedback: AuthUiFeedback }> {
  await persistenceReadyPromise;
  try {
    await applyActionCode(firebaseAuth, oobCode);
    if (firebaseAuth.currentUser) {
      await reload(firebaseAuth.currentUser);
    }
    return {
      ok: true,
      feedback: {
        tone: 'info',
        title: 'Email verified',
        message: 'Your FocusTrace email address has been verified successfully. You can now sign in and access your workspace.',
      },
    };
  } catch (err) {
    return { ok: false, feedback: classifyEmailAuthError(err, 'signup') };
  }
}

export async function verifyResetPasswordCode(
  oobCode: string
): Promise<{ valid: boolean; email?: string; feedback?: AuthUiFeedback }> {
  await persistenceReadyPromise;
  try {
    const email = await verifyPasswordResetCode(firebaseAuth, oobCode);
    return { valid: true, email };
  } catch (err) {
    return { valid: false, feedback: classifyEmailAuthError(err, 'reset') };
  }
}

export async function completeResetPasswordWithCode(
  oobCode: string,
  newPassword: string
): Promise<{ ok: boolean; feedback: AuthUiFeedback }> {
  await persistenceReadyPromise;
  try {
    await confirmPasswordReset(firebaseAuth, oobCode, newPassword);
    return {
      ok: true,
      feedback: {
        tone: 'info',
        title: 'Password updated',
        message: 'Your password has been reset successfully. Sign in with your new password.',
      },
    };
  } catch (err) {
    return { ok: false, feedback: classifyEmailAuthError(err, 'reset') };
  }
}

export async function sendFirebasePasswordReset(email: string): Promise<PasswordResetResult> {
  await persistenceReadyPromise;
  logFirebaseAuthDiagnostics('password_reset_attempt');
  try {
    await sendPasswordResetEmail(firebaseAuth, email.trim());
    return {
      status: 'sent',
      feedback: {
        tone: 'info',
        title: 'Password reset email sent',
        message: `Check ${email.trim()} for your Firebase password reset link.`,
        suggestion: 'If it does not appear within a minute, check your spam folder.',
      },
    };
  } catch (err) {
    const feedback = classifyEmailAuthError(err, 'reset');
    logFirebaseAuthDiagnostics(
      'password_reset_error',
      { code: feedback.code, rawMessage: err instanceof Error ? err.message : String(err) },
      'warn'
    );
    return { status: 'error', feedback };
  }
}

export async function signOutFirebase(): Promise<void> {
  setRedirectPendingFlag(false);
  await signOut(firebaseAuth);
}
