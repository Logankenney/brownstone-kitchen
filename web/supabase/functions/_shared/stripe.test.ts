// node --test web/supabase/functions/_shared/stripe.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { cannotPay, checkoutForm, doneRefund, paidIntent, paidSession, paymentIssue, readerIntentForm, readerState, verifyStripeSignature, WEBHOOK_EVENTS, type CardOrder } from './stripe.ts'
import { readFileSync } from 'node:fs'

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

test('the reader payment asks for a tapped or inserted card for what is left, and nothing about the customer', () => {
  const f = readerIntentForm({ ...order, paidCents: 200 })
  assert.equal(f.get('amount'), '4000')
  assert.deepEqual(f.getAll('allowed_payment_method_types[]'), ['card_present'])
  assert.equal(f.get('capture_method'), 'automatic')
  assert.equal(f.get('metadata[order_id]'), order.id)
  assert.deepEqual([...f.keys()].filter(k => /email|customer|phone|name/.test(k)), [])
})

test('a succeeded payment intent for an order is a payment; the reader ones say so', () => {
  const p = { object: 'payment_intent', id: 'pi_r1', status: 'succeeded', amount: 4200, amount_received: 4200, currency: 'usd', payment_method_types: ['card_present'], metadata: { order_id: order.id } }
  assert.deepEqual(paidIntent({ type: 'payment_intent.succeeded', data: { object: p } }), { orderId: order.id, amountCents: 4200, ref: 'pi_r1', inPerson: true })
  assert.equal(paidIntent({ type: 'payment_intent.succeeded', data: { object: { ...p, payment_method_types: ['card'] } } })?.inPerson, false)
  assert.equal(paidIntent({ type: 'payment_intent.succeeded', data: { object: { ...p, metadata: {} } } }), null, 'not one of ours')
  assert.equal(paidIntent({ type: 'payment_intent.created', data: { object: p } }), null)
})

test('only a refund that went through is money out; a failed one, a dispute and a decline are notes', () => {
  const re = { object: 'refund', id: 're_1', status: 'succeeded', amount: 1000, currency: 'usd', payment_intent: 'pi_9' }
  assert.deepEqual(doneRefund({ type: 'refund.created', data: { object: re } }), { paymentRef: 'pi_9', refundRef: 're_1', amountCents: 1000 })
  assert.equal(doneRefund({ type: 'refund.created', data: { object: { ...re, status: 'pending' } } }), null)
  assert.equal(doneRefund({ type: 'refund.updated', data: { object: { ...re, payment_intent: { id: 'pi_9' } } } })?.paymentRef, 'pi_9')
  assert.equal(paymentIssue({ type: 'refund.failed', data: { object: { ...re, status: 'failed', failure_reason: 'expired_or_canceled_card' } } })?.kind, 'refund_failed')
  const du = { object: 'dispute', id: 'du_1', amount: 4200, payment_intent: 'pi_9', reason: 'fraudulent', status: 'needs_response' }
  assert.deepEqual(paymentIssue({ type: 'charge.dispute.created', data: { object: du } }), { kind: 'dispute', ref: 'du_1', paymentRef: 'pi_9', amountCents: 4200, reason: 'fraudulent' })
  assert.equal(paymentIssue({ type: 'charge.dispute.closed', data: { object: { ...du, status: 'won' } } })?.kind, 'dispute_won')
  assert.deepEqual(paymentIssue({ type: 'charge.dispute.closed', data: { object: { ...du, status: 'lost' } } })?.lost, { paymentRef: 'pi_9', refundRef: 'du_1', amountCents: 4200 })
  const declined = paymentIssue({ id: 'evt_d', type: 'payment_intent.payment_failed', data: { object: { object: 'payment_intent', id: 'pi_r2', amount: 4200, metadata: { order_id: order.id }, last_payment_error: { decline_code: 'insufficient_funds', payment_method: { billing_details: { email: 'x@y.z' } } } } } })
  assert.equal(declined?.reason, 'insufficient_funds'); assert.doesNotMatch(JSON.stringify(declined), /@/)
})

test('the reader state reads as plain words for the kitchen', () => {
  const a = (x: any) => ({ action: { type: 'process_payment_intent', process_payment_intent: { payment_intent: 'pi_1' }, ...x } })
  assert.equal(readerState(a({ status: 'in_progress' }), 'pi_1').state, 'waiting')
  assert.equal(readerState(a({ status: 'succeeded' }), 'pi_1').state, 'done')
  assert.match(readerState(a({ status: 'failed', failure_code: 'customer_canceled' }), 'pi_1').message, /customer cancelled/)
  assert.match(readerState(a({ status: 'failed', api_error: { type: 'card_error', message: 'Your card has insufficient funds.' } }), 'pi_1').message, /insufficient/)
  assert.equal(readerState(a({ status: 'succeeded' }), 'pi_other').state, 'idle')
  assert.equal(readerState({ action: null }, 'pi_1').state, 'idle')
})

