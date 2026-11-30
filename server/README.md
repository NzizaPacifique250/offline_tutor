# Clevo API (Express + PostgreSQL)

The connected tablet and teacher portal use this API. All study tasks remain on the tablet and work without a network.

## Local setup

1. Create an empty PostgreSQL database and set `DATABASE_URL` (see `.env.example`).
2. Run `npm ci`, `npm run migrate`, then `npm start` in `server/`.
3. Set `CLEVO_API_URL` in `admin/.env.local` to the reachable API URL.
4. Set `API_BASE_URL` in `app/src/sync/config.ts` to the reachable HTTPS API URL before building a connected tablet APK. The emulator default is `http://10.0.2.2:3001`; it is not a deployment URL.

## Existing data

Run `npm run import` only after the schema exists in a **new, empty** target database. It requires `SOURCE_DATABASE_URL` and `DATABASE_URL`. The script checks every target table is empty, then copies users (including existing bcrypt password hashes), their UUIDs and roles, device IDs, learner records, study events, inaccurate-response flags, classes, and lesson releases in one target transaction. It prints row counts without names or passwords. After cutover, users sign in again; existing password hashes are verified and replaced with scrypt hashes on successful sign-in. Accounts without a password hash require an administrator password reset.

Do not put database URLs or exports in the repository. Take a source backup and compare per-table counts before pointing tablets or the portal at the new API. Existing tokens from the old service cannot be reused.

## Verification

`npm test` uses PGlite to exercise sign-in, duplicate-safe sync, and ownership checks. The tablet and portal must also be tested against a deployed API and a migrated copy of the database before release.
