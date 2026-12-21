// Supabase Edge Function: emails the kitchen's inbox when someone new joins the waitlist or places a pre-order.
// Called by the database triggers in web/supabase/staff-alert-trigger.sql (pg_net, after the change is saved), never by
// browsers. Secrets (set with `supabase secrets set`, scripts/go-live.sh alerts does it): BK_ALERT_SECRET, BK_ALERT_TO,
// RESEND_API_KEY, BK_FROM, BK_SITE_URL. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { renderStaffAlert, type AlertItem, type AlertKind } from '../_shared/staff-alert.ts'

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Promise<Response>): unknown }
const env = (k: string) => Deno.env.get(k) ?? ''
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const KINDS: AlertKind[] = ['waitlist', 'preorder']

async function same(a: string, b: string) { // constant-time compare of the shared secret
  if (!a || !b) return false
  const enc = new TextEncoder(), [x, y] = await Promise.all([a, b].map(s => crypto.subtle.digest('SHA-256', enc.encode(s))))
  const u = new Uint8Array(x), v = new Uint8Array(y); let d = 0; for (let i = 0; i < u.length; i++) d |= u[i] ^ v[i]; return d === 0
}

export async function handle(req: Request): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: 'POST only' })
  if (!(await same(req.headers.get('x-bk-secret') ?? '', env('BK_ALERT_SECRET')))) return json(401, { error: 'unauthorized' })
  let body: { kind?: AlertKind; profile_id?: string; product_id?: string; joined?: boolean }
  try { body = await req.json() } catch { return json(400, { error: 'bad json' }) }
  const { kind, profile_id, product_id } = body
  if (!kind || !KINDS.includes(kind) || !profile_id || !UUID.test(profile_id) || (kind === 'preorder' && !(product_id && UUID.test(product_id))))
    return json(400, { error: 'kind and profile_id (and product_id for a pre-order) required' })
  const to = env('BK_ALERT_TO')
  if (!to) return json(200, { skipped: 'BK_ALERT_TO is not set' })

  const base = env('SUPABASE_URL'), key = env('SUPABASE_SERVICE_ROLE_KEY')
  const get = async (path: string, count = false) => {
    const r = await fetch(`${base}/rest/v1/${path}`, { headers: { apikey: key, Authorization: `Bearer ${key}`, ...(count ? { Prefer: 'count=exact', Range: '0-0' } : {}) } })
    if (!r.ok) throw new Error(`database ${r.status}`)
    return count ? Number((r.headers.get('content-range') ?? '*/0').split('/')[1]) || 0 : await r.json()
  }

  try {
    const prof = (await get(`bk_profiles?id=eq.${profile_id}&select=full_name,email,email_opt_in,waitlist_at,consent_source`))[0]
    if (!prof) return json(200, { skipped: 'no such member (account deleted)' })
    const listed = 'bk_profiles?select=id&email_opt_in=is.true&waitlist_at=not.is.null'
    const listSize = await get(listed, true)
    const place = prof.email_opt_in && prof.waitlist_at ? await get(`${listed}&waitlist_at=lte.${encodeURIComponent(prof.waitlist_at)}`, true) : null
    const person = { name: prof.full_name ?? '', email: prof.email ?? '', place, listSize, via: prof.consent_source ?? 'site' }

    let data: Parameters<typeof renderStaffAlert>[0]
    if (kind === 'waitlist') {
      if (!prof.email_opt_in) return json(200, { skipped: 'they left the list again' })
      data = { kind, person }
    } else {
      const rows: any[] = await get(`bk_preorders?profile_id=eq.${profile_id}&select=product_id,qty,price_cents,bk_products(name,price_cents)&order=updated_at`)
      const line = (r: any): AlertItem => ({ name: r.bk_products?.name ?? 'an item', qty: r.qty, unitCents: r.price_cents ?? r.bk_products?.price_cents ?? 0 })
      const mine = rows.find(r => r.product_id === product_id)
      if (!mine) return json(200, { skipped: 'the pre-order was taken off again' })
      const all: any[] = await get(`bk_preorders?product_id=eq.${product_id}&select=qty`)
      data = { kind, person, item: line(mine), theirs: rows.map(line), joinedWithIt: !!body.joined,
        itemTotal: { qty: all.reduce((s, r) => s + r.qty, 0), people: all.length } }
    }

    const mail = renderStaffAlert(data, env('BK_SITE_URL'))
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json',
        'Idempotency-Key': `bk-alert-${kind}-${profile_id}-${kind === 'preorder' ? product_id : prof.waitlist_at}` },
      body: JSON.stringify({ from: env('BK_FROM'), to: to.split(',').map(s => s.trim()).filter(Boolean), subject: mail.subject,
        html: mail.html, text: mail.text, tags: [{ name: 'kind', value: `alert-${kind}` }] }),
    })
    const out = await res.json().catch(() => ({}))
    if (!res.ok) return json(502, { error: 'email provider refused', status: res.status, detail: out?.message ?? null })
    return json(200, { sent: true, id: out.id ?? null })
  } catch (e) {
    console.error('bk-staff-alert:', e)   // details stay in the function log; the caller (pg_net) gets a plain answer
    return json(502, { error: 'could not read the member or pre-order' })
  }
}

if (typeof Deno !== 'undefined' && typeof Deno.serve === 'function') Deno.serve(handle)