test('the setup guide lists every event the webhook acts on', () => {
  const doc = readFileSync(new URL('../../../docs/STRIPE.md', import.meta.url), 'utf8')
  for (const e of WEBHOOK_EVENTS) assert.ok(doc.includes('`' + e + '`'), `STRIPE.md is missing ${e}`)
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
  assert.deepEqual(JSON.parse(calls[0].init.body), { p_order: order.id, p_amount_cents: 4200, p_ref: 'pi_9', p_note: 'Stripe' })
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

test('the webhook writes refunds, reader payments and disputes through the service-role functions', async () => {
  const { handle } = await import('../bk-stripe-webhook/index.ts')
  const send = (event: any) => { const body = JSON.stringify(event), t = Math.floor(Date.now() / 1000)
    return handle(new Request('https://fn.test', { method: 'POST', body, headers: { 'stripe-signature': `t=${t},v1=${sign(body, t)}` } })) }
  reply = () => new Response('"ok"')
  calls.length = 0
  await send({ type: 'payment_intent.succeeded', data: { object: { object: 'payment_intent', id: 'pi_r1', status: 'succeeded', amount_received: 4200, currency: 'usd', payment_method_types: ['card_present'], metadata: { order_id: order.id } } } })
  assert.equal(calls[0].url, 'https://db.test/rest/v1/rpc/bk_record_card_payment'); assert.equal(JSON.parse(calls[0].init.body).p_note, 'Card reader')
  calls.length = 0
  await send({ type: 'refund.created', data: { object: { object: 'refund', id: 're_1', status: 'succeeded', amount: 1000, currency: 'usd', payment_intent: 'pi_r1' } } })
  assert.equal(calls[0].url, 'https://db.test/rest/v1/rpc/bk_record_stripe_refund')
  assert.deepEqual(JSON.parse(calls[0].init.body), { p_payment_ref: 'pi_r1', p_refund_ref: 're_1', p_amount_cents: 1000, p_note: 'Stripe refund' })
  calls.length = 0
  await send({ type: 'charge.dispute.closed', data: { object: { object: 'dispute', id: 'du_1', amount: 4200, payment_intent: 'pi_r1', reason: 'fraudulent', status: 'lost' } } })
  assert.deepEqual(calls.map(c => c.url.split('/').pop()), ['bk_record_stripe_refund', 'bk_note_payment_issue'], 'a lost dispute is money out, then a note')
  calls.length = 0
  const r = await send({ type: 'customer.created', data: { object: { object: 'customer' } } })
  assert.equal(r.status, 200); assert.equal(calls.length, 0)
})

test('the kitchen card actions are for kitchen accounts only, and put what is owed on the reader', async () => {
  ENV.STRIPE_READER_ID = 'tmr_test'
  const { handle } = await import('../bk-kitchen-pay/index.ts')
  const post = (b: any, auth = 'Bearer staff-token') => handle(new Request('https://fn.test', { method: 'POST', body: JSON.stringify(b), headers: { authorization: auth } }))
  calls.length = 0
  reply = url => new Response(url.endsWith('/rpc/bk_is_staff') ? 'false' : '[]')
  let r = await post({ action: 'reader_charge', order_id: order.id }, 'Bearer customer-token')
  assert.equal(r.status, 403); assert.equal(calls.length, 1)
  calls.length = 0
  reply = url => url.endsWith('/rpc/bk_is_staff') ? new Response('true')
    : url.startsWith('https://db.test/rest/v1/bk_orders') ? new Response(JSON.stringify([{ id: order.id, code: order.code, status: 'ready', total_cents: 4200, payment_status: 'pay_at_pickup', bk_transactions: [] }]))
    : url.endsWith('/v1/payment_intents') ? new Response(JSON.stringify({ id: 'pi_r1', status: 'requires_payment_method' }))
    : new Response(JSON.stringify({ id: 'tmr_test', action: { type: 'process_payment_intent', status: 'in_progress', process_payment_intent: { payment_intent: 'pi_r1' } } }))
  r = await post({ action: 'reader_charge', order_id: order.id })
  assert.equal(r.status, 200)
  const out = await r.json(); assert.equal(out.state, 'waiting'); assert.equal(out.payment_intent, 'pi_r1')
  const pi = calls.find(c => c.url.endsWith('/v1/payment_intents'))!
  assert.equal(new URLSearchParams(pi.init.body).get('amount'), '4200'); assert.match(pi.init.headers['Idempotency-Key'], /^bk-reader-/)
  assert.ok(pi.init.headers['Stripe-Version'])
  assert.ok(calls.some(c => c.url === 'https://api.stripe.com/v1/terminal/readers/tmr_test/process_payment_intent'))
  assert.ok(calls.filter(c => c.url.startsWith('https://db.test/')).every(c => c.init.headers.Authorization === 'Bearer staff-token'), 'the order is read with the kitchen sign-in')
})

test('a card refund goes back through Stripe off the order\'s own card payment, never more than was paid', async () => {
  const { handle } = await import('../bk-kitchen-pay/index.ts')
  const post = (b: any) => handle(new Request('https://fn.test', { method: 'POST', body: JSON.stringify(b), headers: { authorization: 'Bearer staff-token' } }))
  calls.length = 0
  reply = url => url.endsWith('/rpc/bk_is_staff') ? new Response('true')
    : url.startsWith('https://db.test/rest/v1/bk_orders') ? new Response(JSON.stringify([{ id: order.id, code: order.code, status: 'picked_up', total_cents: 4200, payment_status: 'paid',
        bk_transactions: [{ kind: 'payment', method: 'card', amount_cents: 4200, provider_ref: 'pi_9', created_at: '2026-12-18T21:00:00Z' }] }]))
    : url.endsWith('/v1/refunds') ? new Response(JSON.stringify({ id: 're_5', status: 'succeeded' }))
    : new Response('"part_refunded"')
  let r = await post({ action: 'card_refund', order_id: order.id, amount_cents: 5000 })
  assert.equal(r.status, 409)
  r = await post({ action: 'card_refund', order_id: order.id, amount_cents: 1800 })
  assert.equal(r.status, 200)
  const re = calls.find(c => c.url.endsWith('/v1/refunds'))!
  assert.equal(new URLSearchParams(re.init.body).get('payment_intent'), 'pi_9'); assert.equal(new URLSearchParams(re.init.body).get('amount'), '1800')
  const rec = calls.find(c => c.url.endsWith('/rpc/bk_record_stripe_refund'))!
  assert.equal(rec.init.headers.Authorization, 'Bearer service')
})
