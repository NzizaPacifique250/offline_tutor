import { randomUUID } from 'node:crypto';
import express from 'express';
import { newToken, passwordHash, tokenHash, verifyPassword } from './security.mjs';
import { registerDataRoutes } from './data.mjs';

const TOKEN_DAYS = 30;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TABLES = {
  devices: { key: ['id'], fields: ['id', 'label', 'model', 'app_version', 'content', 'last_sync_at', 'last_user'] },
  learners: { key: ['device_id', 'code'], fields: ['device_id', 'code', 'created_at', 'last_seen_at'] },
  sessions: { key: ['device_id', 'local_id'], fields: ['device_id', 'local_id', 'learner_code', 'content_versions', 'started_at'] },
  attempts: { key: ['device_id', 'local_id'], fields: ['device_id', 'local_id', 'learner_code', 'session_id', 'lesson_id', 'exercise_id', 'answer', 'verdict', 'hints_seen', 'created_at'] },
  reveals: { key: ['device_id', 'local_id'], fields: ['device_id', 'local_id', 'learner_code', 'session_id', 'lesson_id', 'exercise_id', 'kind', 'hint_index', 'created_at'] },
  guidance_events: { key: ['device_id', 'local_id'], fields: ['device_id', 'local_id', 'learner_code', 'session_id', 'lesson_id', 'exercise_id', 'question', 'outcome', 'text', 'prompt_tokens', 'generated_tokens', 'first_token_ms', 'total_ms', 'created_at'] },
  inaccurate_flags: { key: ['device_id', 'local_id'], fields: ['device_id', 'local_id', 'guidance_local_id', 'reason', 'note', 'created_at'] },
};

function validText(value, max = 500) {
  return typeof value === 'string' && value.length > 0 && value.length <= max;
}

async function issueSession(db, userId) {
  const token = newToken();
  await db.query('insert into auth_sessions (token_hash, user_id, expires_at) values ($1, $2, now() + interval \'30 days\')', [tokenHash(token), userId]);
  return token;
}

