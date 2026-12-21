#!/usr/bin/env bash
# Brownstone Kitchen analytics go-live. Run it (or ask Claude Code to run it) AFTER web/scripts/go-live.sh has put the
# store live. It never creates an account, never buys anything and never posts anything. Each step waits for you.
#
#   bash analytics/scripts/analytics-go-live.sh check      tools and files present
#   bash analytics/scripts/analytics-go-live.sh database   analytics tables and functions (additive, safe to repeat)
#   bash analytics/scripts/analytics-go-live.sh functions  deploys bk-daily-feed, bk-email-events, bk-social-pull; makes
#                                                          the feed address and the scheduler secret
#   bash analytics/scripts/analytics-go-live.sh schedule   Vault secrets + hourly and daily jobs (pg_cron)
#   bash analytics/scripts/analytics-go-live.sh email      stores the Resend webhook signing secret (after you add the
#                                                          webhook in Resend: see the steps it prints)
#   bash analytics/scripts/analytics-go-live.sh social <instagram|facebook|tiktok|x>
#                                                          stores one network's read-only keys (each is optional)
#   bash analytics/scripts/analytics-go-live.sh verify     runs the feed once and prints the feed address
#
# Non-secret answers (project ref, feed address) are kept in analytics/.analytics.env (0600, keep it out of git).
# Secrets are asked for hidden, never echoed, and live on disk only in a 0600 temp file deleted straight after use.
set -euo pipefail
AN="$(cd "$(dirname "$0")/.." && pwd)"
WEBCONF="$AN/../web/.golive.env"
CONF="$AN/.analytics.env"; touch "$CONF"; chmod 600 "$CONF"
# shellcheck disable=SC1090
[ -f "$WEBCONF" ] && source "$WEBCONF"
# shellcheck disable=SC1090
source "$CONF"
read -ra SB <<< "${SUPABASE_CLI:-npx -y supabase@2}"
ENVF=""; trap 'rm -f "${ENVF:-}"' EXIT

say() { printf '\n== %s\n' "$*"; }
die() { printf 'STOP: %s\n' "$*" >&2; exit 1; }
remember() { local k="$1" v="$2"; grep -v "^$k=" "$CONF" > "$CONF.tmp" || true; printf '%s=%q\n' "$k" "$v" >> "$CONF.tmp"; mv "$CONF.tmp" "$CONF"; chmod 600 "$CONF"; }
ask() { local k="$1" q="$2" d="${!1:-${3:-}}" a
  read -r -p "$q${d:+ [$d]}: " a; a="${a:-$d}"; [ -n "$a" ] || die "$k is needed"; printf -v "$k" '%s' "$a"; remember "$k" "$a"; }
secret() { local k="$1" q="$2" a; if [ -n "${!1:-}" ]; then return; fi
  read -r -s -p "$q (hidden): " a; echo; [ -n "$a" ] || die "$k is needed"; printf -v "$k" '%s' "$a"; export "${k?}"; }
need() { command -v "$1" >/dev/null || die "$1 is not installed. $2"; }
psql_db() { PGCONNECT_TIMEOUT=15 psql "$DB_URL" -v ON_ERROR_STOP=1 -qtA "$@"; }
rand() { openssl rand -base64 48 | tr -d '/+=\n' | cut -c1-"$1"; }
set_secrets() { # set_secrets NAME=VALUE ... through a short-lived 0600 file
  ENVF="$(mktemp)"; chmod 600 "$ENVF"; printf '%s\n' "$@" > "$ENVF"
  "${SB[@]}" secrets set --project-ref "$PROJECT_REF" --env-file "$ENVF" >/dev/null; rm -f "$ENVF"; ENVF=""; }
ref() { ask PROJECT_REF "Supabase project ref (the 20 letters in your project's address)"; }

cmd_check() {
  say "Tools"
  need psql "Install the PostgreSQL client."; need node "Install Node.js 20 or newer."; need npx "It comes with Node.js."
  need curl "Install curl."; need openssl "Install OpenSSL (macOS and Git Bash on Windows have it)."
  say "Files"
  for f in supabase/migrations/20261216090000_bk_analytics.sql supabase/schedule.sql supabase/functions/bk-daily-feed/index.ts \
           supabase/functions/bk-email-events/index.ts supabase/functions/bk-social-pull/index.ts; do
    [ -f "$AN/$f" ] || die "Missing analytics/$f"; done
  echo "All tools and files are here."
}

