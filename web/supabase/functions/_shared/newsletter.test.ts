// node --test web/supabase/functions/_shared/newsletter.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blocks, renderNewsletter } from './newsletter.ts'

test('body becomes headings, paragraphs, lists and a button', () => {
  const b = blocks('Hello\nthere\n\n## This week\n- Country sourdough\n- Crackers\nhttps://example.test/#week')
  assert.deepEqual(b.map(x => x.k), ['p', 'h', 'ul', 'btn'])
  assert.equal((b[0] as any).t, 'Hello there')
  assert.equal((b[2] as any).items.length, 2)
})

test('everything is escaped and every email can be stopped', () => {
  const r = renderNewsletter({ subject: 'Bread <b>', preheader: 'x', body: 'A & B "quoted"' }, { siteUrl: 'https://bk.test', unsubscribeUrl: 'https://bk.test/#unsubscribe-abc', canReply: false })
  assert.ok(!r.html.includes('<b>'))
  assert.ok(r.html.includes('A &amp; B &quot;quoted&quot;'))
  assert.ok(r.html.includes('https://bk.test/#unsubscribe-abc'))
  assert.ok(r.text.includes('Stop it: https://bk.test/#unsubscribe-abc'))
})
