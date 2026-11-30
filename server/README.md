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

## Render deployment

Create a PostgreSQL database and a Node web service from the `backend-express-migration` branch of `offline_tutor`. Set the service **Root Directory** to `server`, **Build Command** to `npm ci`, **Start Command** to `npm start`, and **Health Check Path** to `/health`. Set `DATABASE_URL` in the service environment to the database's internal connection string. Render supplies `PORT`; the server listens on `0.0.0.0`.

Before pointing the portal at this API, run `npm run migrate` against the new database. If carrying over the Supabase data, run the one-time `npm run import` from a trusted machine with both database URLs set, after verifying the target is empty. Do not add `SOURCE_DATABASE_URL` to the long-running web service. Compare the reported counts with the source, then set `CLEVO_API_URL` on the portal deployment to the API's public HTTPS URL and redeploy the portal. A push to this branch alone does not update a portal deployment configured for another branch.

Check `https://<api-host>/health` for `{"ok":true}`. Then sign in to the portal with an imported staff account and verify the dashboard, users, classes, content, and activity pages. A database connection failure makes `/health` return a server error, so Render will not mark the API healthy.
