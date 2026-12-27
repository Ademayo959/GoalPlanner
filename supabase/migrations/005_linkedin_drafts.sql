-- Run once in the Supabase SQL editor (safe to re-run).
-- LinkedIn post and connection-message drafts.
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
