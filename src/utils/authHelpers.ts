export type AuthFeedbackTone = 'info' | 'warning';

export interface AuthUiFeedback {
  tone: AuthFeedbackTone;
  title: string;
  message: string;
  suggestion?: string;
  showRedirectOption?: boolean;
  code?: string;
}

export type SignInFailureOutcome = 'fallback_redirect' | 'cancelled' | 'error';

export interface ClassifiedSignInFailure {
  code: string;
  outcome: SignInFailureOutcome;
  feedback: AuthUiFeedback;
}

export interface AuthDiagnosticInput {
  hostname: string;
  origin: string;
  authDomain: string | undefined;
  projectId: string | undefined;
  isEmbeddedIframe: boolean;
  cookieEnabled: boolean;
  localStorageAvailable: boolean;
  sessionStorageAvailable: boolean;
  userAgent?: string;
}

export interface AuthDiagnosticReport {
  hostname: string;
  origin: string;
  authDomain: string;
  projectId: string;
  isEmbeddedIframe: boolean;
  cookieEnabled: boolean;
  localStorageAvailable: boolean;
  sessionStorageAvailable: boolean;
  potentialIssues: string[];
  timestamp: string;
}

const UNEXPECTED_POPUP_CLOSE_THRESHOLD_MS = 1500;

export function extractFirebaseErrorCode(error: unknown): string {
  if (error && typeof error === 'object') {
    const record = error as { code?: unknown; message?: unknown };
    if (typeof record.code === 'string' && record.code.trim().length > 0) {
      return record.code.trim();
    }
    if (typeof record.message === 'string') {
      const match = record.message.match(/\b(auth\/[a-z0-9-]+)\b/i);
      if (match) return match[1].toLowerCase();
    }
  }
  if (typeof error === 'string') {
    const match = error.match(/\b(auth\/[a-z0-9-]+)\b/i);
    if (match) return match[1].toLowerCase();
  }
  return 'auth/unknown';
}

