#!/usr/bin/env bash
# Brownstone Kitchen go-live kit. Logan runs this (or asks Claude Code to run it) after he has made the accounts.
# It never creates an account, never buys anything, and never switches the site from waitlist to store.
#
#   bash scripts/go-live.sh check            tools and files present
#   bash scripts/go-live.sh status           read-only: sign-in settings, deployed functions, secret names (no values)
#   bash scripts/go-live.sh database         shared schema (first time only) + products and site text
#   bash scripts/go-live.sh auth             Supabase sign-in settings: site address, email sender (Resend SMTP)
#   bash scripts/go-live.sh email            order email function, its secrets, and the database trigger
#   bash scripts/go-live.sh alerts           kitchen alerts: email your inbox on each new waitlist join and pre-order
#   bash scripts/go-live.sh owner <email>    make that account the owner (after signing up on the live site)
#   bash scripts/go-live.sh verify           read-only checks of the live setup
#
# Non-secret answers are kept in web/.golive.env (git-ignored). Secrets are asked for each time, never echoed,
# never written to disk except a short-lived 0600 file for `supabase secrets set`, deleted straight after.
set -euo pipefail
WEB="$(cd "$(dirname "$0")/.." && pwd)"
# The schema sits at supabase/ in the repository (shared/supabase in the older package layout).
if [ -z "${SHARED_DIR:-}" ]; then
  if [ -d "$WEB/../supabase/migrations" ]; then SHARED_DIR="$WEB/../supabase"; else SHARED_DIR="$WEB/../shared/supabase"; fi
fi
CONF="$WEB/.golive.env"; touch "$CONF"; chmod 600 "$CONF"
# shellcheck disable=SC1090
source "$CONF"
read -ra SB <<< "${SUPABASE_CLI:-npx -y supabase@2}"
ENVF=""; trap 'rm -f "${ENVF:-}"' EXIT

say() { printf '\n== %s\n' "$*"; }
die() { printf 'STOP: %s\n' "$*" >&2; exit 1; }
remember() { local k="$1" v="$2"; grep -v "^$k=" "$CONF" > "$CONF.tmp" || true; printf '%s=%q\n' "$k" "$v" >> "$CONF.tmp"; mv "$CONF.tmp" "$CONF"; chmod 600 "$CONF"; }
ask() { # ask NAME "question" [default]  (kept in .golive.env)
  local k="$1" q="$2" d="${!1:-${3:-}}" a
  read -r -p "$q${d:+ [$d]}: " a; a="${a:-$d}"; [ -n "$a" ] || die "$k is needed"; printf -v "$k" '%s' "$a"; export "${k?}"; remember "$k" "$a"; }
secret() { # secret NAME "question"   (never stored)
  local k="$1" q="$2" a; if [ -n "${!1:-}" ]; then return; fi
  read -r -s -p "$q (hidden): " a; echo; [ -n "$a" ] || die "$k is needed"; printf -v "$k" '%s' "$a"; export "${k?}"; }
need() { command -v "$1" >/dev/null || die "$1 is not installed. $2"; }
psql_db() { PGCONNECT_TIMEOUT=15 psql "$DB_URL" -v ON_ERROR_STOP=1 -qtA "$@"; }

