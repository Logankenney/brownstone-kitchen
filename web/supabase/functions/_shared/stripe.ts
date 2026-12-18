// Card payments through Stripe Checkout: the pieces both functions share, kept free of Deno so node --test can run them
// (web/supabase/functions/_shared/stripe.test.ts). No Stripe library: two plain HTTPS calls and one signature check.
// Logan 2026-12-17 chose Stripe ("Which card processor ...?" card). It stays off until he connects his own account
// (web/docs/STRIPE.md) and switches "Take cards" on in the Kitchen page's Site text tab.

/** What a customer's order needs for a Checkout Session. Amounts are cents. */
export interface CardOrder { id: string; code: string; totalCents: number; paidCents: number; status: string; paymentStatus: string }

/** Why an order can't be paid by card right now, in words for the customer; null when it can. */
export function cannotPay(o: CardOrder): string | null {
  if (o.status === 'cancelled') return 'This order is cancelled.'
  if (o.paymentStatus !== 'pay_at_pickup') return 'This order is already paid.'
  if (o.totalCents - o.paidCents < 50) return 'Nothing is left to pay on this order.'   // Stripe's smallest US charge is $0.50
  return null
}

/** The form body for POST https://api.stripe.com/v1/checkout/sessions. Stripe asks for the card and email itself, so
 *  nothing about the customer is sent from here: only the order id and code, so the payment can be matched. */
