-- Run once in the Supabase SQL editor (safe to re-run).
-- Carry-over: unfinished tasks move to the next day.
-- carried_to is set on the original (so it's only carried once); carried_from on the copy.
alter table tasks add column if not exists carried_from date;
alter table tasks add column if not exists carried_to date;

notify pgrst, 'reload schema';
