/** One-time data import. It reads the source database and writes a new, empty
 * PostgreSQL database. Password hashes are copied, never printed. Existing
 * bcrypt passwords are upgraded to scrypt after the next successful login.
 * Existing sessions cannot be copied; users sign in again after cutover.
 */
import { Pool } from 'pg';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const tables = [
  ['devices', 'id,label,model,app_version,content,first_seen_at,last_sync_at,last_user'],
  ['learners', 'device_id,code,user_id,created_at,last_seen_at,synced_at'],
  ['sessions', 'device_id,local_id,user_id,learner_code,content_versions,started_at,synced_at'],
  ['attempts', 'device_id,local_id,user_id,learner_code,session_id,lesson_id,exercise_id,answer,verdict,hints_seen,created_at,synced_at'],
  ['reveals', 'device_id,local_id,user_id,learner_code,session_id,lesson_id,exercise_id,kind,hint_index,created_at,synced_at'],
  ['guidance_events', 'device_id,local_id,user_id,learner_code,session_id,lesson_id,exercise_id,question,outcome,text,prompt_tokens,generated_tokens,first_token_ms,total_ms,created_at,synced_at'],
  ['inaccurate_flags', 'device_id,local_id,user_id,guidance_local_id,reason,note,created_at,reviewed_at'],
  ['classes', 'id,name,teacher_id,created_at'],
  ['class_members', 'class_id,student_id,added_at'],
  ['content_releases', 'id,package_id,version,unit,unit_title,lessons,exercises,notes,sha256,devices,package_text,published_by,published_at,withdrawn_at'],
];

export async function importData(source, target) {
  const client = await target.connect();
  try {
    await client.query('begin');
    for (const table of ['users', ...tables.map(([name]) => name)]) {
      const occupied = await client.query(`select 1 from ${table} limit 1`);
      if (occupied.rows.length) throw new Error(`Target ${table} table is not empty`);
    }
    const users = await source.query(`select u.id, u.email, u.encrypted_password, p.role, p.requested_role,
      p.full_name, p.learner_code, p.created_at
      from auth.users u join public.profiles p on p.id = u.id order by u.id`);
    for (const u of users.rows) {
      await client.query(`insert into users
        (id,email,password_hash,role,requested_role,full_name,learner_code,created_at)
        values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [u.id, u.email, u.encrypted_password || '!password-reset-required', u.role,
       u.requested_role, u.full_name, u.learner_code, u.created_at]);
    }
    const counts = { users: users.rows.length };
    for (const [table, list] of tables) {
      const fields = list.split(',');
      const result = await source.query(`select ${list} from public.${table}`);
      for (const row of result.rows) {
        await client.query(`insert into ${table} (${list}) values (${fields.map((_, i) => `$${i + 1}`).join(',')})`,
          fields.map(field => row[field]));
      }
      counts[table] = result.rows.length;
    }
    await client.query('commit');
    return counts;
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally { client.release(); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const sourceUrl = process.env.SOURCE_DATABASE_URL;
  const targetUrl = process.env.DATABASE_URL;
  if (!sourceUrl || !targetUrl) throw new Error('SOURCE_DATABASE_URL and DATABASE_URL are required');
  if (sourceUrl === targetUrl) throw new Error('Source and target must be different databases');
  const source = new Pool({ connectionString: sourceUrl });
  const target = new Pool({ connectionString: targetUrl });
  try {
    const counts = await importData(source, target);
    process.stdout.write(`Imported row counts: ${JSON.stringify(counts)}\n`);
  } finally { await Promise.all([source.end(), target.end()]); }
}