cmd_check() {
  say "Tools"
  need psql "Install the PostgreSQL client (macOS: brew install libpq; Windows: the PostgreSQL installer, client tools only)."
  need node "Install Node.js 20 or newer."; need npx "It comes with Node.js."; need curl "Install curl."
  node -e 'process.exit(+process.versions.node.split(".")[0] >= 20 ? 0 : 1)' || die "Node.js 20 or newer is needed."
  say "Files"
  ls "$SHARED_DIR"/migrations/*.sql >/dev/null 2>&1 || die "Shared schema not found at $SHARED_DIR (set SHARED_DIR=...)."
  for f in supabase-seed.sql supabase/order-email-trigger.sql supabase/functions/bk-order-email/index.ts supabase/staff-alert-trigger.sql supabase/functions/bk-staff-alert/index.ts scripts/check-live.mjs; do
    [ -f "$WEB/$f" ] || die "Missing $f"; done
  echo "All tools and files are here."
}

cmd_status() { # read-only; changes nothing
  say "Live setup (read-only)"
  ask PROJECT_REF "Supabase project ref (the part before .supabase.co)"
  echo "Supabase access token: supabase.com > Account > Access Tokens."
  secret SUPABASE_ACCESS_TOKEN "Supabase access token"
  node -e '
    const e = process.env, api = p => fetch(`https://api.supabase.com/v1/projects/${e.PROJECT_REF}${p}`,
      { headers: { Authorization: `Bearer ${e.SUPABASE_ACCESS_TOKEN}` } }).then(async r => r.ok ? r.json() : Promise.reject(new Error(`${p}: HTTP ${r.status}`)))
    ;(async () => {
      const a = await api("/config/auth")
      console.log("Sign-in")
      for (const k of ["site_url", "uri_allow_list", "external_email_enabled", "mailer_autoconfirm", "smtp_host", "smtp_admin_email", "smtp_sender_name", "rate_limit_email_sent"])
        console.log(`  ${k}: ${a[k] ?? "(not set)"}`)
      console.log(`  email sender: ${a.smtp_host === "smtp.resend.com" ? "Resend (done)" : "Supabase built-in (customers cannot sign up yet)"}`)
      const f = await api("/functions")
      console.log("Functions: " + (f.map(x => x.slug).sort().join(", ") || "(none)"))
      console.log(`  order emails: ${f.some(x => x.slug === "bk-order-email") ? "deployed" : "not deployed (run: email)"}`)
      console.log(`  kitchen alerts: ${f.some(x => x.slug === "bk-staff-alert") ? "deployed" : "not deployed (run: alerts)"}`)
      const s = await api("/secrets")
      const names = s.map(x => x.name).filter(n => !n.startsWith("SUPABASE_")).sort()
      console.log("Function secret names (values are never shown): " + (names.join(", ") || "(none)"))
      console.log(`  Resend webhook secret: ${names.includes("RESEND_WEBHOOK_SECRET") ? "stored" : "missing (run: bash ../analytics/scripts/analytics-go-live.sh email)"}`)
    })().catch(err => { console.error("STOP: " + err.message); process.exit(1) })'
}

cmd_database() {
  cmd_check >/dev/null
  say "Database"
  echo "Paste the database connection string: Supabase > Project Settings > Database > Connection string > URI (session pooler), with your database password filled in."
  secret DB_URL "Connection string"
  if [ "$(psql_db -c "select to_regclass('public.bk_products') is not null")" = "t" ]; then
    echo "The shared schema is already there; leaving it as it is."
  else
    for m in "$SHARED_DIR"/migrations/*.sql; do echo "Applying $(basename "$m")"; psql_db -f "$m"; done
  fi
  echo "Loading products and site text (updates by name, safe to repeat)"; psql_db -f "$WEB/supabase-seed.sql"
  psql_db -c "select count(*) || ' products; front page mode: ' || coalesce((select body->>'mode' from bk_content where key='site.mode'),'waitlist') from bk_products"
}

cmd_auth() {
  say "Sign-in settings"
  ask PROJECT_REF "Supabase project ref (the part before .supabase.co)"
  ask SITE_URL "Website address, starting with https://"
  ask FROM_EMAIL "Sender address on your own domain, verified in Resend (for example orders@yourdomain)"
  echo "Supabase access token: supabase.com > Account > Access Tokens. Resend API key: resend.com > API Keys."
  secret SUPABASE_ACCESS_TOKEN "Supabase access token"; secret RESEND_API_KEY "Resend API key"
  SITE_URL="${SITE_URL%/}" node -e '
    const e = process.env, site = e.SITE_URL
    const url = `https://api.supabase.com/v1/projects/${e.PROJECT_REF}/config/auth`, auth = { Authorization: `Bearer ${e.SUPABASE_ACCESS_TOKEN}` }
    ;(async () => {
    // keep every redirect address already allowed (the live site added its own); add the site and its pages
    const cur = await fetch(url, { headers: auth }).then(r => r.ok ? r.json() : {})
    const allow = [...new Set([...(cur.uri_allow_list || "").split(","), site, site + "/**"].map(x => x.trim()).filter(Boolean))]
    const body = { site_url: site, uri_allow_list: allow.join(","), external_email_enabled: true, mailer_autoconfirm: false,
      mailer_secure_email_change_enabled: true, smtp_host: "smtp.resend.com", smtp_port: "465", smtp_user: "resend", smtp_pass: e.RESEND_API_KEY,
      smtp_admin_email: e.FROM_EMAIL, smtp_sender_name: "Brownstone Kitchen", rate_limit_email_sent: 30 }
    const r = await fetch(url, { method: "PATCH", headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify(body) })
    if (!r.ok) { console.error("Supabase refused the change:", r.status, (await r.text()).slice(0, 300)); process.exit(1) }
    console.log("Saved: site address, redirect list (" + allow.length + " addresses, existing ones kept), email sender (Resend), email confirmation on, 30 emails an hour.")
    })().catch(err => { console.error(err.message); process.exit(1) })' \
    || die "Sign-in settings were not saved."
}

cmd_email() {
  say "Order emails"
  ask PROJECT_REF "Supabase project ref"; ask SITE_URL "Website address, starting with https://"
  ask FROM_EMAIL "Sender address verified in Resend"; ask REPLY_TO "Address customers can reply to (your inbox)" "${REPLY_TO:-}"
  secret SUPABASE_ACCESS_TOKEN "Supabase access token"; secret RESEND_API_KEY "Resend API key"
  echo "Pickup address, exactly as customers should see it. Separate lines with | (for example: 123 Street | Apt 1 | Ring the bell)."
  secret PICKUP_ADDRESS "Pickup address"
  echo "Paste the database connection string (same as the database step)."; secret DB_URL "Connection string"
  local hook; hook="$(node -e 'console.log(require("crypto").randomBytes(32).toString("hex"))')"
  ENVF="$(mktemp)"; chmod 600 "$ENVF"
  { printf 'BK_WEBHOOK_SECRET=%s\nRESEND_API_KEY=%s\nBK_FROM=%s\nBK_REPLY_TO=%s\nBK_PICKUP_ADDRESS=%s\nBK_SITE_URL=%s\n' \
      "$hook" "$RESEND_API_KEY" "Brownstone Kitchen <$FROM_EMAIL>" "$REPLY_TO" "$PICKUP_ADDRESS" "${SITE_URL%/}"; } > "$ENVF"
  export SUPABASE_ACCESS_TOKEN
  echo "Deploying the bk-order-email function"
  "${SB[@]}" functions deploy bk-order-email --project-ref "$PROJECT_REF" --no-verify-jwt --use-api --workdir "$WEB"
  "${SB[@]}" secrets set --project-ref "$PROJECT_REF" --env-file "$ENVF" --workdir "$WEB"
  rm -f "$ENVF"
  echo "Storing the function address and secret in the database vault, then adding the trigger"
  psql_db <<SQL
\\set url 'https://$PROJECT_REF.supabase.co/functions/v1/bk-order-email'
\\set sec '$hook'
select vault.create_secret(:'url', 'bk_order_email_url') where not exists (select 1 from vault.secrets where name = 'bk_order_email_url');
select vault.update_secret(id, :'url') from vault.secrets where name = 'bk_order_email_url';
select vault.create_secret(:'sec', 'bk_order_email_secret') where not exists (select 1 from vault.secrets where name = 'bk_order_email_secret');
select vault.update_secret(id, :'sec') from vault.secrets where name = 'bk_order_email_secret';
SQL
  psql_db -f "$WEB/supabase/order-email-trigger.sql"
  echo "Done. The next order placed on the site gets a confirmation with the pickup address."
}

cmd_alerts() {
  say "Kitchen alerts"
  ask PROJECT_REF "Supabase project ref"; ask SITE_URL "Website address, starting with https://"
  ask FROM_EMAIL "Sender address verified in Resend"
  ask ALERT_TO "Inbox that gets an email for each new waitlist join and pre-order (several: separate with commas)"
  secret SUPABASE_ACCESS_TOKEN "Supabase access token"; secret RESEND_API_KEY "Resend API key"
  echo "Paste the database connection string (same as the database step)."; secret DB_URL "Connection string"
  [ "$(psql_db -c "select to_regprocedure('public.bk_set_preorder(uuid,integer)') is not null and exists (select 1 from information_schema.columns where table_name = 'bk_profiles' and column_name = 'consent_source')")" = "t" ] \
    || die "The pre-order fixes (migration 20261221100000) are not in the database yet."
  local hook; hook="$(node -e 'console.log(require("crypto").randomBytes(32).toString("hex"))')"
  ENVF="$(mktemp)"; chmod 600 "$ENVF"
  { printf 'BK_ALERT_SECRET=%s\nBK_ALERT_TO=%s\nRESEND_API_KEY=%s\nBK_FROM=%s\nBK_SITE_URL=%s\n' \
      "$hook" "$ALERT_TO" "$RESEND_API_KEY" "Brownstone Kitchen <$FROM_EMAIL>" "${SITE_URL%/}"; } > "$ENVF"
  export SUPABASE_ACCESS_TOKEN
  echo "Deploying the bk-staff-alert function"
  "${SB[@]}" functions deploy bk-staff-alert --project-ref "$PROJECT_REF" --no-verify-jwt --use-api --workdir "$WEB"
  "${SB[@]}" secrets set --project-ref "$PROJECT_REF" --env-file "$ENVF" --workdir "$WEB"
  rm -f "$ENVF"
  echo "Storing the function address and secret in the database vault, then adding the triggers"
  psql_db <<SQL
\\set url 'https://$PROJECT_REF.supabase.co/functions/v1/bk-staff-alert'
\\set sec '$hook'
select vault.create_secret(:'url', 'bk_staff_alert_url') where not exists (select 1 from vault.secrets where name = 'bk_staff_alert_url');
select vault.update_secret(id, :'url') from vault.secrets where name = 'bk_staff_alert_url';
select vault.create_secret(:'sec', 'bk_staff_alert_secret') where not exists (select 1 from vault.secrets where name = 'bk_staff_alert_secret');
select vault.update_secret(id, :'sec') from vault.secrets where name = 'bk_staff_alert_secret';
SQL
  psql_db -f "$WEB/supabase/staff-alert-trigger.sql"
  echo "Done. The next waitlist join or pre-order emails $ALERT_TO."
}

cmd_owner() {
  [ -n "${1:-}" ] || die "Usage: go-live.sh owner you@example.com (sign up on the live site first)"
  secret DB_URL "Connection string"
  local n; n="$(psql_db -v email="$1" <<'SQL'
update public.bk_profiles set role = 'owner' where lower(email) = lower(:'email') returning 1;
SQL
)"; [ -n "$n" ] || die "No account with that email yet. Sign up on the site, confirm the email, then run this again."
  echo "That account is now the owner and can open the Kitchen page."
}

cmd_verify() {
  ask PROJECT_REF "Supabase project ref"
  echo "Anon key: Supabase > Project Settings > API Keys (the public one; never the service role key)."
  ask ANON_KEY "Anon (public) key"
  node "$WEB/scripts/check-live.mjs" "https://$PROJECT_REF.supabase.co" "$ANON_KEY" ${SITE_URL:+"$SITE_URL"}
}

case "${1:-}" in
  check) cmd_check ;; status) cmd_status ;; database) cmd_database ;; auth) cmd_auth ;; email) cmd_email ;; alerts) cmd_alerts ;; owner) shift; cmd_owner "${1:-}" ;; verify) cmd_verify ;;
  *) sed -n '2,15p' "$0"; exit 2 ;;
esac
