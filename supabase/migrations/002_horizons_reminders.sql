-- Run once in the Supabase SQL editor (safe to re-run).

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
