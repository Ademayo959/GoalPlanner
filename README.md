# Goal Helper

Personal goal tracker for the year. Next.js 16 PWA + Supabase + Gemini, deployed on Vercel.

## How it works

- **Goals tab:** big goals for the year and daily habits (with which weekdays they apply).
- **Today tab:** today's tasks = your habits + 2–4 Gemini suggestions tied to your big goals. Tick, edit, add, delete.
- **Every evening** (cron, `vercel.json`): drafts tomorrow's plan and sends a push notification.
  Tapping it opens **Check in** (tick today + note) → **Tomorrow** (keep/remove/add, then lock in).
- **Progress tab:** streaks, 30-day completion chart, year heatmap, per-goal and per-habit progress.
- **Chat tab:** talk to Gemini. It sees your full memory and can save new facts and add tasks.
- **Me tab:** your profile ("who I am"), saved memories, notifications, lock.

### Memory

Everything Gemini knows is assembled in `src/lib/memory.ts` on each request:

1. Profile, goals, habits (tables `profile`, `goals`, `habits`)
2. Saved facts (`memories`), written by chat or by you, editable in the Me tab
3. Weekly summaries (`weekly_summaries`), written every Sunday check-in
4. Last 7 days in detail: tasks, ticks, your notes, the AI's daily summary (`days`, `tasks`)
5. 30-day stats per goal

## Setup

### 1. Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste `supabase/schema.sql`, run it.
3. From **Project Settings → API Keys**, copy the project URL and the **secret** key
   (the `service_role` key on older projects). Only the server uses it.

### Database updates

Run each file in `supabase/migrations/` once, in order, in the SQL Editor. Then run the matching data script:

| SQL file | Then run |
| --- | --- |
| `002_horizons_reminders.sql` | `npm run update-2027` |
| `003_time_blocks_opportunities_verses.sql` | `npm run update-003` |

### 2. Gemini

Get a free API key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey).

### 3. Local run

```bash
cp .env.example .env.local   # skip if .env.local already exists
npm run secrets              # paste the output into .env.local if those values are empty
# fill in APP_PIN, APP_TIMEZONE, SUPABASE_URL, SUPABASE_SECRET_KEY, GEMINI_API_KEY
npm run dev
```

Open http://localhost:3000 and enter your PIN.

### 4. Deploy to Vercel

1. Push this folder to a **private** GitHub repo.
2. In [vercel.com](https://vercel.com) → **Add New → Project**, import the repo. Framework is detected automatically.
3. Before deploying, add every variable from `.env.local` under **Environment Variables**.
   Change `VAPID_SUBJECT` to `mailto:` + your email.
4. Deploy. Vercel automatically sends `CRON_SECRET` with the evening cron.

### 5. Install on Android

1. Open your Vercel URL in Chrome → menu → **Add to Home screen / Install app**.
2. Open the installed app → **Me → Turn on notifications** → **Send test**.

## Habit reminders and encouragement (every 10 minutes)

Vercel's free plan only runs one cron a day, so Supabase calls `/api/cron/tick` every 10 minutes instead.
That endpoint plans today's habit reminders (each habit's "Remind me at" time) plus 2 encouragement
pushes at random times between 07:00 and 23:00 on weekdays, and sends whatever is due.
Reminders for habits you've already ticked off, and anything on a recovery day, are skipped.

After deploying, run this in the Supabase SQL editor (replace the URL and secret):

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'goalhelper-tick',
  '*/10 * * * *',
  $$ select net.http_get(
       url := 'https://YOUR-APP.vercel.app/api/cron/tick',
       headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET')
     ) $$
);
```

To stop it: `select cron.unschedule('goalhelper-tick');`

## Evening reminder time

`vercel.json` schedules the cron in **UTC**: `0 20 * * *` = 20:00 UTC.
Convert your local time to UTC and edit the hour. On Vercel's free plan the job runs once a day
and may fire any time within that hour.

## Security notes

- A 4-digit PIN guards everything. After 5 wrong tries the app locks for 15 minutes.
- Sessions are HMAC-signed, httpOnly cookies valid for 30 days.
- All database access is server-side with the secret key. RLS is on with no policies,
  so the public anon key can't read anything.
