# Clevo teacher portal

This Next.js portal reads the Express API in `../server/`. It never connects directly to PostgreSQL. The API checks each request against the signed-in account's role and class membership.

## Run locally

Start the API and its PostgreSQL database as described in `../server/README.md`. Set `CLEVO_API_URL` in `.env.local` (see `.env.example`), then run `npm ci` and `npm run dev`. The portal keeps its session token in an HTTP-only cookie.

A teacher sees their own classes and enrolled students. An administrator can manage accounts, classes and lesson releases. Tablet study remains offline even when the API or portal is unavailable.
