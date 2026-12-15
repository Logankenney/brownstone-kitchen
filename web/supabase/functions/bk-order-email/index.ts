// Supabase Edge Function: sends the customer an email when an order is reserved, ready, or cancelled.
// Called by the database trigger in web/supabase/order-email-trigger.sql (pg_net), never by browsers.
// Secrets (set with `supabase secrets set`): BK_WEBHOOK_SECRET, RESEND_API_KEY, BK_FROM, BK_PICKUP_ADDRESS, BK_SITE_URL,
// optional BK_REPLY_TO. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { renderOrderEmail, type EmailKind } from './email.ts'

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Promise<Response>): unknown }
const env = (k: string) => Deno.env.get(k) ?? ''
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const KINDS: EmailKind[] = ['confirmed', 'ready', 'cancelled']

async function same(a: string, b: string) { // constant-time compare of the shared secret
  if (!a || !b) return false
  const enc = new TextEncoder(), [x, y] = await Promise.all([a, b].map(s => crypto.subtle.digest('SHA-256', enc.encode(s))))
  const u = new Uint8Array(x), v = new Uint8Array(y); let d = 0; for (let i = 0; i < u.length; i++) d |= u[i] ^ v[i]; return d === 0
}

export async function handle(req: Request): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: 'POST only' })
  if (!(await same(req.headers.get('x-bk-secret') ?? '', env('BK_WEBHOOK_SECRET')))) return json(401, { error: 'unauthorized' })
  let body: { order_id?: string; kind?: EmailKind }
  try { body = await req.json() } catch { return json(400, { error: 'bad json' }) }
  const { order_id, kind } = body
  if (!order_id || !UUID.test(order_id) || !kind || !KINDS.includes(kind)) return json(400, { error: 'order_id and kind required' })

  const base = env('SUPABASE_URL'), key = env('SUPABASE_SERVICE_ROLE_KEY')
  const select = 'code,status,total_cents,payment_status,note,walk_in_name,bk_order_items(name,qty,unit_price_cents),bk_profiles(full_name,email),bk_pickup_slots(starts_at,ends_at),bk_releases(title)'
  let o: any = null
  for (let attempt = 0; attempt < 3 && !o?.bk_order_items?.length; attempt++) { // items land in the same transaction; retry briefly just in case
    if (attempt) await new Promise(r => setTimeout(r, 800))
    const r = await fetch(`${base}/rest/v1/bk_orders?id=eq.${order_id}&select=${encodeURIComponent(select)}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } })
    if (!r.ok) return json(502, { error: `database ${r.status}` })
    o = (await r.json())[0] ?? null
    if (!o) return json(404, { error: 'no such order' })
  }
  if (o.status !== kind) return json(200, { skipped: `order is now ${o.status}` })
  const to = o.bk_profiles?.email
  if (!to) return json(200, { skipped: 'no email on file (walk-in or phone order)' })

  const mail = renderOrderEmail(kind, {
    code: o.code, customerName: o.bk_profiles?.full_name ?? o.walk_in_name ?? '', totalCents: o.total_cents, paymentStatus: o.payment_status,
    lines: (o.bk_order_items ?? []).map((l: any) => ({ name: l.name, qty: l.qty, unitCents: l.unit_price_cents })),
    releaseTitle: o.bk_releases?.title ?? '', note: o.note, slot: o.bk_pickup_slots ? { start: o.bk_pickup_slots.starts_at, end: o.bk_pickup_slots.ends_at } : null,
  }, { pickupAddress: env('BK_PICKUP_ADDRESS'), siteUrl: env('BK_SITE_URL'), canReply: !!env('BK_REPLY_TO') })

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json', 'Idempotency-Key': `bk-${order_id}-${kind}` },
    body: JSON.stringify({ from: env('BK_FROM'), to: [to], subject: mail.subject, html: mail.html, text: mail.text, ...(env('BK_REPLY_TO') ? { reply_to: env('BK_REPLY_TO') } : {}),
      tags: [{ name: 'kind', value: kind }] }),
  })
  const out = await res.json().catch(() => ({}))
  if (!res.ok) return json(502, { error: 'email provider refused', status: res.status, detail: out?.message ?? null })
  return json(200, { sent: true, id: out.id ?? null })
}

if (typeof Deno !== 'undefined' && typeof Deno.serve === 'function') Deno.serve(handle)
