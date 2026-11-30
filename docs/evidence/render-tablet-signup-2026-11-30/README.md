# Render-backed tablet signup smoke test — 30 November 2026

## Setup

- Physical device: ATMPC IT-801B, Android 15, connected over USB with internet enabled.
- Code branch: `backend-express-migration`.
- App debug build: `./gradlew :app:assembleDebug` succeeded; the APK was installed with `adb install -r -t`.
- App API base URL: `https://offline-tutor.onrender.com`.
- Server: Express service backed by the new Render PostgreSQL database.

## Procedure and result

1. Opened **New here? Create an account** on the tablet.
2. Entered a disposable `example.com` student identity and submitted the form. The app opened the authenticated Topics screen and displayed a learner code.
3. From a separate client, sent a fresh login request for the same disposable account. The API returned HTTP 200 and a user ID.
4. Called `/auth/profile` with the returned token. The API returned HTTP 200 with the matching test email, `student` role and learner code.

This verifies creation and read-back of a new account through the deployed service. The test credentials and token are not stored in the repository. It does not verify imported users, teacher/admin sign-in, full record sync, lesson updates or offline reconnect behaviour.
