import { createHash, randomUUID } from 'node:crypto';
import { passwordHash } from './security.mjs';

const READABLE = new Set(['profiles', 'devices', 'learners', 'sessions', 'attempts', 'reveals', 'guidance_events',
  'inaccurate_flags', 'flagged_responses', 'learner_overview', 'exercise_progress', 'classes', 'class_members', 'content_releases']);
const WRITABLE = new Set(['profiles', 'classes', 'class_members', 'content_releases']);
const IDENT = /^[a-z][a-z0-9_]*$/;
const error = (status, message) => Object.assign(new Error(message), { status });

function parseColumns(select) {
  if (select === '*') return '*';
  const fields = String(select ?? '').split(',').map(s => s.trim());
  if (!fields.length || fields.some(s => !IDENT.test(s))) throw error(400, 'Invalid selected columns.');
  return fields.join(',');
}

function scope(table, user, values) {
  if (user.role === 'admin') return 'true';
  if (table === 'content_releases') return 'false';
  if (table === 'classes') { values.push(user.id); return `teacher_id = $${values.length}`; }
  if (table === 'class_members') { values.push(user.id); return `class_id in (select id from classes where teacher_id = $${values.length})`; }
  if (table === 'devices') { values.push(user.id); return `last_user = $${values.length}`; }
  const owner = table === 'profiles' ? 'id' : table === 'learner_overview' ? 'user_id' : 'user_id';
  values.push(user.id);
  return `${owner} in (select student_id from class_members where class_id in (select id from classes where teacher_id = $${values.length}))`;
}

function where(filters, values) {
  const clauses = [];
  for (const filter of filters ?? []) {
    if (!IDENT.test(filter.column) || !['eq', 'gte', 'is'].includes(filter.op)) throw error(400, 'Invalid filter.');
    if (filter.op === 'is' && filter.value === null) { clauses.push(`${filter.column} is null`); continue; }
    values.push(filter.value);
    clauses.push(`${filter.column} ${filter.op === 'gte' ? '>=' : '='} $${values.length}`);
  }
  return clauses;
}

function rowFields(table, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw error(400, 'Invalid row.');
  const allowed = {
    profiles: ['full_name'], classes: ['id', 'name', 'teacher_id'],
    class_members: ['class_id', 'student_id'], content_releases: ['package_text', 'notes', 'devices', 'withdrawn_at'],
  }[table];
  const fields = Object.keys(input);
  if (!fields.length || fields.some(field => !allowed.includes(field))) throw error(400, 'Invalid row fields.');
  return fields;
}

function releaseFromFile(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > 2_000_000) throw error(400, 'Invalid release file.');
  let doc;
  try { doc = JSON.parse(text); } catch { throw error(400, 'Release file is not valid JSON.'); }
  if (doc?.format !== 'offline-tutor-package' || doc?.format_version !== '1' || !doc.manifest ||
      !Array.isArray(doc.lessons) || !Array.isArray(doc.examples) || !Array.isArray(doc.exercises) ||
      !doc.lessons.length || !doc.exercises.length) throw error(400, 'Not a complete lesson package.');
  const { id, version, unit, unit_title } = doc.manifest;
  if (!/^rw-s6-am\.u\d+$/.test(id) || !/^\d+\.\d+\.\d+$/.test(version) || !Number.isInteger(unit)) {
    throw error(400, 'Invalid lesson package manifest.');
  }
  return {
    id: randomUUID(), package_id: id, version, unit, unit_title: String(unit_title ?? ''),
    lessons: doc.lessons.length, exercises: doc.exercises.length,
    sha256: createHash('sha256').update(text, 'utf8').digest('hex'),
  };
}

