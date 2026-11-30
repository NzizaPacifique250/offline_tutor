import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
try {
  const sql = await readFile(fileURLToPath(new URL('../sql/001_initial.sql', import.meta.url)), 'utf8');
  await pool.query(sql);
  process.stdout.write('Migration 001 applied\n');
} finally {
  await pool.end();
}