cmd_database() {
  cmd_check >/dev/null
  say "Analytics tables and functions"
  echo "Paste the database connection string (Supabase > Project Settings > Database > URI, session pooler)."
  secret DB_URL "Connection string"
  [ "$(psql_db -c "select to_regclass('public.bk_orders') is not null")" = "t" ] || die "The store schema isn't there yet. Run web/scripts/go-live.sh database first."
  psql_db -f "$AN/supabase/migrations/20261216090000_bk_analytics.sql"
  psql_db -c "select 'analytics ready: ' || count(*) || ' tables' from pg_tables where schemaname='public' and tablename in
    ('bk_salts','bk_page_views','bk_list_changes','bk_email_events','bk_social_daily','bk_daily_metrics','bk_social_tokens','bk_attribution','bk_marketing_spend')"
}

cmd_functions() {
  cmd_check >/dev/null; ref
  secret SUPABASE_ACCESS_TOKEN "Supabase access token (supabase.com > Account > Access tokens)"
  say "Feed address and scheduler secret"
  if [ -z "${FEED_TOKEN:-}" ]; then FEED_TOKEN="$(rand 40)"; remember FEED_TOKEN "$FEED_TOKEN"; fi
  CRON_SECRET="$(rand 40)"
  set_secrets "FEED_TOKEN=$FEED_TOKEN" "CRON_SECRET=$CRON_SECRET"
  # the scheduler needs the same CRON_SECRET: keep it only in this shell, for the schedule step run right after
  printf '%s' "$CRON_SECRET" > "$AN/.cron.tmp"; chmod 600 "$AN/.cron.tmp"
  say "Deploying the three functions (called by the scheduler and by Resend, so no user sign-in)"
  for fn in bk-daily-feed bk-email-events bk-social-pull; do
    "${SB[@]}" functions deploy "$fn" --project-ref "$PROJECT_REF" --workdir "$AN" --no-verify-jwt
  done
  remember FEED_URL "https://$PROJECT_REF.supabase.co/storage/v1/object/public/bk-reports/feed/$FEED_TOKEN/latest.json"
  echo "Done. Next: bash analytics/scripts/analytics-go-live.sh schedule"
}

cmd_schedule() {
  ref; secret DB_URL "Connection string"
  [ -f "$AN/.cron.tmp" ] || die "Run the functions step first (it makes the scheduler secret)."
  say "Vault secrets (bk_project_url, bk_cron_secret) and the three jobs"
  psql_db -v url="https://$PROJECT_REF.supabase.co" -v sec="$(cat "$AN/.cron.tmp")" <<'SQL'
create extension if not exists supabase_vault;
select vault.update_secret(id, :'url') from vault.secrets where name = 'bk_project_url';
select vault.create_secret(:'url', 'bk_project_url') where not exists (select 1 from vault.secrets where name = 'bk_project_url');
select vault.update_secret(id, :'sec') from vault.secrets where name = 'bk_cron_secret';
select vault.create_secret(:'sec', 'bk_cron_secret') where not exists (select 1 from vault.secrets where name = 'bk_cron_secret');
SQL
  rm -f "$AN/.cron.tmp"
  psql_db -f "$AN/supabase/schedule.sql" >/dev/null
  psql_db -c "select string_agg(jobname || ' ' || schedule, ', ') from cron.job where jobname like 'bk-%'"
}

