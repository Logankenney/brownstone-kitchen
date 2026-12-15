// Read-only checks of the live Brownstone Kitchen setup. Changes nothing.
// Usage: node scripts/check-live.mjs <SUPABASE_URL> <ANON_KEY> [SITE_URL]
const [url, anon, site] = process.argv.slice(2)
if (!url || !anon) { console.error('Usage: node scripts/check-live.mjs <SUPABASE_URL> <ANON_KEY> [SITE_URL]'); process.exit(2) }
const base = url.replace(/\/+$/, ''), h = { apikey: anon, Authorization: `Bearer ${anon}` }
let fails = 0
const ok = (pass, what, detail = '') => { if (!pass) fails++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${what}${detail ? '  (' + detail + ')' : ''}`) }
const get = async p => { const r = await fetch(`${base}${p}`, { headers: h }); return { status: r.status, body: await r.json().catch(() => null) } }

const content = await get('/rest/v1/bk_content?select=key,body')
ok(content.status === 200 && Array.isArray(content.body), 'site text table is readable', `HTTP ${content.status}`)
const key = k => content.body?.find?.(r => r.key === k)?.body
const mode = key('site.mode')?.mode ?? 'waitlist', phase = key('kitchen.phase')?.phase ?? 'apartment'
console.log(`INFO  front page mode: ${mode}; kitchen phase: ${phase}`)
ok(!!key('site.story') && !!key('site.pickup'), 'story and pickup note are set')
ok(!/\d{2,}\s+\w+\s+(st|street|ave|avenue)\b/i.test(JSON.stringify(key('site.pickup') ?? '')), 'public pickup note has no street address')

const products = await get('/rest/v1/bk_products?select=slug,needs_licensed_kitchen,active')
ok(products.status === 200 && products.body?.length > 0, 'products are visible to customers', `${products.body?.length ?? 0} shown`)
ok(phase === 'shared' || !products.body?.some?.(p => p.needs_licensed_kitchen), 'pasta and pickles are hidden while in the apartment kitchen')
const cost = await get('/rest/v1/bk_products?select=cost_cents&limit=1')
ok(cost.status >= 400, 'product costs are hidden from customers', `HTTP ${cost.status}`)

const orders = await get('/rest/v1/bk_orders?select=id&limit=1')
ok(orders.status >= 400 || (Array.isArray(orders.body) && orders.body.length === 0), 'signed-out visitors see no orders')
const place = await fetch(`${base}/rest/v1/rpc/bk_place_order`, { method: 'POST', headers: { ...h, 'Content-Type': 'application/json' }, body: '{}' })
ok(place.status >= 400, 'signed-out visitors cannot place orders', `HTTP ${place.status}`)

const rel = await get('/rest/v1/bk_releases?select=title,status,closes_at&status=in.(open,scheduled)')
console.log(`INFO  open or scheduled releases: ${rel.body?.length ?? 0}`)
if (mode === 'store') ok((rel.body?.length ?? 0) > 0, 'store mode has a release to show')

const auth = await get('/auth/v1/settings')
ok(auth.status === 200 && auth.body?.external?.email === true, 'email sign-up is on')
ok(auth.body?.mailer_autoconfirm === false, 'new accounts must confirm their email')

if (site) {
  const r = await fetch(site); const html = await r.text()
  ok(r.ok && html.includes('id="root"'), 'website loads', `HTTP ${r.status}`)
  const js = [...html.matchAll(/src="([^"]+\.js)"/g)].map(m => new URL(m[1], site).href)
  let live = false; for (const s of js) { const t = await (await fetch(s)).text(); if (t.includes(new URL(base).host)) live = true }
  ok(live, 'website is connected to this database (not the preview mode)')
  ok(!/pasta|pickle|tagliatelle/i.test(html), 'front page HTML names no pasta or pickles')
}
console.log(fails ? `\n${fails} check(s) failed.` : '\nAll checks passed.'); process.exit(fails ? 1 : 0)
