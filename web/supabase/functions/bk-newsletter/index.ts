// Supabase Edge Function: sends one newsletter issue, and turns the newsletter off for a member who asks.
//   POST {newsletter_id, test?}  with the staff member's own sign-in (Authorization: Bearer <access token>), from the
//        Kitchen page. test = true sends the issue to that staff member only and changes nothing. Otherwise the issue
//        (status draft) is claimed, sent to every member with email_opt_in through Resend's batch API, 100 a call,
//        tagged campaign = the issue's campaign, and marked sent with the count.
//   POST {unsubscribe: "<profile id>.<signature>"} from the site's #unsubscribe page, or the one-click
//        List-Unsubscribe-Post that mail apps send to ?u=<token>: sets email_opt_in = false for that member.
// Deploy with --no-verify-jwt (unsubscribe links carry no sign-in); the function checks the sign-in itself, with the
// caller's own token: test sends need staff, the real send needs the owner.
// Secrets: RESEND_API_KEY, BK_FROM, BK_SITE_URL, BK_UNSUB_SECRET (any long random string), optional BK_REPLY_TO.
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { renderNewsletter } from '../_shared/newsletter.ts'

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Promise<Response>): unknown }
const env = (k: string) => Deno.env.get(k) ?? ''
// only the site itself calls this from a browser
const CORS = { 'Access-Control-Allow-Origin': (() => { try { return new URL(env('BK_SITE_URL')).origin } catch { return 'null' } })(), Vary: 'Origin', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const b64url = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
async function sign(id: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(env('BK_UNSUB_SECRET')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return b64url(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode('unsub:' + id))).slice(0, 32)
}
export async function unsubscribeToken(id: string) { return `${id}.${await sign(id)}` }
async function checkToken(t: string) {
  const [id, sig] = t.split('.'); if (!id || !sig || !UUID.test(id) || !env('BK_UNSUB_SECRET')) return null
  const want = await sign(id); let d = want.length ^ sig.length
  for (let i = 0; i < want.length; i++) d |= want.charCodeAt(i) ^ (sig.charCodeAt(i) || 0)
  return d === 0 ? id : null
}

const db = (path: string, init: RequestInit = {}) => fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, { ...init,
  headers: { apikey: env('SUPABASE_SERVICE_ROLE_KEY'), Authorization: `Bearer ${env('SUPABASE_SERVICE_ROLE_KEY')}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) } })

// Who is calling, asked with the caller's own sign-in so the database's own rules decide (bk_is_staff, and bk_is_owner
// where the security migration has added it, which also want an authenticator-code session). Never the service key.
async function callerFrom(req: Request): Promise<{ id: string; email: string; staff: boolean; owner: boolean } | null> {
  const auth = req.headers.get('authorization') ?? ''; if (!auth.startsWith('Bearer ')) return null
  const asCaller = (path: string, init: RequestInit = {}) => fetch(`${env('SUPABASE_URL')}${path}`, { ...init,
    headers: { apikey: env('SUPABASE_ANON_KEY'), Authorization: auth, 'Content-Type': 'application/json' } })
  const u = await asCaller('/auth/v1/user'); if (!u.ok) return null
  const user = await u.json()
  const rpc = async (fn: string) => { const r = await asCaller(`/rest/v1/rpc/${fn}`, { method: 'POST', body: '{}' }); return r.ok ? (await r.json()) === true : r.status === 404 ? null : false }
  const staff = (await rpc('bk_is_staff')) === true
  let owner = await rpc('bk_is_owner')
  if (owner === null) {   // no bk_is_owner in this database yet: the caller's own profile row, read with their own sign-in
    const r = await asCaller(`/rest/v1/bk_profiles?id=eq.${user.id}&select=role`); owner = staff && r.ok && (await r.json())[0]?.role === 'owner'
  }
  return { id: user.id, email: user.email, staff, owner: owner === true }
}

async function unsubscribe(token: string) {
  const id = await checkToken(token); if (!id) return json(400, { error: 'This link is not valid. Turn the newsletter off on your profile instead.' })
  const r = await db(`bk_profiles?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify({ email_opt_in: false }) })
  return r.ok ? json(200, { unsubscribed: true }) : json(502, { error: `database ${r.status}` })
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
  if (req.method !== 'POST') return json(405, { error: 'POST only' })
  const oneClick = new URL(req.url).searchParams.get('u')
  if (oneClick) return unsubscribe(oneClick)                                   // RFC 8058 one-click from the mail app
  let body: { newsletter_id?: string; test?: boolean; unsubscribe?: string }
  try { body = await req.json() } catch { return json(400, { error: 'bad json' }) }
  if (body.unsubscribe) return unsubscribe(body.unsubscribe)

  const me = await callerFrom(req)
  if (!me?.staff) return json(401, { error: 'Sign in with the kitchen account to send the newsletter.' })
  if (!body.test && !me.owner) return json(403, { error: 'Only the owner account can send the newsletter to members. A test to yourself works from any kitchen account.' })
  const id = body.newsletter_id ?? ''; if (!UUID.test(id)) return json(400, { error: 'newsletter_id required' })
  for (const k of ['RESEND_API_KEY', 'BK_FROM', 'BK_SITE_URL', 'BK_UNSUB_SECRET']) if (!env(k)) return json(500, { error: `The newsletter is not set up yet (${k} is missing).` })

  const site = env('BK_SITE_URL').replace(/\/+$/, '')
  const fn = `${env('SUPABASE_URL')}/functions/v1/bk-newsletter`
  const mailFor = async (n: any, to: { id: string; email: string }, test: boolean) => {
    const tok = await unsubscribeToken(to.id)
    const m = renderNewsletter({ subject: (test ? '[Test] ' : '') + n.subject, preheader: n.preheader, body: n.body },
      { siteUrl: site, unsubscribeUrl: `${site}/#unsubscribe-${tok}`, canReply: !!env('BK_REPLY_TO') })
    return { from: env('BK_FROM'), to: [to.email], subject: m.subject, html: m.html, text: m.text, ...(env('BK_REPLY_TO') ? { reply_to: env('BK_REPLY_TO') } : {}),
      headers: { 'List-Unsubscribe': `<${fn}?u=${tok}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      tags: [{ name: 'campaign', value: test ? 'newsletter-test' : n.campaign }] }
  }
  const resend = (mails: unknown[], key: string) => fetch('https://api.resend.com/emails/batch', { method: 'POST',
    headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json', 'Idempotency-Key': key }, body: JSON.stringify(mails) })

  if (body.test) {
    const r = await db(`bk_newsletters?id=eq.${id}&select=*`); const n = r.ok ? (await r.json())[0] : null
    if (!n) return json(404, { error: 'No such issue.' })
    const res = await resend([await mailFor(n, me, true)], `bk-nl-test-${id}-${Date.now()}`)
    return res.ok ? json(200, { sent: 1, test: true }) : json(502, { error: 'The email service refused the test.', status: res.status })
  }

  // claim the draft, so a second press (or a second tab) cannot send it twice
  const c = await db(`bk_newsletters?id=eq.${id}&status=eq.draft`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ status: 'sending' }) })
  const n = c.ok ? (await c.json())[0] : null
  if (!n) return json(409, { error: 'This issue is already sent or being sent.' })
  const lr = await db('bk_profiles?email_opt_in=is.true&email=not.is.null&select=id,email')
  const list: { id: string; email: string }[] = lr.ok ? await lr.json() : []
  let sent = 0, failed = 0
  for (let i = 0; i < list.length; i += 100) {
    const part = list.slice(i, i + 100)
    const res = await resend(await Promise.all(part.map(p => mailFor(n, p, false))), `bk-nl-${id}-${i}`)
    if (res.ok) sent += part.length; else failed += part.length
  }
  const done = sent > 0 || !list.length
  await db(`bk_newsletters?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(done ? { status: 'sent', sent_at: new Date().toISOString(), sent_count: sent } : { status: 'draft' }) })
  return done ? json(200, { sent, failed }) : json(502, { error: 'The email service refused the send. Nothing went out; the issue is back to draft.' })
}

if (typeof Deno !== 'undefined' && typeof Deno.serve === 'function') Deno.serve(handle)
