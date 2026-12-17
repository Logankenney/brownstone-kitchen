// node --test web/supabase/functions/_shared/stripe.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { cannotPay, checkoutForm, paidSession, verifyStripeSignature, type CardOrder } from './stripe.ts'

const order: CardOrder = { id: '0b6c3f0e-1d2a-4c55-9a8e-2f1b7c9d4e01', code: 'BK-2612-0007', totalCents: 4200, paidCents: 0, status: 'confirmed', paymentStatus: 'pay_at_pickup' }
const secret = 'whsec_test_secret'
const sign = (body: string, t: number, s = secret) => createHmac('sha256', s).update(`${t}.${body}`).digest('hex')

test('only unpaid, live orders can be paid by card', () => {
  assert.equal(cannotPay(order), null)
  assert.match(cannotPay({ ...order, status: 'cancelled' })!, /cancelled/)
  assert.match(cannotPay({ ...order, paymentStatus: 'paid' })!, /already paid/)
  assert.match(cannotPay({ ...order, paidCents: 4180 })!, /Nothing is left/)
})

test('the checkout session carries the order and what is left to pay, and nothing about the customer', () => {
  const f = checkoutForm({ ...order, paidCents: 1000 }, 'https://bk.test/shop/')
  assert.equal(f.get('mode'), 'payment')
  assert.equal(f.get('line_items[0][price_data][unit_amount]'), '3200')
  assert.equal(f.get('line_items[0][price_data][currency]'), 'usd')
  assert.equal(f.get('metadata[order_id]'), order.id)
  assert.equal(f.get('client_reference_id'), order.id)
  assert.equal(f.get('success_url'), 'https://bk.test/shop/#order-BK-2612-0007')
  assert.equal(f.get('cancel_url'), f.get('success_url'))
  const personal = [...f.keys()].filter(k => /(?:email|customer|phone)/.test(k) || (/(?:^|\[)name\]?$/.test(k) && !k.includes('product_data')))
  assert.deepEqual(personal, [], 'nothing about the customer is sent')
})

test('a signature Stripe made is accepted, also among other entries and while a secret is rolled', async () => {
  const body = '{"id":"evt_1","type":"checkout.session.completed"}', t = 1_800_000_000
  assert.equal(await verifyStripeSignature(body, `t=${t},v1=${sign(body, t)}`, secret, t + 10), true)
  assert.equal(await verifyStripeSignature(body, `t=${t},v1=${sign(body, t, 'whsec_old')},v1=${sign(body, t)},v0=abc,payload=12ab`, secret, t), true)
})

test('a forged, changed, old or empty signature is refused', async () => {
  const body = '{"id":"evt_1"}', t = 1_800_000_000
  assert.equal(await verifyStripeSignature(body, `t=${t},v1=${sign(body, t, 'whsec_wrong')}`, secret, t), false)
  assert.equal(await verifyStripeSignature(body + ' ', `t=${t},v1=${sign(body, t)}`, secret, t), false)
  assert.equal(await verifyStripeSignature(body, `t=${t},v1=${sign(body, t)}`, secret, t + 301), false)
  assert.equal(await verifyStripeSignature(body, `t=${t},v0=${sign(body, t)}`, secret, t), false)
  assert.equal(await verifyStripeSignature(body, '', secret, t), false)
  assert.equal(await verifyStripeSignature(body, `t=${t},v1=${sign(body, t)}`, '', t), false)
})

test('only a paid checkout session for an order becomes a payment', () => {
  const s = { object: 'checkout.session', mode: 'payment', payment_status: 'paid', amount_total: 4200, currency: 'usd', payment_intent: 'pi_123', metadata: { order_id: order.id }, id: 'cs_1' }
  assert.deepEqual(paidSession({ type: 'checkout.session.completed', data: { object: s } }), { orderId: order.id, amountCents: 4200, ref: 'pi_123' })
  assert.deepEqual(paidSession({ type: 'checkout.session.async_payment_succeeded', data: { object: s } })?.ref, 'pi_123')
  assert.equal(paidSession({ type: 'checkout.session.completed', data: { object: { ...s, payment_status: 'unpaid' } } }), null)
  assert.equal(paidSession({ type: 'checkout.session.expired', data: { object: s } }), null)
  assert.equal(paidSession({ type: 'checkout.session.completed', data: { object: { ...s, metadata: { order_id: 'x' }, client_reference_id: null } } }), null)
  assert.equal(paidSession({ type: 'checkout.session.completed', data: { object: { ...s, currency: 'eur' } } }), null)
  assert.equal(paidSession({ type: 'payment_intent.succeeded', data: { object: { object: 'payment_intent' } } }), null)
})

