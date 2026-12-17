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
