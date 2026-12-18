// Supabase Edge Function: the kitchen's card actions at pickup. Kitchen accounts only (staff with the authenticator
// code: the database's bk_is_staff(), checked with the caller's own sign-in). POST {action, order_id, ...}:
//   reader_charge  puts what is still owed on the card reader (Stripe Terminal, server-driven) for the customer to tap
//   reader_status  how the reader is doing; once Stripe says the payment succeeded it is written down at once, so the
//                  order turns paid even if the webhook is slow (the webhook then finds it "already recorded")
//   reader_cancel  clears the reader (the customer changed their mind, or wants to pay another way)
//   card_refund    gives card money back through Stripe, off the order's own card payment ({amount_cents})
// Zelle, Cash App and cash refunds don't come here: the Kitchen page records them with bk_refund_order.
// Deploy with --no-verify-jwt (the function checks the sign-in itself). Secrets: STRIPE_SECRET_KEY (a restricted key
// with PaymentIntents, Terminal and Refunds write), STRIPE_READER_ID (tmr_..., the reader at pickup), BK_SITE_URL.
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase. Setup: web/docs/STRIPE.md.
// Only the order id and code go to Stripe; nothing about the customer.
import { cannotPay, readerIntentForm, readerState, STRIPE_VERSION, type CardOrder } from '../_shared/stripe.ts'

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Promise<Response>): unknown }
const env = (k: string) => Deno.env.get(k) ?? ''
const CORS = { 'Access-Control-Allow-Origin': (() => { try { return new URL(env('BK_SITE_URL')).origin } catch { return 'null' } })(), Vary: 'Origin', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PI = /^pi_[A-Za-z0-9]+$/

async function stripe(path: string, form?: URLSearchParams, idem?: string): Promise<{ ok: boolean; body: any }> {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: form ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${env('STRIPE_SECRET_KEY')}`, 'Stripe-Version': STRIPE_VERSION,
      ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}), ...(idem ? { 'Idempotency-Key': idem } : {}) },
    body: form?.toString(),
  })
  return { ok: r.ok, body: await r.json().catch(() => ({})) }
}

async function service(fn: string, args: Record<string, unknown>): Promise<boolean> {
  const key = env('SUPABASE_SERVICE_ROLE_KEY')
  const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/${fn}`, { method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args) })
  return r.ok
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (req.method !== 'POST') return json(405, { error: 'POST only' })
  if (!env('STRIPE_SECRET_KEY')) return json(503, { error: 'Card payments are not switched on yet (web/docs/STRIPE.md).' })
  const auth = req.headers.get('authorization') ?? ''
  if (!auth.startsWith('Bearer ')) return json(401, { error: 'Sign in with the kitchen account.' })
  const asCaller = (path: string, init: RequestInit = {}) => fetch(`${env('SUPABASE_URL')}${path}`, { ...init,
    headers: { apikey: env('SUPABASE_ANON_KEY'), Authorization: auth, 'Content-Type': 'application/json' } })
  const staff = await asCaller('/rest/v1/rpc/bk_is_staff', { method: 'POST', body: '{}' })
  if (!staff.ok || (await staff.json()) !== true) return json(403, { error: 'Kitchen accounts only, with the authenticator code.' })

  let body: { action?: string; order_id?: string; payment_intent?: string; amount_cents?: number }
  try { body = await req.json() } catch { return json(400, { error: 'bad json' }) }
  const reader = env('STRIPE_READER_ID')
  if (body.action === 'reader_cancel') {
    if (!reader) return json(503, { error: 'No card reader is set up yet.' })
    const c = await stripe(`terminal/readers/${encodeURIComponent(reader)}/cancel_action`, new URLSearchParams())
    return c.ok ? json(200, { state: 'idle', message: 'The reader is clear.' }) : json(409, { error: c.body?.error?.message ?? 'The reader could not be cleared. If the customer already tapped, wait a few seconds.' })
  }
  if (!body.order_id || !UUID.test(body.order_id)) return json(400, { error: 'order_id required' })

  const r = await asCaller(`/rest/v1/bk_orders?id=eq.${body.order_id}&select=id,code,status,total_cents,payment_status,bk_transactions(kind,method,amount_cents,provider_ref,created_at)`)
  if (!r.ok) return json(502, { error: `database ${r.status}` })
  const row = (await r.json())[0]
  if (!row) return json(404, { error: 'No such order.' })
  const txs: any[] = row.bk_transactions ?? []
  const paid = txs.reduce((s, t) => s + (t.kind === 'payment' ? t.amount_cents : t.kind === 'refund' ? -Math.abs(t.amount_cents) : 0), 0)
  const order: CardOrder = { id: row.id, code: row.code, totalCents: row.total_cents, paidCents: paid, status: row.status, paymentStatus: row.payment_status }

  if (body.action === 'reader_charge') {
    if (!reader) return json(503, { error: 'No card reader is set up yet.' })
    const why = cannotPay(order); if (why) return json(409, { error: why })
    // the same order and amount within a day gets the same payment back, so a declined card is tried again on it
    const pi = await stripe('payment_intents', readerIntentForm(order), `bk-reader-${order.id}-${order.totalCents - order.paidCents}`)
    if (!pi.ok) return json(502, { error: 'The reader payment could not be started.', detail: pi.body?.error?.message ?? null })
    const go = await stripe(`terminal/readers/${encodeURIComponent(reader)}/process_payment_intent`,
      new URLSearchParams({ payment_intent: pi.body.id, 'process_config[enable_customer_cancellation]': 'true' }))
    if (!go.ok) {
      const code = go.body?.error?.code
      return json(409, { error: code === 'terminal_reader_offline' ? 'The reader is offline. Check it is on and on the wifi.'
        : code === 'terminal_reader_busy' ? 'The reader is busy. Wait for it, or clear it first.' : go.body?.error?.message ?? 'The reader did not respond.' })
    }
    return json(200, { payment_intent: pi.body.id, ...readerState(go.body, pi.body.id) })
  }

  if (body.action === 'reader_status') {
    if (!body.payment_intent || !PI.test(body.payment_intent)) return json(400, { error: 'payment_intent required' })
    const pi = await stripe(`payment_intents/${body.payment_intent}`)
    if (!pi.ok || pi.body?.metadata?.order_id !== order.id) return json(404, { error: 'That reader payment is not for this order.' })
    if (pi.body.status === 'succeeded') {
      await service('bk_record_card_payment', { p_order: order.id, p_amount_cents: pi.body.amount_received, p_ref: pi.body.id, p_note: 'Card reader' })
      return json(200, { state: 'done', message: 'Paid on the reader.' })
    }
    const rd = reader ? await stripe(`terminal/readers/${encodeURIComponent(reader)}`) : { ok: false, body: null }
    return json(200, rd.ok ? readerState(rd.body, pi.body.id) : { state: 'waiting', message: 'Waiting for the card on the reader.' })
  }

  if (body.action === 'card_refund') {
    const amount = Math.round(Number(body.amount_cents))
    if (!(amount > 0)) return json(400, { error: 'How much should go back?' })
    if (amount > paid) return json(409, { error: `Only ${(paid / 100).toFixed(2)} dollars was paid on this order.` })
    const cards = txs.filter(t => t.kind === 'payment' && typeof t.provider_ref === 'string' && t.provider_ref.startsWith('pi_'))
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    const from = cards.find(t => t.amount_cents >= amount)
    if (!from) return json(409, { error: cards.length ? 'That is more than any one card payment on this order. Refund it in two parts.' : 'This order has no card payment through Stripe. Record a Zelle, Cash App or cash refund instead.' })
    const done = txs.filter(t => t.kind === 'refund').length
    const re = await stripe('refunds', new URLSearchParams({ payment_intent: from.provider_ref, amount: String(amount), 'metadata[order_id]': order.id }),
      `bk-refund-${order.id}-${amount}-${done}`)
    if (!re.ok) return json(502, { error: re.body?.error?.message ?? 'Stripe did not take the refund.' })
    if (re.body.status === 'succeeded') await service('bk_record_stripe_refund', { p_payment_ref: from.provider_ref, p_refund_ref: re.body.id, p_amount_cents: amount, p_note: 'Stripe refund' })
    return json(200, { status: re.body.status, message: re.body.status === 'succeeded' ? 'Refunded to the card.' : 'Stripe is sending the refund. It shows here once it goes through.' })
  }
  return json(400, { error: 'action is reader_charge, reader_status, reader_cancel or card_refund' })
}

if (typeof Deno !== 'undefined' && typeof Deno.serve === 'function') Deno.serve(handle)
