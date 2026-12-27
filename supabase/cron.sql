-- Turns on habit, task, application and encouragement notifications.
-- 1. Replace YOUR-APP with your Vercel domain and YOUR_CRON_SECRET with CRON_SECRET from .env.local / Vercel.
-- 2. Paste into the Supabase SQL editor and Run. It calls the app every 10 minutes.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('goalhelper-tick') where exists (select 1 from cron.job where jobname = 'goalhelper-tick');

select cron.schedule(
  'goalhelper-tick',
  '*/10 * * * *',
  $$ select net.http_get(
       url := 'https://goalplanner-one.vercel.app/api/cron/tick',
       headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET'),
       timeout_milliseconds := 60000
     ) $$
);

-- Check it's working after 10-20 minutes (status_code should be 200):
-- select status_code, left(content, 200), created from net._http_response order by created desc limit 5;
