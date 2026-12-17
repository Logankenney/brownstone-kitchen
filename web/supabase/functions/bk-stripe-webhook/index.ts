// Supabase Edge Function: Stripe calls this when a Checkout payment goes through, and the order is marked paid.
// Every request is checked against Stripe's signature (STRIPE_WEBHOOK_SECRET, the endpoint's whsec_ secret) before
// anything is read from it. The payment is written by bk_record_card_payment
// (supabase/migrations/20261217100000_brownstone_card_payments.sql), which only the service role may run: one card row
// per Stripe payment, however often Stripe repeats the event, and the order turns paid once the cards cover the total.
// Deploy with --no-verify-jwt (Stripe sends no Supabase sign-in). Secrets: STRIPE_WEBHOOK_SECRET.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase. In Stripe, send it checkout.session.completed and
// checkout.session.async_payment_succeeded only (web/docs/STRIPE.md). Nothing about the customer is stored or logged.
import { paidSession, verifyStripeSignature } from '../_shared/stripe.ts'

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Promise<Response>): unknown }
const env = (k: string) => Deno.env.get(k) ?? ''
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

export async function handle(req: Request): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: 'POST only' })
  const raw = await req.text()   // the exact bytes Stripe signed; parse only after the check
  if (!(await verifyStripeSignature(raw, req.headers.get('stripe-signature') ?? '', env('STRIPE_WEBHOOK_SECRET')))) return json(400, { error: 'bad signature' })
  let event: any
  try { event = JSON.parse(raw) } catch { return json(400, { error: 'bad json' }) }
  if (event.livemode === false && env('STRIPE_LIVE_ONLY') === '1') return json(200, { skipped: 'test-mode event' })
  const p = paidSession(event)
  if (!p) return json(200, { skipped: event?.type ?? 'unknown' })   // not ours to act on; 2xx so Stripe stops retrying

  const key = env('SUPABASE_SERVICE_ROLE_KEY')
  const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/bk_record_card_payment`, {
    method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_order: p.orderId, p_amount_cents: p.amountCents, p_ref: p.ref }),
  })
  // a database error gets a 500 so Stripe tries again later (it retries for up to three days)
  if (!r.ok) return json(500, { error: `database ${r.status}` })
  return json(200, { result: await r.json() })
}

if (typeof Deno !== 'undefined' && typeof Deno.serve === 'function') Deno.serve(handle)