export function classifyGoogleSignInFailure(
  error: unknown,
  options: {
    elapsedMs: number;
    hostname: string;
    authDomain?: string;
    isEmbeddedIframe?: boolean;
    redirectAlreadyAttempted?: boolean;
  }
): ClassifiedSignInFailure {
  const code = extractFirebaseErrorCode(error);
  const {
    elapsedMs,
    hostname,
    authDomain = 'configured Firebase authDomain',
    isEmbeddedIframe = false,
    redirectAlreadyAttempted = false,
  } = options;

  if (code === 'auth/unauthorized-domain') {
    return {
      code,
      outcome: 'error',
      feedback: {
        tone: 'warning',
        title: 'Domain authorization needed',
        message: `Google sign-in is not currently authorized for "${hostname || 'this host'}".`,
        suggestion: `Add "${hostname || 'this host'}" under Firebase Authentication → Settings → Authorized domains (current authDomain: ${authDomain}), or sign in with Email & Password.`,
        showRedirectOption: false,
        code,
      },
    };
  }

  if (code === 'auth/popup-blocked') {
    if (!redirectAlreadyAttempted) {
      return {
        code,
        outcome: 'fallback_redirect',
        feedback: {
          tone: 'info',
          title: 'Switching to full-page Google sign-in',
          message: 'Your browser blocked the sign-in popup window. Redirecting you to Google Sign-In instead…',
          showRedirectOption: false,
          code,
        },
      };
    }

    return {
      code,
      outcome: 'error',
      feedback: {
        tone: 'info',
        title: 'Popups are blocked in this browser',
        message: 'Your browser prevented the Google sign-in window from opening.',
        suggestion: 'Allow popups for this site or try full-page redirect sign-in below.',
        showRedirectOption: true,
        code,
      },
    };
  }

  if (code === 'auth/popup-closed-by-user') {
    const closedUnexpectedlyFast = elapsedMs >= 0 && elapsedMs < UNEXPECTED_POPUP_CLOSE_THRESHOLD_MS;

    if (closedUnexpectedlyFast && !redirectAlreadyAttempted) {
      return {
        code,
        outcome: 'fallback_redirect',
        feedback: {
          tone: 'info',
          title: 'Switching to redirect sign-in',
          message:
            'The sign-in popup closed automatically before Google could finish loading. Switching to full-page redirect sign-in…',
          showRedirectOption: false,
          code,
        },
      };
    }

    return {
      code,
      outcome: 'cancelled',
      feedback: {
        tone: 'info',
        title: 'Sign-in was cancelled',
        message: 'The Google sign-in window closed before finishing.',
        suggestion: isEmbeddedIframe
          ? 'If a browser shield or iframe policy closed the popup automatically, try full-page redirect sign-in or Email & Password.'
          : 'Click Sign in with Google to try again, or use full-page redirect sign-in if popups are restricted.',
        showRedirectOption: true,
        code,
      },
    };
  }

  if (code === 'auth/cancelled-popup-request') {
    return {
      code,
      outcome: 'cancelled',
      feedback: {
        tone: 'info',
        title: 'Previous sign-in request replaced',
        message: 'Another Google sign-in prompt was already open or closing.',
        suggestion: 'Your sign-in button is ready—click Sign in with Google once more.',
        showRedirectOption: true,
        code,
      },
    };
  }

  if (
    code === 'auth/operation-not-supported-in-this-environment' ||
    code === 'auth/web-storage-unsupported' ||
    code === 'auth/internal-error'
  ) {
    if (!redirectAlreadyAttempted && code !== 'auth/web-storage-unsupported') {
      return {
        code,
        outcome: 'fallback_redirect',
        feedback: {
          tone: 'info',
          title: 'Trying redirect sign-in',
          message: 'The popup sign-in window could not initialize cleanly. Switching to full-page redirect sign-in…',
          showRedirectOption: false,
          code,
        },
      };
    }

    return {
      code,
      outcome: 'warning' === 'warning' ? 'error' : 'error',
      feedback: {
        tone: 'warning',
        title: 'Browser storage or privacy shield restriction',
        message:
          'Your browser privacy settings or third-party cookie restrictions prevented Firebase from completing popup sign-in.',
        suggestion:
          'Allow third-party cookies/storage for Google & Firebase auth, try redirect sign-in, or open FocusTrace outside the embedded frame.',
        showRedirectOption: !redirectAlreadyAttempted,
        code,
      },
    };
  }

  if (code === 'auth/network-request-failed') {
    return {
      code,
      outcome: 'error',
      feedback: {
        tone: 'warning',
        title: 'Unable to reach Google sign-in',
        message: 'A network interruption or content blocker prevented connecting to Google authentication.',
        suggestion: 'Check your internet connection or privacy extensions and try again.',
        showRedirectOption: true,
        code,
      },
    };
  }

  if (code === 'auth/user-disabled') {
    return {
      code,
      outcome: 'error',
      feedback: {
        tone: 'warning',
        title: 'Account unavailable',
        message: 'This Google account has been disabled for this workspace.',
        suggestion: 'Try signing in with another Google account.',
        showRedirectOption: false,
        code,
      },
    };
  }

  return {
    code,
    outcome: 'error',
    feedback: {
      tone: 'info',
      title: 'Could not complete Google sign-in',
      message: 'Google sign-in did not finish cleanly this time.',
      suggestion: 'You can retry Sign in with Google, switch to redirect sign-in, or sign in with Email & Password.',
      showRedirectOption: !redirectAlreadyAttempted,
      code,
    },
  };
}

export function classifyEmailAuthError(
  error: unknown,
  action: 'signin' | 'signup' | 'reset'
): AuthUiFeedback {
  const code = extractFirebaseErrorCode(error);

  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return {
      tone: 'warning',
      title: 'Check your email or password',
      message: 'The email address or password did not match an active FocusTrace account.',
      suggestion: 'Double-check your credentials, create a new account, or use Forgot password to reset.',
      code,
    };
  }

  if (code === 'auth/email-already-in-use') {
    return {
      tone: 'info',
      title: 'Account already exists',
      message: 'An account with this email address is already registered.',
      suggestion: 'Switch to Sign In or use Forgot password if you need to reset your password.',
      code,
    };
  }

  if (code === 'auth/weak-password') {
    return {
      tone: 'warning',
      title: 'Choose a stronger password',
      message: 'FocusTrace requires at least 12 characters with uppercase, lowercase, a number, and a special character.',
      suggestion: 'Follow all 5 password checklist rules below.',
      code,
    };
  }

  if (code === 'auth/invalid-email') {
    return {
      tone: 'warning',
      title: 'Invalid email format',
      message: 'Please enter a valid email address (for example, name@example.com).',
      code,
    };
  }

  if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') {
    return {
      tone: 'warning',
      title: 'Verification or reset link expired',
      message: 'This email action link has expired or has already been used.',
      suggestion: 'Request a fresh verification or password reset email and use the newest link.',
      code,
    };
  }

  if (code === 'auth/too-many-requests') {
    return {
      tone: 'warning',
      title: 'Too many recent attempts',
      message: 'Sign-in is temporarily rate-limited to protect your account.',
      suggestion: 'Wait a minute and try again, or reset your password.',
      code,
    };
  }

  if (code === 'auth/operation-not-allowed') {
    return {
      tone: 'warning',
      title: 'Email/Password sign-in not enabled yet',
      message: 'The Email/Password authentication provider is currently disabled in your Firebase project.',
      suggestion: 'Enable Email/Password in Firebase Console → Authentication → Sign-in method, or sign in with Google.',
      code,
    };
  }

  if (code === 'auth/network-request-failed') {
    return {
      tone: 'warning',
      title: 'Network interruption',
      message: 'Could not reach Firebase Authentication right now.',
      suggestion: 'Verify your connection and try again.',
      code,
    };
  }

  const verb = action === 'signup' ? 'create your account' : action === 'reset' ? 'send the reset email' : 'sign in';
  return {
    tone: 'warning',
    title: 'Authentication did not complete',
    message: `Unable to ${verb} right now.`,
    suggestion: 'Please verify your email and try again.',
    code,
  };
}