// the two functions end to end, with Supabase and Stripe stood in by a fake fetch
const ENV: Record<string, string> = { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: secret, BK_SITE_URL: 'https://bk.test/', SUPABASE_URL: 'https://db.test', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service' }
;(globalThis as any).Deno = { env: { get: (k: string) => ENV[k] } }
const calls: { url: string; init: any }[] = []
let reply: (url: string, init: any) => Response = () => new Response('[]')
globalThis.fetch = (async (url: any, init: any) => { calls.push({ url: String(url), init }); return reply(String(url), init) }) as any

test('the webhook records a signed, paid session through the service-role function, and refuses an unsigned one', async () => {
  const { handle } = await import('../bk-stripe-webhook/index.ts')
  const event = { id: 'evt_9', type: 'checkout.session.completed', livemode: false, data: { object: { object: 'checkout.session', id: 'cs_9', mode: 'payment', payment_status: 'paid', amount_total: 4200, currency: 'usd', payment_intent: 'pi_9', metadata: { order_id: order.id } } } }
  const body = JSON.stringify(event), t = Math.floor(Date.now() / 1000)
  calls.length = 0; reply = () => new Response('"paid"')
  let r = await handle(new Request('https://fn.test', { method: 'POST', body, headers: { 'stripe-signature': `t=${t},v1=${sign(body, t)}` } }))
  assert.equal(r.status, 200)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://db.test/rest/v1/rpc/bk_record_card_payment')
  assert.equal(calls[0].init.headers.Authorization, 'Bearer service')
  assert.deepEqual(JSON.parse(calls[0].init.body), { p_order: order.id, p_amount_cents: 4200, p_ref: 'pi_9' })
  calls.length = 0
  r = await handle(new Request('https://fn.test', { method: 'POST', body, headers: { 'stripe-signature': `t=${t},v1=${sign(body, t, 'whsec_other')}` } }))
  assert.equal(r.status, 400); assert.equal(calls.length, 0)
  reply = () => new Response('{}', { status: 503 })
  r = await handle(new Request('https://fn.test', { method: 'POST', body, headers: { 'stripe-signature': `t=${t},v1=${sign(body, t)}` } }))
  assert.equal(r.status, 500, 'a database failure asks Stripe to try again')
})

test('checkout reads the order with the customer\'s own sign-in and returns Stripe\'s page', async () => {
  const { handle } = await import('../bk-card-checkout/index.ts')
  calls.length = 0
  reply = url => url.startsWith('https://db.test/') ? new Response(JSON.stringify([{ id: order.id, code: order.code, status: 'confirmed', total_cents: 4200, payment_status: 'pay_at_pickup', bk_transactions: [] }]))
    : new Response(JSON.stringify({ id: 'cs_1', url: 'https://checkout.stripe.com/c/pay/cs_1' }))
  let r = await handle(new Request('https://fn.test', { method: 'POST', body: JSON.stringify({ order_id: order.id }), headers: { authorization: 'Bearer user-token' } }))
  assert.equal(r.status, 200)
  assert.equal((await r.json()).url, 'https://checkout.stripe.com/c/pay/cs_1')
  assert.equal(calls[0].init.headers.Authorization, 'Bearer user-token', 'the order is read as the customer, never with the service key')
  assert.equal(calls[1].url, 'https://api.stripe.com/v1/checkout/sessions')
  assert.equal(calls[1].init.headers.Authorization, 'Bearer sk_test_x')
  assert.match(calls[1].init.headers['Idempotency-Key'], /^bk-checkout-/)
  assert.equal(new URLSearchParams(calls[1].init.body).get('line_items[0][price_data][unit_amount]'), '4200')
  r = await handle(new Request('https://fn.test', { method: 'POST', body: JSON.stringify({ order_id: order.id }) }))
  assert.equal(r.status, 401)
  reply = () => new Response(JSON.stringify([{ id: order.id, code: order.code, status: 'confirmed', total_cents: 4200, payment_status: 'paid', bk_transactions: [{ kind: 'payment', amount_cents: 4200 }] }]))
  r = await handle(new Request('https://fn.test', { method: 'POST', body: JSON.stringify({ order_id: order.id }), headers: { authorization: 'Bearer user-token' } }))
  assert.equal(r.status, 409)
})
