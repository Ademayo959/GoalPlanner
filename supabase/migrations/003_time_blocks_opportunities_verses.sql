-- Run once in the Supabase SQL editor, AFTER 002 (safe to re-run).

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
