# FocusTrace Firebase Authentication & Firestore Integration

## Project Identifiers
- **Firebase Project ID**: `neural-circlet-6drm3`
- **Firestore Database ID**: `ai-studio-51a0caa3-a942-468d-9603-f1b6ef6e856d`
- **Auth Domain**: `neural-circlet-6drm3.firebaseapp.com`

## Authentication Features Implemented (`src/services/firebase.ts`, `src/App.tsx`, `server/auth.ts`)
1. **Google Sign-In**: Uses `signInWithPopup` with automatic detection of popup-block/iframe/cancellation and fallback to `signInWithRedirect` + `getRedirectResult`, plus clear user-friendly feedback (`src/utils/authHelpers.ts`).
2. **Email/Password Registration & Verification**: Enforces 12+ character strong passwords (uppercase, lowercase, digit, symbol), confirm-password validation, sends `sendEmailVerification()`, and blocks unverified workspace access on both client and server (`403 EMAIL_NOT_VERIFIED` for non-preview Firebase accounts).
3. **Password Reset & Email Action Handling**: Supports `?mode=resetPassword&oobCode=...` and `?mode=verifyEmail&oobCode=...` directly inside the landing flow.

## Firestore Rules & Synchronization (`firestore.rules`, `src/services/firestoreSync.ts`)
- User data is strictly isolated under `users/{uid}`, `users/{uid}/profile/{docId}`, `users/{uid}/settings/{docId}`, `users/{uid}/tasks/{taskId}`, `users/{uid}/schedules/{scheduleId}`, `users/{uid}/websiteVisits/{visitId}`, and `users/{uid}/devices/{deviceId}`.
- Rules validate ownership (`request.auth.uid == uid`), verified-email status (`request.auth.token.email_verified == true`), and schema types.
- Validated cleanly via `npx eslint DRAFT_firestore.rules firestore.rules` and `npx tsx --test firestore.rules.test.ts`, and deployed via Firebase RPC.
