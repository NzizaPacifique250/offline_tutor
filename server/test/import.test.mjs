import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { importData } from '../src/import.mjs';

test('import keeps account IDs and password hashes in a new database', async () => {
  const db = new PGlite();
  try {
    await db.exec(await readFile(new URL('../sql/001_initial.sql', import.meta.url), 'utf8'));
    const id = 'f284360b-7382-4ca5-a64d-798f01807d0c';
    const hash = '$2b$10$example-hash-is-copied-exactly';
    const source = { async query(sql) {
      if (sql.includes('from auth.users u')) return { rows: [{ id, email: 'student@example.org', encrypted_password: hash,
        role: 'student', requested_role: 'student', full_name: 'Student One', learner_code: 'S-EXAMPLE',
        created_at: '2026-10-01T00:00:00Z' }] };
      const table = /from public\.(\w+)/.exec(sql)?.[1];
      if (table === 'devices') return { rows: [{ id: 'device-one', label: 'Tablet', model: 'IT-801B', app_version: '1.5.0',
        content: '{}', first_seen_at: '2026-10-01T00:00:00Z', last_sync_at: '2026-10-01T00:00:00Z', last_user: id }] };
      if (table === 'guidance_events') return { rows: [{ device_id: 'device-one', local_id: 1, user_id: id,
        learner_code: 'S-EXAMPLE', session_id: 1, lesson_id: 'u1', exercise_id: null, question: 'Why?',
        outcome: 'generated', text: 'Explanation', prompt_tokens: 2, generated_tokens: 1,
        first_token_ms: 100, total_ms: 200, created_at: '2026-10-01T00:00:00Z', synced_at: '2026-10-01T00:00:00Z' }] };
      if (table === 'inaccurate_flags') return { rows: [{ device_id: 'device-one', local_id: 1, user_id: id,
        guidance_local_id: 1, reason: 'Inaccurate', note: 'Check this',
        created_at: '2026-10-01T00:00:00Z', reviewed_at: null }] };
      return { rows: [] };
    } };
    const target = { query: (sql, values) => db.query(sql, values), connect: async () => ({
      query: (sql, values) => db.query(sql, values), release() {},
    }) };
    const counts = await importData(source, target);
    assert.equal(counts.users, 1);
    assert.equal(counts.devices, 1);
    assert.equal(counts.inaccurate_flags, 1);
    assert.equal((await db.query('select reason from inaccurate_flags')).rows[0].reason, 'Inaccurate');
    const account = (await db.query('select id,password_hash,learner_code from users')).rows[0];
    assert.equal(account.id, id);
    assert.equal(account.password_hash, hash);
    assert.equal(account.learner_code, 'S-EXAMPLE');
    await assert.rejects(() => importData(source, target), /not empty/);
  } finally { await db.close(); }
});