export function checkoutForm(o: CardOrder, siteUrl: string): URLSearchParams {
  const base = siteUrl.replace(/\/+$/, '') + '/'
  const back = `${base}#order-${encodeURIComponent(o.code)}`
  const f = new URLSearchParams()
  f.set('mode', 'payment')
  f.set('line_items[0][quantity]', '1')
  f.set('line_items[0][price_data][currency]', 'usd')
  f.set('line_items[0][price_data][unit_amount]', String(o.totalCents - o.paidCents))
  f.set('line_items[0][price_data][product_data][name]', `Brownstone Kitchen order ${o.code}`)
  f.set('client_reference_id', o.id)
  f.set('metadata[order_id]', o.id)
  f.set('metadata[order_code]', o.code)
  f.set('payment_intent_data[metadata][order_id]', o.id)
  f.set('payment_intent_data[description]', `Brownstone Kitchen order ${o.code}`)
  f.set('success_url', back)
  f.set('cancel_url', back)
  return f
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')

/** Checks a Stripe-Signature header the way Stripe documents it: HMAC-SHA256 of "<t>.<raw body>" with the endpoint's
 *  whsec_ secret, compared in constant time with every v1 entry (there are two while a secret is being rolled); other
 *  entries (v0, debug ones) are ignored; t must be within `tolerance` seconds of now. */
export async function verifyStripeSignature(rawBody: string, header: string, secret: string, nowSec = Math.floor(Date.now() / 1000), tolerance = 300): Promise<boolean> {
  if (!header || !secret) return false
  let t = NaN; const sigs: string[] = []
  for (const part of header.split(',')) {
    const i = part.indexOf('='); if (i < 0) continue
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim()
    if (k === 't') t = Number(v); else if (k === 'v1') sigs.push(v)
  }
  if (!Number.isFinite(t) || !sigs.length) return false
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const want = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${rawBody}`)))
  let match = false
  for (const s of sigs) {
    let d = s.length ^ want.length
    for (let i = 0; i < want.length; i++) d |= want.charCodeAt(i) ^ (s.charCodeAt(i) || 0)
    if (d === 0) match = true
  }
  return match && Math.abs(nowSec - t) <= tolerance
}

/** A paid Checkout Session from a webhook event, or null for anything else. Card payments complete at once
 *  (checkout.session.completed with payment_status paid); slower methods finish with async_payment_succeeded. */
export function paidSession(event: any): { orderId: string; amountCents: number; ref: string } | null {
  const t = event?.type, s = event?.data?.object
  if (!s || s.object !== 'checkout.session' || s.mode !== 'payment') return null
  if (!(t === 'checkout.session.completed' || t === 'checkout.session.async_payment_succeeded')) return null
  if (s.payment_status !== 'paid') return null
  const orderId = s.metadata?.order_id ?? s.client_reference_id
  if (typeof orderId !== 'string' || !/^[0-9a-f-]{36}$/i.test(orderId)) return null
  if (typeof s.amount_total !== 'number' || s.amount_total <= 0 || s.currency !== 'usd') return null
  const ref = typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id ?? s.id
  return { orderId, amountCents: s.amount_total, ref }
}

// ── Swipe at pickup, refunds and disputes (Logan 2026-12-17: "draft swipe and all transaction processes") ──────────
// The card reader is a Stripe Terminal smart reader (S700 or WisePOS E) driven from the server: the Kitchen page asks
// bk-kitchen-pay to put an order's amount on the reader, the customer taps or inserts, and Stripe reports back.

/** The API version these calls are written against, sent on every request so an account upgrade can't change them. */
export const STRIPE_VERSION = '2026-11-18.endive'

const isOrderId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v)
const idOf = (v: any): string | null => typeof v === 'string' ? v : typeof v?.id === 'string' ? v.id : null

/** The form body for POST /v1/payment_intents that the reader then collects. Only the order id and code go to Stripe. */
export function readerIntentForm(o: CardOrder): URLSearchParams {
  const f = new URLSearchParams()
  f.set('amount', String(o.totalCents - o.paidCents))
  f.set('currency', 'usd')
  f.append('allowed_payment_method_types[]', 'card_present')
  f.set('capture_method', 'automatic')
  f.set('description', `Brownstone Kitchen order ${o.code}`)
  f.set('metadata[order_id]', o.id)
  f.set('metadata[order_code]', o.code)
  f.set('metadata[source]', 'reader')
  return f
}

/** A succeeded PaymentIntent that carries one of our order ids (a reader payment, or the intent behind a Checkout
 *  payment: both give the same pi_ reference, so the second one to arrive is "already recorded"). */
export function paidIntent(event: any): { orderId: string; amountCents: number; ref: string; inPerson: boolean } | null {
  const p = event?.data?.object
  if (event?.type !== 'payment_intent.succeeded' || p?.object !== 'payment_intent' || p.status !== 'succeeded') return null
  if (!isOrderId(p.metadata?.order_id) || p.currency !== 'usd') return null
  const amount = p.amount_received ?? p.amount
  if (typeof amount !== 'number' || amount <= 0) return null
  return { orderId: p.metadata.order_id, amountCents: amount, ref: p.id, inPerson: (p.payment_method_types ?? []).includes('card_present') }
}

/** A refund that has gone through, from refund.created or refund.updated: the pi_ it came off, its own re_ id, cents. */
export function doneRefund(event: any): { paymentRef: string; refundRef: string; amountCents: number } | null {
  const r = event?.data?.object
  if (!(event?.type === 'refund.created' || event?.type === 'refund.updated') || r?.object !== 'refund') return null
  if (r.status !== 'succeeded' || typeof r.amount !== 'number' || r.amount <= 0 || r.currency !== 'usd') return null
  const pi = idOf(r.payment_intent); if (!pi || typeof r.id !== 'string') return null
  return { paymentRef: pi, refundRef: r.id, amountCents: r.amount }
}

/** Something the kitchen should know about a card payment that is not money in or out on its own: a dispute opened or
 *  closed, a refund that failed, a card that was declined. `lost` is set when a dispute closed against us: the money
 *  has gone back to the cardholder, so it is written down like a refund (its reference is the dispute's du_ id). */
export interface PaymentIssue { kind: 'dispute' | 'dispute_won' | 'dispute_lost' | 'refund_failed' | 'card_declined'; ref: string; paymentRef: string | null; amountCents: number; reason: string; lost?: { paymentRef: string; refundRef: string; amountCents: number } }
export function paymentIssue(event: any): PaymentIssue | null {
  const t = event?.type, o = event?.data?.object
  if (!o) return null
  if ((t === 'charge.dispute.created' || t === 'charge.dispute.closed') && o.object === 'dispute') {
    const pi = idOf(o.payment_intent), amount = typeof o.amount === 'number' ? o.amount : 0
    if (t === 'charge.dispute.created') return { kind: 'dispute', ref: o.id, paymentRef: pi, amountCents: amount, reason: String(o.reason ?? '') }
    if (o.status === 'won') return { kind: 'dispute_won', ref: o.id, paymentRef: pi, amountCents: amount, reason: String(o.reason ?? '') }
    if (o.status === 'lost') return { kind: 'dispute_lost', ref: o.id, paymentRef: pi, amountCents: amount, reason: String(o.reason ?? ''),
      lost: pi && amount > 0 ? { paymentRef: pi, refundRef: o.id, amountCents: amount } : undefined }
    return null
  }
  if (t === 'refund.failed' && o.object === 'refund')
    return { kind: 'refund_failed', ref: o.id, paymentRef: idOf(o.payment_intent), amountCents: o.amount ?? 0, reason: String(o.failure_reason ?? '') }
  if (t === 'payment_intent.payment_failed' && o.object === 'payment_intent' && isOrderId(o.metadata?.order_id)) {
    const e = o.last_payment_error ?? {}
    // a decline code and Stripe's short words only: never the card, the person or the email
    return { kind: 'card_declined', ref: `${o.id}:${e.charge ?? event.id ?? ''}`, paymentRef: o.id, amountCents: o.amount ?? 0, reason: String(e.decline_code ?? e.code ?? '') }
  }
  return null
}

/** Every event the webhook acts on, for STRIPE.md and the test that keeps the two in step. */
export const WEBHOOK_EVENTS = ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'payment_intent.succeeded',
  'payment_intent.payment_failed', 'refund.created', 'refund.updated', 'refund.failed', 'charge.dispute.created', 'charge.dispute.closed'] as const

/** What the Kitchen page shows while the reader works, from a Reader object's action. */
export function readerState(reader: any, pi: string): { state: 'waiting' | 'done' | 'failed' | 'idle'; message: string } {
  const a = reader?.action
  if (!a || a.type !== 'process_payment_intent' || a.process_payment_intent?.payment_intent !== pi) return { state: 'idle', message: 'The reader is not working on this order.' }
  if (a.status === 'succeeded') return { state: 'done', message: 'Paid on the reader.' }
  if (a.status === 'failed') {
    const why = a.failure_code === 'customer_canceled' ? 'The customer cancelled on the reader.' :
      a.api_error?.type === 'card_error' && a.api_error.message ? a.api_error.message : a.failure_message || 'The card did not go through.'
    return { state: 'failed', message: `${why} Try again, or take another way to pay.` }
  }
  return { state: 'waiting', message: 'Waiting for the card on the reader.' }
}
