// node --test analytics/tests/functions.test.ts   (Node 22.18+ runs TypeScript directly)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { verifySvix, mapResendEvent, campaignOf, nyDay } from '../supabase/functions/_shared/resend.ts'
import { igRow, tiktokRow, xRow, fbRow, yesterdayNY } from '../supabase/functions/_shared/social.ts'

const rawKey = Buffer.from('brownstone-test-key-32-bytes-long!!')
const secret = 'whsec_' + rawKey.toString('base64')
const sign = (id: string, ts: string, body: string) => 'v1,' + createHmac('sha256', rawKey).update(`${id}.${ts}.${body}`).digest('base64')

test('Svix signature: right secret passes, tampering, old messages and wrong secrets fail', async () => {
  const body = JSON.stringify({ type: 'email.opened', data: { email_id: 'abc' } }); const now = 1_800_000_000; const ts = String(now)
  assert.equal(await verifySvix(secret, { id: 'msg_1', timestamp: ts, signature: sign('msg_1', ts, body) }, body, now), true)
  assert.equal(await verifySvix(secret, { id: 'msg_1', timestamp: ts, signature: 'v1,bogus ' + sign('msg_1', ts, body) }, body, now), true)
  assert.equal(await verifySvix(secret, { id: 'msg_1', timestamp: ts, signature: sign('msg_1', ts, body) }, body + ' ', now), false)
  assert.equal(await verifySvix(secret, { id: 'msg_1', timestamp: ts, signature: sign('msg_1', ts, body) }, body, now + 301), false)
  assert.equal(await verifySvix('whsec_' + Buffer.from('other').toString('base64'), { id: 'msg_1', timestamp: ts, signature: sign('msg_1', ts, body) }, body, now), false)
  assert.equal(await verifySvix(secret, { id: null, timestamp: ts, signature: 'x' }, body, now), false)
})

test('Resend events map to rows with no address or subject', () => {
  const p = { type: 'email.clicked', created_at: '2027-01-08T03:30:00.000Z',
    data: { email_id: 'em_1', to: ['ana@example.com'], subject: 'What’s in the oven?', tags: { campaign: 'Whats-In-The-Oven 2027-01' },
            click: { link: 'https://www.brownstonekitchen.example/#week?utm_source=newsletter' } } }
  const r = mapResendEvent(p, 'msg_9')!
  assert.deepEqual(r, { at: '2027-01-08T03:30:00.000Z', day: '2027-01-07', kind: 'clicked', email_id: 'em_1',
    campaign: 'whats-in-the-oven-2027-01', link_host: 'brownstonekitchen.example', svix_id: 'msg_9' })
  assert.ok(!JSON.stringify(r).includes('ana@') && !JSON.stringify(r).includes('oven?'))
  assert.equal(mapResendEvent({ type: 'domain.updated', data: {} }, 'm'), null)
  assert.equal(mapResendEvent({ type: 'contact.updated', data: { id: 'c1', unsubscribed: false } }, 'm'), null)
  assert.equal(mapResendEvent({ type: 'contact.updated', created_at: '2027-01-08T15:00:00Z', data: { id: 'c1', unsubscribed: true } }, 'm')!.kind, 'unsubscribed')
  assert.equal(campaignOf([{ name: 'campaign', value: 'just-proofed-2027-w02' }]), 'just-proofed-2027-w02')
  assert.equal(campaignOf(undefined), 'untagged')
  assert.equal(nyDay('2027-07-04T03:59:00Z'), '2027-07-03')
})

test('social answers become rows; missing or odd numbers become null', () => {
  const ig = igRow('2027-01-07', { followers_count: 151, media_count: 12 },
    { data: [{ name: 'reach', total_value: { value: 410 } }, { name: 'views', values: [{ value: 300 }, { value: 200 }] }, { name: 'saves', total_value: { value: 9 } }] })
  assert.equal(ig.followers, 151); assert.equal(ig.reach, 410); assert.equal(ig.views, 500); assert.equal(ig.interactions, null)
  assert.equal(ig.saves, 9); assert.equal(ig.shares, null)
  assert.equal(tiktokRow('d', { data: { user: { follower_count: 40, video_count: 3, likes_count: 900 } } }).interactions, null)
  assert.equal(xRow('d', { data: { public_metrics: { followers_count: 22, tweet_count: 9 } } }).followers, 22)
  assert.equal(fbRow('d', { followers_count: -1 }).followers, null)
  assert.equal(yesterdayNY(new Date('2027-01-08T04:30:00Z')), '2027-01-06')
})
