import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app.mjs';

test('accounts, idempotent sync, and ownership checks', async () => {
  const db = new PGlite();
  try {
    const sql = await readFile(new URL('../sql/001_initial.sql', import.meta.url), 'utf8');
    await db.exec(sql);
    const pool = { query: (query, params) => db.query(query, params), connect: async () => ({ query: (query, params) => db.query(query, params), release() {} }) };
    const app = createApp(pool);
    const first = await request(app).post('/auth/signup').send({ email: 'student@example.org', password: 'correct-horse-battery', fullName: 'Student One', requestedRole: 'student' });
    assert.equal(first.status, 201);
    const token = first.body.refreshToken;
    const id = first.body.userId;
    const profile = await request(app).get('/auth/profile').set('Authorization', `Bearer ${token}`);
    assert.equal(profile.status, 200);
    assert.equal(profile.body.role, 'student');
    assert.equal(profile.body.learnerCode.startsWith('S-'), true);
    const device = { id: 'tablet-one', label: 'Tablet 1', model: 'IT-801B', app_version: '1.5.0', content: '', last_sync_at: new Date().toISOString(), last_user: id };
    const send = (table, rows) => request(app).post(`/sync/${table}`).set('Authorization', `Bearer ${token}`).send({ rows });
    assert.equal((await send('devices', [device])).status, 200);
    const event = { device_id: device.id, local_id: 1, user_id: id, learner_code: profile.body.learnerCode, content_versions: '{}', started_at: new Date().toISOString() };
    assert.equal((await send('sessions', [event])).status, 200);
    assert.equal((await send('sessions', [event])).status, 200);
    assert.equal((await db.query('select count(*)::int as n from sessions')).rows[0].n, 1);
    const guidance = { device_id: device.id, local_id: 1, user_id: id, learner_code: profile.body.learnerCode,
      session_id: 1, lesson_id: 'u1', exercise_id: null, question: 'Why?', outcome: 'generated', text: 'First step',
      prompt_tokens: 20, generated_tokens: 4, first_token_ms: 100, total_ms: 200, created_at: new Date().toISOString() };
    assert.equal((await send('guidance_events', [guidance])).status, 200);
    const flag = { device_id: device.id, local_id: 1, user_id: id, learner_code: profile.body.learnerCode,
      guidance_local_id: 1, reason: 'Inaccurate explanation', note: '', created_at: new Date().toISOString() };
    assert.equal((await send('inaccurate_flags', [flag])).status, 200);
    assert.equal((await send('inaccurate_flags', [flag])).status, 200);
    assert.equal((await db.query('select count(*)::int as n from inaccurate_flags')).rows[0].n, 1);
    assert.equal((await send('sessions', [{ ...event, user_id: '00000000-0000-0000-0000-000000000000' }])).status, 403);
    assert.equal((await db.query('select count(*)::int as n from sessions')).rows[0].n, 1);
    const login = await request(app).post('/auth/login').send({ email: 'student@example.org', password: 'correct-horse-battery' });
    assert.equal(login.status, 200);
    assert.equal(login.body.userId, id);
    const studentQuery = await request(app).post('/data/query').set('Authorization', `Bearer ${token}`).send({ table: 'profiles' });
    assert.equal(studentQuery.status, 403);
    const teacher = await request(app).post('/auth/signup').send({ email: 'teacher@example.org', password: 'correct-horse-battery', fullName: 'Teacher One', requestedRole: 'teacher' });
    assert.equal(teacher.status, 201);
    assert.equal((await request(app).post('/data/query').set('Authorization', `Bearer ${teacher.body.refreshToken}`).send({ table: 'profiles' })).status, 403);
    const admin = await request(app).post('/auth/signup').send({ email: 'admin@example.org', password: 'correct-horse-battery', fullName: 'Admin One', requestedRole: 'student' });
    await db.query("update users set role = 'admin' where id = $1", [admin.body.userId]);
    const allProfiles = await request(app).post('/data/query').set('Authorization', `Bearer ${admin.body.refreshToken}`).send({ table: 'profiles', select: 'id,email,role' });
    assert.equal(allProfiles.status, 200);
    assert.equal(allProfiles.body.count, 3);
    const flagged = await request(app).post('/data/query').set('Authorization', `Bearer ${admin.body.refreshToken}`)
      .send({ table: 'flagged_responses', select: 'learner_code,question,response_text,reason' });
    assert.equal(flagged.status, 200);
    assert.equal(flagged.body.data.length, 1);
    assert.equal(flagged.body.data[0].question, 'Why?');
    const createClass = await request(app).post('/data/mutate').set('Authorization', `Bearer ${admin.body.refreshToken}`)
      .send({ table: 'classes', action: 'insert', row: { name: 'S6 Mathematics', teacher_id: null }, select: 'id' });
    assert.equal(createClass.status, 200);
    const classId = createClass.body.data[0].id;
    const addMember = await request(app).post('/data/mutate').set('Authorization', `Bearer ${admin.body.refreshToken}`)
      .send({ table: 'class_members', action: 'insert', row: { class_id: classId, student_id: id }, select: 'student_id' });
    assert.equal(addMember.status, 200);
    await db.query("update users set role = 'teacher' where id = $1", [teacher.body.userId]);
    await db.query('update classes set teacher_id = $1 where id = $2', [teacher.body.userId, classId]);
    const teacherRows = await request(app).post('/data/query').set('Authorization', `Bearer ${teacher.body.refreshToken}`)
      .send({ table: 'learner_overview', select: 'user_id,email' });
    assert.equal(teacherRows.status, 200);
    assert.deepEqual(teacherRows.body.data.map(r => r.user_id), [id]);
    assert.equal((await request(app).post('/data/query').set('Authorization', `Bearer ${admin.body.refreshToken}`)
      .send({ table: 'learner_overview', select: 'user_id,email' })).status, 200);
    const legacyId = 'f284360b-7382-4ca5-a64d-798f01807d0c';
    await db.query(`insert into users (id,email,password_hash,role,requested_role,full_name,learner_code)
      values ($1,$2,$3,'student','student','Legacy Student','S-LEGACY')`,
      [legacyId, 'legacy@example.org', await bcrypt.hash('old-password-works', 10)]);
    const legacyLogin = await request(app).post('/auth/login').send({ email: 'legacy@example.org', password: 'old-password-works' });
    assert.equal(legacyLogin.status, 200);
    assert.equal(legacyLogin.body.userId, legacyId);
    assert.equal((await db.query('select password_hash from users where id = $1', [legacyId])).rows[0].password_hash.startsWith('scrypt:'), true);
  } finally {
    await db.close();
  }
});