export interface PasswordStrengthResult {
  valid: boolean;
  score: number; // 0..5
  label: 'Weak' | 'Fair' | 'Strong' | 'Very Strong';
  checks: {
    minLength: boolean;
    uppercase: boolean;
    lowercase: boolean;
    number: boolean;
    special: boolean;
  };
  errors: string[];
}

export function validateStrongPassword(password: string): PasswordStrengthResult {
  const checks = {
    minLength: password.length >= 12,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    number: /[0-9]/.test(password),
    special: /[^A-Za-z0-9]/.test(password),
  };

  const errors: string[] = [];
  if (!checks.minLength) errors.push('At least 12 characters');
  if (!checks.uppercase) errors.push('At least 1 uppercase letter');
  if (!checks.lowercase) errors.push('At least 1 lowercase letter');
  if (!checks.number) errors.push('At least 1 number');
  if (!checks.special) errors.push('At least 1 special character (!@#$%^&*)');

  const score = Object.values(checks).filter(Boolean).length;
  const label: PasswordStrengthResult['label'] =
    score <= 2 ? 'Weak' : score <= 4 ? 'Fair' : password.length >= 16 ? 'Very Strong' : 'Strong';

  return {
    valid: errors.length === 0,
    score,
    label,
    checks,
    errors,
  };
}

export function buildRedirectCancelledFeedback(isEmbeddedIframe: boolean): AuthUiFeedback {
  return {
    tone: 'info',
    title: 'Redirect sign-in did not complete',
    message: 'Google returned without an active session.',
    suggestion: isEmbeddedIframe
      ? 'Third-party storage blocking in an embedded preview iframe can prevent redirect state from persisting. Try opening the app in a dedicated tab or sign in with Email & Password.'
      : 'Click Sign in with Google to try again.',
    showRedirectOption: false,
    code: 'auth/redirect-empty',
  };
}

export function collectAuthDiagnostics(input: AuthDiagnosticInput): AuthDiagnosticReport {
  const potentialIssues: string[] = [];
  const authDomain = input.authDomain || '(missing authDomain)';
  const projectId = input.projectId || '(missing projectId)';

  if (!input.cookieEnabled) {
    potentialIssues.push('Browser cookies are disabled (`navigator.cookieEnabled === false`); Firebase auth state may fail.');
  }
  if (!input.localStorageAvailable) {
    potentialIssues.push('localStorage is unavailable or blocked; Firebase session persistence cannot be stored.');
  }
  if (!input.sessionStorageAvailable) {
    potentialIssues.push('sessionStorage is unavailable or blocked; redirect OAuth state may not survive navigation.');
  }
  if (input.isEmbeddedIframe) {
    potentialIssues.push(
      'App is running inside an iframe; strict third-party cookie/storage shields or X-Frame policies may block popups or redirect handoffs.'
    );
  }
  if (
    input.hostname &&
    input.authDomain &&
    input.hostname !== 'localhost' &&
    input.hostname !== '127.0.0.1' &&
    input.hostname !== input.authDomain &&
    !input.hostname.endsWith('.firebaseapp.com') &&
    !input.hostname.endsWith('.web.app')
  ) {
    potentialIssues.push(
      `Host "${input.hostname}" differs from authDomain "${input.authDomain}"; ensure "${input.hostname}" is added to Firebase Authorized Domains.`
    );
  }

  return {
    hostname: input.hostname,
    origin: input.origin,
    authDomain,
    projectId,
    isEmbeddedIframe: input.isEmbeddedIframe,
    cookieEnabled: input.cookieEnabled,
    localStorageAvailable: input.localStorageAvailable,
    sessionStorageAvailable: input.sessionStorageAvailable,
    potentialIssues,
    timestamp: new Date().toISOString(),
  };
}
