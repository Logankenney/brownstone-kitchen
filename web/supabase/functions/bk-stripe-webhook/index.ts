// Supabase Edge Function: Stripe calls this whenever card money moves, and the store writes it down.
// Every request is checked against Stripe's signature (STRIPE_WEBHOOK_SECRET, the endpoint's whsec_ secret) before
// anything is read from it. What it acts on (WEBHOOK_EVENTS in _shared/stripe.ts; web/docs/STRIPE.md lists them):
//   - a card paid online (checkout.session.*) or on the card reader at pickup (payment_intent.succeeded):
//     bk_record_card_payment, one row per Stripe payment however often Stripe repeats the event; the order turns paid
//   - a refund that went through (refund.created / refund.updated, status succeeded), however it was started (the
//     Kitchen page, the card reader or Stripe's own dashboard): bk_record_stripe_refund, one row per refund
//   - a dispute (charge.dispute.created / closed), a failed refund or a declined card: bk_note_payment_issue, which
//     puts a note in the kitchen's activity log; a dispute closed as lost is also written down like a refund
// The database functions are in supabase/migrations/20261217100000_brownstone_card_payments.sql and
// 20261217110000_brownstone_transactions.sql; only the service role may run them.
// Deploy with --no-verify-jwt (Stripe sends no Supabase sign-in). Secrets: STRIPE_WEBHOOK_SECRET.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase. Nothing about the customer is stored or logged.
import { doneRefund, paidIntent, paidSession, paymentIssue, verifyStripeSignature } from '../_shared/stripe.ts'

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Promise<Response>): unknown }
const env = (k: string) => Deno.env.get(k) ?? ''
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

async function rpc(fn: string, args: Record<string, unknown>): Promise<{ ok: boolean; status: number; result?: unknown }> {
  const key = env('SUPABASE_SERVICE_ROLE_KEY')
  const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args),
  })
  return r.ok ? { ok: true, status: r.status, result: await r.json() } : { ok: false, status: r.status }
}
// a database error gets a 500 so Stripe tries again later (it retries for up to three days)
const reply = (r: { ok: boolean; status: number; result?: unknown }) => r.ok ? json(200, { result: r.result }) : json(500, { error: `database ${r.status}` })

export async function handle(req: Request): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: 'POST only' })
  const raw = await req.text()   // the exact bytes Stripe signed; parse only after the check
  if (!(await verifyStripeSignature(raw, req.headers.get('stripe-signature') ?? '', env('STRIPE_WEBHOOK_SECRET')))) return json(400, { error: 'bad signature' })
  let event: any
  try { event = JSON.parse(raw) } catch { return json(400, { error: 'bad json' }) }
  if (event.livemode === false && env('STRIPE_LIVE_ONLY') === '1') return json(200, { skipped: 'test-mode event' })

  const paid = paidSession(event)
  if (paid) return reply(await rpc('bk_record_card_payment', { p_order: paid.orderId, p_amount_cents: paid.amountCents, p_ref: paid.ref, p_note: 'Stripe' }))
  const pi = paidIntent(event)
  if (pi) return reply(await rpc('bk_record_card_payment', { p_order: pi.orderId, p_amount_cents: pi.amountCents, p_ref: pi.ref, p_note: pi.inPerson ? 'Card reader' : 'Stripe' }))
  const refund = doneRefund(event)
  if (refund) return reply(await rpc('bk_record_stripe_refund', { p_payment_ref: refund.paymentRef, p_refund_ref: refund.refundRef, p_amount_cents: refund.amountCents, p_note: 'Stripe refund' }))
  const issue = paymentIssue(event)
  if (issue) {
    if (issue.lost) {
      const r = await rpc('bk_record_stripe_refund', { p_payment_ref: issue.lost.paymentRef, p_refund_ref: issue.lost.refundRef, p_amount_cents: issue.lost.amountCents, p_note: 'Card dispute lost' })
      if (!r.ok) return reply(r)
    }
    return reply(await rpc('bk_note_payment_issue', { p_kind: issue.kind, p_ref: issue.ref, p_payment_ref: issue.paymentRef, p_amount_cents: issue.amountCents, p_reason: issue.reason.slice(0, 80) }))
  }
  return json(200, { skipped: event?.type ?? 'unknown' })   // not ours to act on; 2xx so Stripe stops retrying
}

if (typeof Deno !== 'undefined' && typeof Deno.serve === 'function') Deno.serve(handle)
