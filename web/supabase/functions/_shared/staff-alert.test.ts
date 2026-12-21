// node --test web/supabase/functions/_shared/staff-alert.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderStaffAlert, shortName } from './staff-alert.ts'

const ana = { name: 'Ana Ruiz', email: 'ana@example.test', place: 12, listSize: 12, via: 'site' }
const ENV: Record<string, string> = { BK_ALERT_SECRET: 'alert-secret', BK_ALERT_TO: 'kitchen@example.test', RESEND_API_KEY: 're_test',
  BK_FROM: 'Brownstone Kitchen <orders@example.test>', BK_SITE_URL: 'https://bk.test/', SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'service' }
;(globalThis as any).Deno = { env: { get: (k: string) => ENV[k] } }
const calls: { url: string; init: any }[] = []
let reply: (url: string, init: any) => Response = () => new Response('[]')
globalThis.fetch = (async (url: any, init: any) => { calls.push({ url: String(url), init }); return reply(String(url), init) }) as any
const P = '00000000-0000-0000-0000-00000000000b', SOUR = '10000000-0000-0000-0000-000000000001', RYE = '10000000-0000-0000-0000-000000000002'
const post = (body: unknown, secret = 'alert-secret') => new Request('https://fn.test', { method: 'POST', body: JSON.stringify(body), headers: { 'x-bk-secret': secret } })
const sent = () => JSON.parse(calls.find(c => c.url === 'https://api.resend.com/emails')!.init.body)

test('the subject carries a first name and initial only, and the board link', () => {
  assert.equal(shortName('Ana Maria Ruiz', ''), 'Ana R.')
  assert.equal(shortName('', 'ben@example.test'), 'ben')
  const r = renderStaffAlert({ kind: 'waitlist', person: ana }, 'https://bk.test/')
  assert.equal(r.subject, 'New on the waitlist: Ana R. (#12)')
  assert.ok(!r.subject.includes('Ruiz'))
  assert.ok(r.text.includes('Place: #12 of 12'))
  assert.ok(r.text.includes('https://bk.test/waitinglist.html'))
})

test('a pre-order alert lists the new item, their whole pre-order and the item across members, escaped', () => {
  const r = renderStaffAlert({ kind: 'preorder', person: { ...ana, name: 'Ana <b>Ruiz</b>', via: 'preorder' }, joinedWithIt: true,
    item: { name: 'Country sourdough', qty: 2, unitCents: 1200 },
    theirs: [{ name: 'Rye crackers', qty: 1, unitCents: 950 }, { name: 'Country sourdough', qty: 2, unitCents: 1200 }],
    itemTotal: { qty: 5, people: 3 } }, 'https://bk.test')
  assert.match(r.subject, /^New pre-order: Ana .*2 × Country sourdough$/)
  assert.ok(r.text.includes('also put them on the waitlist'))
  assert.ok(r.text.includes('Their pre-order: 1 × Rye crackers, 2 × Country sourdough ($33.50)'))
  assert.ok(r.text.includes('5 set aside by 3 people'))
  assert.ok(!r.html.includes('<b>Ruiz'))
})

test('the function refuses callers without the shared secret and sends nothing', async () => {
  const { handle } = await import('../bk-staff-alert/index.ts')
  calls.length = 0
  assert.equal((await handle(post({ kind: 'waitlist', profile_id: P }, 'wrong'))).status, 401)
  assert.equal((await handle(post({ kind: 'preorder', profile_id: P }))).status, 400, 'a pre-order needs its product')
  assert.equal(calls.length, 0)
})

test('a new waitlist member is emailed to the kitchen inbox with their place, once per joining', async () => {
  const { handle } = await import('../bk-staff-alert/index.ts')
  calls.length = 0
  reply = (url) => url.startsWith('https://api.resend.com/') ? new Response(JSON.stringify({ id: 'em_1' }))
    : url.includes('select=id') ? new Response('[]', { headers: { 'content-range': url.includes('waitlist_at=lte') ? '0-0/7' : '0-0/9' } })
    : new Response(JSON.stringify([{ full_name: 'Ana Ruiz', email: 'ana@example.test', email_opt_in: true, waitlist_at: '2026-12-21T12:00:00+00:00', consent_source: 'site' }]))
  const r = await handle(post({ kind: 'waitlist', profile_id: P }))
  assert.equal(r.status, 200)
  const m = sent()
  assert.deepEqual(m.to, ['kitchen@example.test'])
  assert.equal(m.subject, 'New on the waitlist: Ana R. (#7)')
  assert.ok(m.text.includes('#7 of 9'))
  const resend = calls.find(c => c.url.startsWith('https://api.resend.com/'))!
  assert.equal(resend.init.headers['Idempotency-Key'], `bk-alert-waitlist-${P}-2026-12-21T12:00:00+00:00`)
  assert.ok(calls.filter(c => c.url.startsWith('https://db.test/')).every(c => c.init.headers.Authorization === 'Bearer service'))
})

test('a pre-order is emailed with the item, and skipped when it was taken off before the alert ran', async () => {
  const { handle } = await import('../bk-staff-alert/index.ts')
  let rows = [{ product_id: RYE, qty: 1, price_cents: 950, bk_products: { name: 'Rye crackers', price_cents: 950 } },
              { product_id: SOUR, qty: 2, price_cents: 1200, bk_products: { name: 'Country sourdough', price_cents: 1300 } }]
  reply = (url) => url.startsWith('https://api.resend.com/') ? new Response(JSON.stringify({ id: 'em_2' }))
    : url.includes('select=id') ? new Response('[]', { headers: { 'content-range': '0-0/4' } })
    : url.includes('bk_profiles?id=') ? new Response(JSON.stringify([{ full_name: 'Ana Ruiz', email: 'ana@example.test', email_opt_in: true, waitlist_at: '2026-12-21T12:00:00+00:00', consent_source: 'preorder' }]))
    : url.includes(`product_id=eq.${SOUR}`) ? new Response(JSON.stringify([{ qty: 2 }, { qty: 3 }]))
    : new Response(JSON.stringify(rows))
  calls.length = 0
  let r = await handle(post({ kind: 'preorder', profile_id: P, product_id: SOUR, joined: true }))
  assert.equal(r.status, 200)
  const m = sent()
  assert.equal(m.subject, 'New pre-order: Ana R., 2 × Country sourdough')
  assert.ok(m.text.includes('($24)'), 'the locked price is used, not today\'s')
  assert.ok(m.text.includes('5 set aside by 2 people'))
  rows = rows.filter(x => x.product_id !== SOUR); calls.length = 0
  r = await handle(post({ kind: 'preorder', profile_id: P, product_id: SOUR }))
  assert.match((await r.json()).skipped, /taken off/)
  assert.ok(!calls.some(c => c.url.startsWith('https://api.resend.com/')))
})

test('nothing is sent while the inbox address is not set', async () => {
  const { handle } = await import('../bk-staff-alert/index.ts')
  const keep = ENV.BK_ALERT_TO; delete ENV.BK_ALERT_TO; calls.length = 0
  const r = await handle(post({ kind: 'waitlist', profile_id: P }))
  assert.match((await r.json()).skipped, /BK_ALERT_TO/)
  assert.equal(calls.length, 0)
  ENV.BK_ALERT_TO = keep
})