export function createApp(pool) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '3mb' }));

  const route = handler => async (req, res) => {
    try { await handler(req, res); }
    catch (error) {
      if (error.status && error.status >= 400 && error.status < 500) return res.status(error.status).json({ error: error.message });
      if (error.code === '23505') return res.status(409).json({ error: 'A record already exists.' });
      if (error.code === '23503' || error.code === '23514' || error.code === '22P02') return res.status(400).json({ error: 'Invalid record.' });
      req.app.get('logger')?.error?.(error);
      return res.status(500).json({ error: 'Server error.' });
    }
  };

  const auth = route(async (req, res) => {
    const token = /^Bearer ([A-Za-z0-9_-]{40,})$/.exec(req.get('authorization') ?? '')?.[1];
    if (!token) return res.status(401).json({ error: 'Sign in required.' });
    const result = await pool.query(
      `select u.id, u.email, u.role, u.requested_role, u.full_name, u.learner_code, u.created_at
       from auth_sessions s join users u on u.id = s.user_id
       where s.token_hash = $1 and s.expires_at > now()`, [tokenHash(token)],
    );
    if (!result.rows[0]) return res.status(401).json({ error: 'Session expired.' });
    req.user = result.rows[0];
  });
  // Authentication middleware must stop the route after sending 401.
  const requireAuth = async (req, res, next) => {
    await auth(req, res);
    if (!res.headersSent) next();
  };

  app.get('/health', route(async (_req, res) => {
    await pool.query('select 1');
    res.json({ ok: true });
  }));

  app.post('/auth/signup', route(async (req, res) => {
    const { email, password, fullName, requestedRole } = req.body ?? {};
    if (!emailPattern.test(email ?? '') || !validText(fullName, 120) || !['student', 'teacher'].includes(requestedRole)) {
      return res.status(400).json({ error: 'Invalid account details.' });
    }
    let hashed;
    try { hashed = await passwordHash(password); }
    catch { return res.status(400).json({ error: 'Password must contain at least 12 characters.' }); }
    const id = randomUUID();
    const code = `${requestedRole === 'teacher' ? 'T' : 'S'}-${id.replaceAll('-', '').slice(0, 12).toUpperCase()}`;
    await pool.query(
      `insert into users (id, email, password_hash, full_name, requested_role, learner_code)
       values ($1, $2, $3, $4, $5, $6)`,
      [id, email.trim().toLowerCase(), hashed, fullName.trim(), requestedRole, code],
    );
    const token = await issueSession(pool, id);
    res.status(201).json({ userId: id, refreshToken: token });
  }));

  app.post('/auth/login', route(async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    const result = await pool.query('select id, password_hash from users where email = $1', [email]);
    const user = result.rows[0];
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return res.status(401).json({ error: 'Wrong email or password.' });
    }
    if (user.password_hash.startsWith('$2')) {
      await pool.query('update users set password_hash = $1 where id = $2', [await passwordHash(password), user.id]);
    }
    const token = await issueSession(pool, user.id);
    res.json({ userId: user.id, refreshToken: token });
  }));

  app.post('/auth/refresh', requireAuth, route(async (req, res) => {
    const oldToken = req.get('authorization').slice(7);
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query('delete from auth_sessions where token_hash = $1', [tokenHash(oldToken)]);
      const token = await issueSession(client, req.user.id);
      await client.query('commit');
      res.json({ userId: req.user.id, refreshToken: token });
    } catch (error) { await client.query('rollback'); throw error; }
    finally { client.release(); }
  }));

  app.post('/auth/logout', requireAuth, route(async (req, res) => {
    await pool.query('delete from auth_sessions where token_hash = $1', [tokenHash(req.get('authorization').slice(7))]);
    res.status(204).end();
  }));

  app.get('/auth/profile', requireAuth, (req, res) => res.json({
    userId: req.user.id, email: req.user.email, role: req.user.role,
    requestedRole: req.user.requested_role, fullName: req.user.full_name, learnerCode: req.user.learner_code,
    createdAt: req.user.created_at,
  }));

  app.post('/sync/:table', requireAuth, route(async (req, res) => {
    const table = req.params.table;
    const spec = TABLES[table];
    const rows = req.body?.rows;
    if (!spec || !Array.isArray(rows) || rows.length > 200 || rows.some(row => !row || typeof row !== 'object' || Array.isArray(row))) {
      return res.status(400).json({ error: 'Invalid sync batch.' });
    }
    const client = await pool.connect();
    try {
      await client.query('begin');
      for (const row of rows) {
        if (table !== 'devices') {
          if (row.user_id !== req.user.id || (row.learner_code && row.learner_code !== req.user.learner_code) ||
              (row.code && row.code !== req.user.learner_code)) {
            throw Object.assign(new Error('Record does not belong to this account.'), { status: 403 });
          }
          const device = await client.query('select 1 from devices where id = $1', [row.device_id]);
          if (!device.rows.length) throw Object.assign(new Error('Sync the device first.'), { status: 400 });
        } else if (row.last_user !== req.user.id) {
          throw Object.assign(new Error('Record does not belong to this account.'), { status: 403 });
        }
        const fields = spec.fields.filter(field => field in row);
        if (fields.length < spec.key.length || spec.key.some(field => !fields.includes(field))) {
          throw Object.assign(new Error('Missing sync key.'), { status: 400 });
        }
        if (table !== 'devices') fields.push('user_id');
        const values = fields.map(field => field === 'user_id' ? req.user.id : row[field]);
        const updates = fields.filter(field => !spec.key.includes(field) && field !== 'user_id');
        const updateSql = updates.length ? updates.map(field => `${field}=excluded.${field}`).join(',') : `${spec.key[0]}=excluded.${spec.key[0]}`;
        const ownerGuard = table === 'devices' ? '' : ` where ${table}.user_id = excluded.user_id`;
        const sql = `insert into ${table} (${fields.join(',')}) values (${fields.map((_, i) => `$${i + 1}`).join(',')})
          on conflict (${spec.key.join(',')}) do update set ${updateSql}${ownerGuard} returning 1`;
        const saved = await client.query(sql, values);
        if (!saved.rows.length) throw Object.assign(new Error('Record belongs to another account.'), { status: 403 });
      }
      await client.query('commit');
      res.json({ accepted: rows.length });
    } catch (error) { await client.query('rollback'); throw error; }
    finally { client.release(); }
  }));

  app.get('/releases', route(async (_req, res) => {
    const result = await pool.query(`select id, package_id, version, unit, unit_title, lessons, exercises, notes,
      sha256, devices, published_at from content_releases where withdrawn_at is null order by published_at`);
    res.json(result.rows);
  }));

  app.get('/releases/:id/package', route(async (req, res) => {
    const result = await pool.query('select package_text from content_releases where id = $1 and withdrawn_at is null', [req.params.id]);
    if (!result.rows[0]) return res.status(404).json({ error: 'Update unavailable.' });
    res.type('application/json').send(result.rows[0].package_text);
  }));

  registerDataRoutes(app, pool, requireAuth, route);

  return app;
}
