# FocusTrace — Firebase Authentication Setup

FocusTrace uses **Firebase Authentication (Google Sign-In)** on the client and **Firebase Admin SDK (`verifyIdToken`)** on the Express backend.

## 1. Configuration File (`/firebase-applet-config.json`)
Firebase web configuration is stored in `/firebase-applet-config.json` (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`) and read safely by `src/services/firebase.ts` on the client and `server/auth.ts` (`{ projectId }`) on the server.

## 2. Enable Google Sign-In Provider
In the Firebase Console for project `neural-circlet-6drm3`:
1. Go to **Authentication -> Sign-in method**.
2. Enable **Google** and set a project support email.
3. Under **Authentication -> Settings -> Authorized domains**, verify `localhost` and your hosted Cloud Run / deployment domain are listed.

## 3. Admin Role Provisioning
- The initial administrator email defaults to `gupinath.eh@gmail.com` (configurable via `INITIAL_ADMIN_EMAIL` environment variable).
- When `gupinath.eh@gmail.com` authenticates with a verified Firebase ID token, `server/auth.ts` assigns `role: "ADMIN"`.
- Additional admins can be promoted from the **Admin Panel** via `PATCH /api/admin/users/:id`.
