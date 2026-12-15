-- Brownstone Kitchen analytics schedule. Supabase only (needs the pg_cron, pg_net and vault extensions).
-- Run once, after the migration and after deploying bk-daily-feed and bk-social-pull. Safe to run again.
-- The two secrets are read from Supabase Vault, so this file holds no keys. scripts/analytics-go-live.sh
-- stores them in Vault for you (names: bk_project_url, bk_cron_secret).
-- pg_cron runs on UTC. Social at 10:20 UTC and the daily feed at 10:40 UTC are 5:20 and 5:40 AM New York in winter
-- (6:20 and 6:40 AM in summer): after midnight either way, so "yesterday" is the same day for both. The daily report
-- to Logan should run at 7:30 AM New York or later.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobname) from cron.job where jobname in ('bk-feed-hourly', 'bk-feed-daily', 'bk-social-daily');

-- the feed file, refreshed each hour at :07 so the dashboard is never more than an hour old
select cron.schedule('bk-feed-hourly', '7 * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'bk_project_url') || '/functions/v1/bk-daily-feed',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'bk_cron_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 20000);
$$);

-- yesterday's numbers stored for good, and the dated copy written
select cron.schedule('bk-feed-daily', '40 10 * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'bk_project_url') || '/functions/v1/bk-daily-feed?daily=1',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'bk_cron_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 20000);
$$);

-- social numbers for yesterday, before the daily feed
select cron.schedule('bk-social-daily', '20 10 * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'bk_project_url') || '/functions/v1/bk-social-pull',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'bk_cron_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 30000);
$$);
