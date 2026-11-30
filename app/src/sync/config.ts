/** Where synced records go and how often. The API enforces access checks. */

// Set to the deployed Express API URL before a connected tablet build.
// The Android emulator can reach a locally running API through 10.0.2.2.
export const API_BASE_URL = 'http://10.0.2.2:3001';

/** How often the app tries to sync while it is open. */
export const SYNC_INTERVAL_MS = 2 * 60 * 1000;

/** How often the app looks for lesson updates while it is open (also at start-up). */
export const UPDATE_CHECK_MS = 10 * 60 * 1000;

/** Rows sent per request; a tablet's backlog after weeks offline goes in several. */
export const SYNC_BATCH = 200;

/** PBKDF2 rounds for the offline password check, sized for the IT-801B (Hermes has no JIT). */
export const PASSWORD_ROUNDS = 3000;