export function registerDataRoutes(app, pool, requireAuth, route) {
  const staff = (req, res, next) => {
    if (req.user.role === 'student') return res.status(403).json({ error: 'Staff access required.' });
    next();
  };
  const admin = (req, res, next) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Administrator access required.' });
    next();
  };

  app.post('/data/query', requireAuth, staff, route(async (req, res) => {
    const { table, select = '*', filters = [], orders = [], limit = 1000, offset = 0, head = false } = req.body ?? {};
    if (!READABLE.has(table) || !Number.isInteger(limit) || limit < 0 || limit > 1000 ||
        !Number.isInteger(offset) || offset < 0 || !Array.isArray(filters) || !Array.isArray(orders)) {
      throw error(400, 'Invalid query.');
    }
    const columns = parseColumns(select);
    const values = [];
    const clauses = [scope(table, req.user, values), ...where(filters, values)];
    const orderSql = orders.map(o => {
      if (!IDENT.test(o.column)) throw error(400, 'Invalid order.');
      return `${o.column} ${o.ascending === false ? 'desc' : 'asc'}`;
    }).join(',');
    const base = `from ${table} where ${clauses.join(' and ')}`;
    const count = await pool.query(`select count(*)::int as n ${base}`, values);
    if (head) return res.json({ data: null, count: count.rows[0].n });
    values.push(limit, offset);
    const result = await pool.query(`select ${columns} ${base}${orderSql ? ` order by ${orderSql}` : ''}
      limit $${values.length - 1} offset $${values.length}`, values);
    res.json({ data: result.rows, count: count.rows[0].n });
  }));

  app.post('/data/mutate', requireAuth, admin, route(async (req, res) => {
    const { table, action, row, filters = [], select = '*' } = req.body ?? {};
    if (!WRITABLE.has(table) || !['insert', 'update', 'delete'].includes(action) || !Array.isArray(filters)) {
      throw error(400, 'Invalid mutation.');
    }
    if (action !== 'insert' && filters.length === 0) throw error(400, 'A filter is required.');
    const actual = table === 'profiles' ? 'users' : table;
    if (table === 'profiles' && action !== 'update') throw error(400, 'Invalid profile action.');
    let result;
    if (action === 'insert') {
      const fields = rowFields(table, row);
      if (table === 'classes' && !row.id) { row.id = randomUUID(); fields.push('id'); }
      if (table === 'classes' && row.teacher_id) {
        const teacher = await pool.query("select 1 from users where id = $1 and role in ('teacher','admin')", [row.teacher_id]);
        if (!teacher.rows.length) throw error(400, 'A class needs a teacher or administrator.');
      }
      if (table === 'class_members') {
        const student = await pool.query("select 1 from users where id = $1 and role = 'student'", [row.student_id]);
        if (!student.rows.length) throw error(400, 'Only students can join a class.');
      }
      if (table === 'content_releases') {
        const info = releaseFromFile(row.package_text);
        Object.assign(row, info, { published_by: req.user.id });
        fields.push(...Object.keys(info), 'published_by');
        const previous = await pool.query('select version from content_releases where package_id = $1', [info.package_id]);
        const parts = info.version.split('.').map(Number);
        if (previous.rows.some(p => {
          const v = p.version.split('.').map(Number);
          return v[0] > parts[0] || (v[0] === parts[0] && v[1] > parts[1]) ||
            (v[0] === parts[0] && v[1] === parts[1] && v[2] >= parts[2]);
        })) throw error(409, 'Version is not newer.');
      }
      result = await pool.query(`insert into ${actual} (${fields.join(',')}) values (${fields.map((_, i) => `$${i + 1}`).join(',')}) returning ${parseColumns(select)}`,
        fields.map(field => row[field]));
    } else {
      const values = [];
      const conditions = where(filters, values);
      if (action === 'delete') {
        result = await pool.query(`delete from ${actual} where ${conditions.join(' and ')} returning ${parseColumns(select)}`, values);
      } else {
        const fields = rowFields(table, row);
        if (table === 'content_releases' && fields.includes('package_text')) throw error(400, 'Published files cannot be changed.');
        if (table === 'classes' && row.teacher_id) {
          const teacher = await pool.query("select 1 from users where id = $1 and role in ('teacher','admin')", [row.teacher_id]);
          if (!teacher.rows.length) throw error(400, 'A class needs a teacher or administrator.');
        }
        const sets = fields.map(field => { values.push(row[field]); return `${field} = $${values.length}`; });
        result = await pool.query(`update ${actual} set ${sets.join(',')} where ${conditions.join(' and ')} returning ${parseColumns(select)}`, values);
      }
    }
    res.json({ data: result.rows });
  }));

  app.post('/data/rpc', requireAuth, admin, route(async (req, res) => {
    const { name, args } = req.body ?? {};
    const id = args?.target;
    if (!/^[0-9a-f-]{36}$/i.test(id ?? '')) throw error(400, 'Invalid account.');
    if (name === 'set_role') {
      if (!['student', 'teacher', 'admin'].includes(args.new_role) || id === req.user.id) throw error(400, 'Invalid role change.');
      await pool.query('update users set role = $1 where id = $2', [args.new_role, id]);
    } else if (name === 'admin_set_password') {
      await pool.query('update users set password_hash = $1 where id = $2', [await passwordHash(args.new_password), id]);
      await pool.query('delete from auth_sessions where user_id = $1', [id]);
    } else if (name === 'admin_delete_user') {
      if (id === req.user.id) throw error(400, 'Cannot delete own account.');
      const target = await pool.query('select role from users where id = $1', [id]);
      if (target.rows[0]?.role === 'admin') throw error(403, 'Cannot delete another administrator.');
      await pool.query('delete from users where id = $1', [id]);
    } else throw error(400, 'Unknown action.');
    res.json({ data: null });
  }));

  app.post('/admin/users', requireAuth, admin, route(async (req, res) => {
    const { email, password, fullName, role } = req.body ?? {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email ?? '') || !['student', 'teacher', 'admin'].includes(role) ||
      typeof fullName !== 'string' || !fullName.trim()) throw error(400, 'Invalid account details.');
    const id = randomUUID();
    await pool.query(`insert into users (id,email,password_hash,role,requested_role,full_name,learner_code)
      values ($1,$2,$3,$4,$5,$6,$7)`, [id, email.trim().toLowerCase(), await passwordHash(password), role,
      role === 'teacher' ? 'teacher' : 'student', fullName.trim(),
      `${role === 'teacher' ? 'T' : 'S'}-${id.replaceAll('-', '').slice(0, 12).toUpperCase()}`]);
    res.status(201).json({ id });
  }));
}