cmd_email() {
  ref
  secret SUPABASE_ACCESS_TOKEN "Supabase access token (supabase.com > Account > Access tokens)"
  say "Resend webhook (you do this part in Resend)"
  cat <<EOF
1. Resend > Webhooks > Add endpoint.
2. Endpoint URL: https://$PROJECT_REF.supabase.co/functions/v1/bk-email-events
3. Events: email.sent, email.delivered, email.delivery_delayed, email.opened, email.clicked, email.bounced,
   email.complained, contact.updated.
4. Save, open the webhook and copy its signing secret (starts with whsec_).
5. In every newsletter and Just Proofed send, add the tag  campaign = <name>  (see analytics/METRICS.md).
EOF
  secret RESEND_WEBHOOK_SECRET "Signing secret"
  case "$RESEND_WEBHOOK_SECRET" in whsec_*) ;; *) die "That isn't a Resend signing secret (it starts with whsec_)." ;; esac
  set_secrets "RESEND_WEBHOOK_SECRET=$RESEND_WEBHOOK_SECRET"
  echo "Stored. Resend's own 'Send test' button should now show 200."
}

cmd_social() {
  ref; local net="${1:-}"
  case "$net" in
    instagram) echo "Instagram professional account, app with Instagram Login, permissions instagram_business_basic and instagram_business_manage_insights."
               secret IG_ACCESS_TOKEN "Instagram long-lived access token"; set_secrets "IG_ACCESS_TOKEN=$IG_ACCESS_TOKEN" ;;
    facebook)  ask FB_PAGE_ID "Facebook Page id"
               secret FB_PAGE_TOKEN "Page access token (pages_read_engagement)"; set_secrets "FB_PAGE_ID=$FB_PAGE_ID" "FB_PAGE_TOKEN=$FB_PAGE_TOKEN" ;;
    tiktok)    secret TIKTOK_CLIENT_KEY "TikTok client key"; secret TIKTOK_CLIENT_SECRET "TikTok client secret"
               secret TIKTOK_REFRESH_TOKEN "Refresh token from the Login Kit sign-in (scope user.info.stats)"
               set_secrets "TIKTOK_CLIENT_KEY=$TIKTOK_CLIENT_KEY" "TIKTOK_CLIENT_SECRET=$TIKTOK_CLIENT_SECRET" "TIKTOK_REFRESH_TOKEN=$TIKTOK_REFRESH_TOKEN" ;;
    x)         echo "X reads are paid per call: about \$0.01 a day for one profile lookup, from prepaid credits."
               ask X_USERNAME "X handle (without @)"; secret X_BEARER_TOKEN "X app bearer token"
               set_secrets "X_USERNAME=$X_USERNAME" "X_BEARER_TOKEN=$X_BEARER_TOKEN" ;;
    *) die "Say which network: instagram, facebook, tiktok or x. Skipped networks can be typed in by hand (bk_social_record)." ;;
  esac
  echo "Stored. The numbers arrive with the next 10:20 UTC run."
}

cmd_verify() {
  ref; [ -n "${FEED_URL:-}" ] || die "Run the functions step first."
  secret DB_URL "Connection string"
  say "Running the feed once now"
  psql_db -c "select net.http_post(url := (select decrypted_secret from vault.decrypted_secrets where name='bk_project_url') || '/functions/v1/bk-daily-feed',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='bk_cron_secret')),
    body := '{}'::jsonb)" >/dev/null
  sleep 8
  code="$(curl -s -o /tmp/bk-feed.json -w '%{http_code}' "$FEED_URL")"
  [ "$code" = 200 ] || die "The feed answered $code. Check Supabase > Edge Functions > bk-daily-feed > Logs."
  node -e 'const f=require("/tmp/bk-feed.json"); if(f.schema!=="bk-analytics-feed/1") process.exit(1);
    const t=JSON.stringify(f); if(/@[a-z0-9-]+\.[a-z]/i.test(t)) {console.error("FAIL: an email address is in the feed"); process.exit(1)}
    console.log("PASS feed for", f.day, "| site", f.status.site_mode, "| list", f.list.size, "| flags", f.flags.length)'
  rm -f /tmp/bk-feed.json
  say "Feed address (give this to Claude for the daily report; anyone with it can read the totals, nothing else)"
  echo "$FEED_URL"
}

case "${1:-}" in
  check) cmd_check ;; database) cmd_database ;; functions) cmd_functions ;; schedule) cmd_schedule ;;
  email) cmd_email ;; social) shift; cmd_social "${1:-}" ;; verify) cmd_verify ;;
  *) sed -n '2,16p' "$0" ;;
esac
