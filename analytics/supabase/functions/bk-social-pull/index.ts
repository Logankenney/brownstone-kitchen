// Pulls yesterday's numbers for each social account that has access set up, into bk_social_daily.
// An account with no access set up is skipped (type its numbers on the Kitchen page or in the Windows app instead).
// Called once a day by pg_cron with the header x-cron-secret. Read-only on every network: it never posts.
//
// Secrets (each optional, set only for the accounts you connect):
//   CRON_SECRET                      required (or Vault bk_cron_secret, read through bk_feed_secrets())
//   GRAPH_VERSION                    default v22.0
//   IG_ACCESS_TOKEN                  first Instagram long-lived token (Instagram API with Instagram Login);
//                                    after the first run the refreshed token lives in bk_social_tokens
//   FB_PAGE_ID, FB_PAGE_TOKEN        Facebook Page id and a Page access token (pages_read_engagement)
//   TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET, TIKTOK_REFRESH_TOKEN   (scope user.info.stats); refreshed token kept in bk_social_tokens
//   X_BEARER_TOKEN, X_USERNAME       app-only bearer token; X charges per read (about $0.01 a day for this call)
import { yesterdayNY, igRow, fbRow, tiktokRow, xRow, type SocialRow } from '../_shared/social.ts'

const env = (k: string) => Deno.env.get(k) ?? ''
const url = env('SUPABASE_URL'), key = env('SUPABASE_SERVICE_ROLE_KEY')
const db = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const gv = env('GRAPH_VERSION') || 'v22.0'

async function getToken(network: string): Promise<string | null> {
  const r = await fetch(`${url}/rest/v1/bk_social_tokens?network=eq.${network}&select=token`, { headers: db })
  const j = r.ok ? await r.json() : []
  return j[0]?.token ?? null
}
async function saveToken(network: string, token: string, expiresInSec?: number) {
  await fetch(`${url}/rest/v1/bk_social_tokens?on_conflict=network`, {
    method: 'POST', headers: { ...db, Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ network, token, expires_at: expiresInSec ? new Date(Date.now() + expiresInSec * 1000).toISOString() : null, updated_at: new Date().toISOString() }),
  })
}
const getJson = async (u: string, init?: RequestInit) => { const r = await fetch(u, init); if (!r.ok) throw new Error(`${new URL(u).host} ${r.status}`); return r.json() }

async function instagram(day: string): Promise<SocialRow | null> {
  let token = (await getToken('instagram')) ?? env('IG_ACCESS_TOKEN')
  if (!token) return null
  // long-lived tokens last 60 days; refreshing daily keeps it alive and rotates it
  try {
    const r = await getJson(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`)
    if (r.access_token) { token = r.access_token; await saveToken('instagram', token, r.expires_in) }
  } catch { /* keep the current token; it may still be valid */ }
  const me = await getJson(`https://graph.instagram.com/${gv}/me?fields=followers_count,media_count&access_token=${encodeURIComponent(token)}`)
  const since = Math.floor(Date.parse(`${day}T05:00:00Z`) / 1000), until = since + 86400   // the New York day, close enough across DST for daily totals
  let ins: any = { data: [] }
  try {
    ins = await getJson(`https://graph.instagram.com/${gv}/me/insights?metric=reach,views,total_interactions,saves,shares&period=day&metric_type=total_value&since=${since}&until=${until}&access_token=${encodeURIComponent(token)}`)
  } catch { /* insights need instagram_business_manage_insights; followers still count */ }
  return igRow(day, me, ins)
}

async function facebook(day: string): Promise<SocialRow | null> {
  const id = env('FB_PAGE_ID'), token = env('FB_PAGE_TOKEN')
  if (!id || !token) return null
  const page = await getJson(`https://graph.facebook.com/${gv}/${encodeURIComponent(id)}?fields=followers_count,fan_count&access_token=${encodeURIComponent(token)}`)
  return fbRow(day, page)
}

async function tiktok(day: string): Promise<SocialRow | null> {
  const ck = env('TIKTOK_CLIENT_KEY'), cs = env('TIKTOK_CLIENT_SECRET')
  const refresh = (await getToken('tiktok')) ?? env('TIKTOK_REFRESH_TOKEN')
  if (!ck || !cs || !refresh) return null
  const t = await getJson('https://open.tiktokapis.com/v2/oauth/token/', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_key: ck, client_secret: cs, grant_type: 'refresh_token', refresh_token: refresh }),
  })
  if (t.refresh_token) await saveToken('tiktok', t.refresh_token, t.refresh_expires_in)
  const u = await getJson('https://open.tiktokapis.com/v2/user/info/?fields=follower_count,likes_count,video_count', { headers: { Authorization: `Bearer ${t.access_token}` } })
  return tiktokRow(day, u)
}

async function x(day: string): Promise<SocialRow | null> {
  const bearer = env('X_BEARER_TOKEN'), user = env('X_USERNAME').replace(/^@/, '')
  if (!bearer || !/^[A-Za-z0-9_]{1,15}$/.test(user)) return null
  const u = await getJson(`https://api.x.com/2/users/by/username/${user}?user.fields=public_metrics`, { headers: { Authorization: `Bearer ${bearer}` } })
  return xRow(day, u)
}

Deno.serve(async req => {
  let cron = env('CRON_SECRET')
  if (!cron) {
    const s = await fetch(`${url}/rest/v1/rpc/bk_feed_secrets`, { method: 'POST', headers: db, body: '{}' })
    cron = s.ok ? (await s.json())[0]?.cron_secret ?? '' : ''
  }
  if (cron.length < 32 || req.headers.get('x-cron-secret') !== cron) return new Response('forbidden', { status: 403 })
  const day = yesterdayNY()
  const results: Record<string, string> = {}
  for (const [name, fn] of Object.entries({ instagram, facebook, tiktok, x })) {
    try {
      const row = await fn(day)
      if (!row) { results[name] = 'not set up'; continue }
      const r = await fetch(`${url}/rest/v1/bk_social_daily?on_conflict=day,network`, {
        method: 'POST', headers: { ...db, Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row) })
      results[name] = r.ok ? 'saved' : `store failed ${r.status}`
    } catch (e) { results[name] = `failed: ${(e as Error).message}` }   // never echo tokens: messages carry host and status only
  }
  return Response.json({ day, results })
})
