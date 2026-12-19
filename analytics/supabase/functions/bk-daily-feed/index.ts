// Writes the analytics feed to the public bucket bk-reports at feed/<FEED_TOKEN>/latest.json (every hour)
// and, with ?daily=1 (once a day, after midnight New York time), stores yesterday's summary and writes
// feed/<FEED_TOKEN>/days/<YYYY-MM-DD>.json too. Totals only: no names, emails, phone numbers or order codes.
// Called by pg_cron (see ../../schedule.sql) with the header x-cron-secret.
// Secrets: FEED_TOKEN (32+ random characters), CRON_SECRET, as function secrets or, when those aren't set, from
// Supabase Vault (bk_feed_token, bk_cron_secret) through bk_feed_secrets(). SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
// are set by Supabase.

Deno.serve(async req => {
  const url = Deno.env.get('SUPABASE_URL')!, key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const auth = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
  let cron = Deno.env.get('CRON_SECRET') ?? '', token = Deno.env.get('FEED_TOKEN') ?? ''
  if (!cron || !token) {
    const s = await fetch(`${url}/rest/v1/rpc/bk_feed_secrets`, { method: 'POST', headers: auth, body: '{}' })
    const row = s.ok ? (await s.json())[0] ?? {} : {}
    cron ||= row.cron_secret ?? ''; token ||= row.feed_token ?? ''
  }
  if (cron.length < 32 || req.headers.get('x-cron-secret') !== cron) return new Response('forbidden', { status: 403 })
  if (!/^[A-Za-z0-9_-]{32,}$/.test(token)) return new Response('FEED_TOKEN missing or too short', { status: 500 })
  const daily = new URL(req.url).searchParams.get('daily') === '1'

  const rpc = await fetch(`${url}/rest/v1/rpc/${daily ? 'bk_analytics_daily' : 'bk_feed_json'}`, { method: 'POST', headers: auth, body: '{}' })
  if (!rpc.ok) return new Response(`feed query failed: ${rpc.status} ${await rpc.text()}`, { status: 500 })
  const feed = await rpc.text()

  const put = (path: string, cache: string) => fetch(`${url}/storage/v1/object/bk-reports/feed/${token}/${path}`, {
    method: 'POST', body: feed,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'x-upsert': 'true', 'cache-control': cache },
  })
  const writes = [put('latest.json', 'max-age=300')]
  if (daily) writes.push(put(`days/${JSON.parse(feed).day}.json`, 'max-age=86400'))
  const res = await Promise.all(writes)
  const bad = res.find(r => !r.ok)
  return bad ? new Response(`upload failed: ${bad.status} ${await bad.text()}`, { status: 500 }) : new Response('ok')
})
