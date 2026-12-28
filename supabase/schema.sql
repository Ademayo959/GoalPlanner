-- Goal Helper schema. Run this once in the Supabase SQL editor.
-- The app talks to the database only from the server with the secret
-- (service role) key. RLS is enabled with no policies, so the public
-- anon key cannot read or write anything.

-- Who you are. Single row.
create table if not exists profile (
  id int primary key default 1 check (id = 1),
  name text not null default '',
  about text not null default '',
  updated_at timestamptz not null default now()
);
insert into profile (id) values (1) on conflict do nothing;

-- Big goals for the year.
create table if not exists goals (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  target text not null default '',
  status text not null default 'active' check (status in ('active', 'paused', 'done')),
  sort int not null default 0,
  created_at timestamptz not null default now()
);

-- Things you do every day (or on set weekdays). 0 = Sunday ... 6 = Saturday.
create table if not exists habits (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  goal_id uuid references goals (id) on delete set null,
  days_of_week int[] not null default '{0,1,2,3,4,5,6}',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- One row per day. The summary is the AI-written memory of that day.
create table if not exists days (
  date date primary key,
  plan_status text not null default 'draft' check (plan_status in ('draft', 'confirmed')),
  note text not null default '',
  summary text,
  checked_in_at timestamptz,
  created_at timestamptz not null default now()
);

-- Tasks for a given day, from habits, AI suggestions, or added by hand.
create table if not exists tasks (
  id uuid primary key default gen_random_uuid(),
  date date not null references days (date) on delete cascade,
  title text not null,
  goal_id uuid references goals (id) on delete set null,
  habit_id uuid references habits (id) on delete set null,
  source text not null check (source in ('habit', 'ai', 'manual')),
  reason text not null default '',
  done boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists tasks_date_idx on tasks (date);
create index if not exists tasks_goal_idx on tasks (goal_id);

-- Weekly roll-ups of the daily summaries. week_start is a Monday.
create table if not exists weekly_summaries (
  week_start date primary key,
  summary text not null,
  created_at timestamptz not null default now()
);

-- Notes the AI (or you) saved about you.
create table if not exists memories (
  id uuid primary key default gen_random_uuid(),
  content text not null,
  source text not null default 'chat' check (source in ('chat', 'manual')),
  created_at timestamptz not null default now()
);

create table if not exists chat_messages (
  id bigint generated always as identity primary key,
  role text not null check (role in ('user', 'model')),
  content text not null,
  created_at timestamptz not null default now()
);

create table if not exists push_subscriptions (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

-- PIN brute-force protection. Single row.
create table if not exists auth_state (
  id int primary key default 1 check (id = 1),
  failed_count int not null default 0,
  locked_until timestamptz
);
insert into auth_state (id) values (1) on conflict do nothing;

alter table profile enable row level security;
alter table goals enable row level security;
alter table habits enable row level security;
alter table days enable row level security;
alter table tasks enable row level security;
alter table weekly_summaries enable row level security;
alter table memories enable row level security;
alter table chat_messages enable row level security;
alter table push_subscriptions enable row level security;
alter table auth_state enable row level security;

-- Only the server (secret key = service_role) gets access. anon/authenticated get nothing.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
revoke all on all tables in schema public from anon, authenticated;

-- ---------- 002: horizons, reminders, recovery mode ----------

-- Goal horizons: 'year' = big goals, 'months' = 4-5 month goals, 'mid' = 1-2 month goals (gigs, hackathons).
alter table goals add column if not exists horizon text not null default 'year';
alter table goals add column if not exists due_date date;
do $$ begin
  alter table goals add constraint goals_horizon_check check (horizon in ('year', 'months', 'mid'));
exception when duplicate_object then null; end $$;

-- Optional reminder time for each habit (in APP_TIMEZONE).
alter table habits add column if not exists remind_at time;

-- Recovery mode for wild days.
alter table days add column if not exists day_mode text not null default 'normal';
do $$ begin
  alter table days add constraint days_mode_check check (day_mode in ('normal', 'recovery'));
exception when duplicate_object then null; end $$;

-- Push notifications planned for a day (habit reminders, encouragement).
create table if not exists scheduled_pushes (
  ref text primary key,              -- e.g. 2027-01-04:habit:<id>, 2027-01-04:motivation:1
  date date not null,
  kind text not null check (kind in ('habit', 'motivation')),
  habit_id uuid references habits (id) on delete cascade,
  send_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'skipped')),
  sent_at timestamptz
);
create index if not exists scheduled_pushes_due_idx on scheduled_pushes (status, send_at);

alter table scheduled_pushes enable row level security;
grant select, insert, update, delete on scheduled_pushes to service_role;
revoke all on scheduled_pushes from anon, authenticated;

-- Tell Supabase's API to pick up the new columns straight away.
notify pgrst, 'reload schema';

-- ---------- 003: time blocks, opportunities, verses ----------

-- Opportunities found for you (scholarships, internships, hackathons, programmes).
create table if not exists opportunities (
  id uuid primary key default gen_random_uuid(),
  url text not null unique,
  title text not null,
  org text not null default '',
  kind text not null default 'other',
  region text not null default 'international',
  deadline date,
  summary text not null default '',
  why_you text not null default '',
  source text not null default '',
  status text not null default 'new' check (status in ('new', 'scheduled', 'applied', 'skipped')),
  snoozed_until date,
  applied_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists opportunities_status_idx on opportunities (status, deadline);

-- Time blocks for tasks, plus a link and the opportunity an application task is for.
alter table tasks add column if not exists start_time time;
alter table tasks add column if not exists duration_min int;
alter table tasks add column if not exists link text;
alter table tasks add column if not exists opportunity_id uuid references opportunities (id) on delete set null;
do $$ begin
  alter table tasks add constraint tasks_duration_check check (duration_min is null or duration_min between 5 and 480);
exception when duplicate_object then null; end $$;

-- Daily Bible verse.
alter table days add column if not exists verse_ref text;
alter table days add column if not exists verse_text text;
alter table days add column if not exists verse_theme text;

-- Notifications at each task's start time.
alter table scheduled_pushes add column if not exists task_id uuid references tasks (id) on delete cascade;
alter table scheduled_pushes drop constraint if exists scheduled_pushes_kind_check;
alter table scheduled_pushes add constraint scheduled_pushes_kind_check check (kind in ('habit', 'motivation', 'task'));

alter table opportunities enable row level security;
grant select, insert, update, delete on opportunities to service_role;
revoke all on opportunities from anon, authenticated;

notify pgrst, 'reload schema';

-- ---------- 004: projects ----------
alter table goals drop constraint if exists goals_horizon_check;
alter table goals add constraint goals_horizon_check check (horizon in ('year', 'months', 'mid', 'project'));

notify pgrst, 'reload schema';

-- ---------- 005: linkedin drafts ----------
create table if not exists drafts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('post', 'connect')),
  topic text not null default '',
  brief text not null default '',
  content text not null,
  status text not null default 'draft' check (status in ('draft', 'shared')),
  shared_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists drafts_created_idx on drafts (created_at desc);

alter table drafts enable row level security;
grant select, insert, update, delete on drafts to service_role;
revoke all on drafts from anon, authenticated;

notify pgrst, 'reload schema';

-- ---------- 006: carry-over ----------
alter table tasks add column if not exists carried_from date;
alter table tasks add column if not exists carried_to date;

notify pgrst, 'reload schema';
