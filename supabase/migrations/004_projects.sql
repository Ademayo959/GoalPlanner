-- Run once in the Supabase SQL editor (safe to re-run).
-- Adds "project" as a goal type: mini goals you create for a specific build.
alter table goals drop constraint if exists goals_horizon_check;
alter table goals add constraint goals_horizon_check check (horizon in ('year', 'months', 'mid', 'project'));

notify pgrst, 'reload schema';
