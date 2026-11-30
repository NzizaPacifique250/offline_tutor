-- The API, not a hosted auth service, owns identities and access checks.
create table if not exists users (
  id uuid primary key,
  email text not null unique,
  password_hash text not null,
  role text not null default 'student' check (role in ('student', 'teacher', 'admin')),
  requested_role text not null default 'student' check (requested_role in ('student', 'teacher')),
  full_name text not null default '',
  learner_code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists auth_sessions (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists devices (
  id text primary key,
  label text not null,
  model text not null default '',
  app_version text not null default '',
  content text not null default '',
  first_seen_at timestamptz not null default now(),
  last_sync_at timestamptz not null default now(),
  last_user uuid references users(id) on delete set null
);

create table if not exists learners (
  device_id text not null references devices(id),
  code text not null,
  user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null,
  last_seen_at timestamptz not null,
  synced_at timestamptz not null default now(),
  primary key (device_id, code)
);

create table if not exists sessions (
  device_id text not null references devices(id),
  local_id bigint not null,
  user_id uuid not null references users(id) on delete cascade,
  learner_code text not null,
  content_versions text not null,
  started_at timestamptz not null,
  synced_at timestamptz not null default now(),
  primary key (device_id, local_id)
);

create table if not exists attempts (
  device_id text not null references devices(id),
  local_id bigint not null,
  user_id uuid not null references users(id) on delete cascade,
  learner_code text not null,
  session_id bigint not null,
  lesson_id text not null,
  exercise_id text not null,
  answer text not null,
  verdict text not null,
  hints_seen integer not null,
  created_at timestamptz not null,
  synced_at timestamptz not null default now(),
  primary key (device_id, local_id)
);

create table if not exists reveals (
  device_id text not null references devices(id),
  local_id bigint not null,
  user_id uuid not null references users(id) on delete cascade,
  learner_code text not null,
  session_id bigint not null,
  lesson_id text not null,
  exercise_id text not null,
  kind text not null,
  hint_index integer,
  created_at timestamptz not null,
  synced_at timestamptz not null default now(),
  primary key (device_id, local_id)
);

create table if not exists guidance_events (
  device_id text not null references devices(id),
  local_id bigint not null,
  user_id uuid not null references users(id) on delete cascade,
  learner_code text not null,
  session_id bigint not null,
  lesson_id text,
  exercise_id text,
  question text not null,
  outcome text not null,
  text text not null,
  prompt_tokens integer,
  generated_tokens integer,
  first_token_ms integer,
  total_ms integer,
  created_at timestamptz not null,
  synced_at timestamptz not null default now(),
  primary key (device_id, local_id)
);

create table if not exists inaccurate_flags (
  device_id text not null,
  local_id bigint not null,
  user_id uuid not null references users(id) on delete cascade,
  guidance_local_id bigint not null,
  reason text not null,
  note text not null default '',
  created_at timestamptz not null,
  reviewed_at timestamptz,
  primary key (device_id, local_id),
  foreign key (device_id, guidance_local_id) references guidance_events(device_id, local_id)
);

create table if not exists content_releases (
  id uuid primary key,
  package_id text not null,
  version text not null,
  unit integer not null,
  unit_title text not null,
  lessons integer not null,
  exercises integer not null,
  notes text not null default '',
  sha256 text not null,
  devices text[] not null default '{}',
  package_text text not null,
  published_by uuid references users(id) on delete set null,
  published_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  unique (package_id, version)
);

create table if not exists classes (
  id uuid primary key,
  name text not null,
  teacher_id uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists class_members (
  class_id uuid not null references classes(id) on delete cascade,
  student_id uuid not null references users(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (class_id, student_id)
);

create or replace view profiles as
select id, email, role, requested_role, full_name, learner_code, created_at from users;

create or replace view exercise_progress as
select a.user_id, a.lesson_id, a.exercise_id, count(*) as attempts,
  count(*) filter (where a.verdict = 'wrong') as wrong,
  bool_or(a.verdict = 'correct') as solved,
  max(a.hints_seen) as hints_seen,
  exists (select 1 from reveals r where r.user_id = a.user_id and r.exercise_id = a.exercise_id and r.kind = 'solution') as solution_seen,
  max(a.created_at) as last_attempt_at,
  (select w.answer from attempts w where w.user_id = a.user_id and w.exercise_id = a.exercise_id and w.verdict = 'wrong'
   order by w.created_at desc limit 1) as last_wrong_answer,
  count(*) filter (where a.verdict = 'wrong') >= 2 and not bool_or(a.verdict = 'correct') as stuck
from attempts a group by a.user_id, a.lesson_id, a.exercise_id;

create or replace view learner_overview as
select p.id as user_id, p.full_name, p.learner_code, p.role, p.requested_role, p.created_at,
  (select count(*) from attempts a where a.user_id = p.id) as attempts,
  (select count(distinct a.exercise_id) from attempts a where a.user_id = p.id and a.verdict = 'correct') as exercises_correct,
  (select count(*) from reveals r where r.user_id = p.id and r.kind = 'hint') as hints,
  (select count(*) from reveals r where r.user_id = p.id and r.kind = 'solution') as solutions,
  (select count(*) from guidance_events g where g.user_id = p.id) as tutor_requests,
  greatest((select max(a.created_at) from attempts a where a.user_id = p.id),
           (select max(g.created_at) from guidance_events g where g.user_id = p.id),
           (select max(s.started_at) from sessions s where s.user_id = p.id)) as last_activity,
  p.email,
  (select count(*) from attempts a where a.user_id = p.id and a.verdict = 'wrong') as wrong_answers,
  (select count(*) from exercise_progress e where e.user_id = p.id and e.stuck) as exercises_stuck,
  (select count(*) from guidance_events g where g.user_id = p.id and g.outcome in ('failed', 'timed-out')) as tutor_failed
from users p;

create or replace view flagged_responses as
select f.device_id, f.local_id, f.user_id, u.learner_code, f.reason, f.note,
  f.created_at, f.reviewed_at, g.question, g.text as response_text, g.lesson_id
from inaccurate_flags f
join guidance_events g on g.device_id = f.device_id and g.local_id = f.guidance_local_id
join users u on u.id = f.user_id;

create index if not exists attempts_user on attempts(user_id, created_at);
create index if not exists guidance_user on guidance_events(user_id, created_at);
create index if not exists flags_user on inaccurate_flags(user_id, created_at);
