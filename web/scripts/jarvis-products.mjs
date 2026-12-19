// Prices and weekly counts from the Jarvis Database (Logan 2026-12-18: "make sure the product prices and counts come
// from the Jarvis Database"). Reads the Products and pricing table of the Brownstone Kitchen master business plan in
// the Jarvis repository (Logankenney/ai-multi-agent-vm, docs/brownstone-kitchen/master-business-plan-*.md) and writes
// src/content/jarvis-products.json: price and planned units per weekly release for each product on the site.
//
//   node scripts/jarvis-products.mjs <jarvis clone>           write the file
//   node scripts/jarvis-products.mjs <jarvis clone> --check   fail if the file is out of step with Jarvis
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

// Jarvis's product names, as written in its table (before any bracket), to the site's slugs
const SLUGS = {
  'Country sourdough': 'country-sourdough', 'Olive oil focaccia': 'sea-salt-focaccia', 'Baguette': 'baguette',
  'Sea salt sourdough crackers': 'olive-oil-crackers', 'Cracked black pepper crackers': 'black-pepper-crackers',
  'Four seed crackers': 'seeded-crackers', 'Seasonal crackers': 'seasonal-crackers', 'Pasta night kit': 'pasta-night-kit',
  'Dill brining spice blend': 'dill-brining-blend', 'Scallion chili sourdough': 'scallion-chili-sourdough',
  'Fresh rosemary focaccia': 'rosemary-focaccia', 'Rosemary and thyme crackers': 'rosemary-thyme-crackers',
  'Fresh egg tagliatelle': 'egg-tagliatelle', 'Sage and brown butter ravioli': 'sage-ravioli',
  'Lemon and black pepper tagliatelle': 'lemon-pepper-tagliatelle', 'Saffron pappardelle': 'saffron-pappardelle',
  'Winter squash and sage ravioli': 'squash-ravioli', 'Sunday sauce': 'sunday-sauce', 'Monday Margherita pizza': 'margherita-pizza',
  'Saturday seasonal pinwheel': 'saturday-pinwheel', 'Special pinwheel': 'special-pinwheel', 'Garlic dill pickles': 'garlic-dill-pickles',
  'Giardiniera': 'giardiniera',
}

const [jarvis, flag] = process.argv.slice(2)
if (!jarvis) { console.error('usage: node scripts/jarvis-products.mjs <jarvis clone> [--check]'); process.exit(2) }
const dir = join(jarvis, 'docs/brownstone-kitchen')
const plan = readdirSync(dir).filter(f => /^master-business-plan-\d{4}-\d{2}-\d{2}\.md$/.test(f)).sort().pop()
if (!plan) { console.error('no master-business-plan-*.md in ' + dir); process.exit(1) }
const text = readFileSync(join(dir, plan), 'utf8')
const table = text.slice(text.indexOf('## Products and pricing')).split('\n').filter(l => l.startsWith('|')).slice(2)
const products = {}
for (const line of table) {
  const [name, , , price, , units, status] = line.split('|').slice(1, -1).map(s => s.trim())
  const slug = SLUGS[name.replace(/\s*\(.*$/, '')]
  if (!slug) continue   // wholesale lines and anything not on the site
  products[slug] = { priceCents: Math.round(parseFloat(price.replace('$', '')) * 100), plannedUnits: Number(units), status }
}
const missing = Object.values(SLUGS).filter(s => !products[s])
if (missing.length) { console.error('not in the Jarvis table: ' + missing.join(', ')); process.exit(1) }
let commit = ''
try { commit = execFileSync('git', ['-C', jarvis, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim() } catch { /* not a clone */ }
const out = JSON.stringify({ source: `Logankenney/ai-multi-agent-vm docs/brownstone-kitchen/${plan}#products-and-pricing`, products }, null, 2) + '\n'
const file = new URL('../src/content/jarvis-products.json', import.meta.url)
if (flag === '--check') {
  const now = readFileSync(file, 'utf8')
  if (now !== out) { console.error('src/content/jarvis-products.json is out of step with Jarvis: run without --check'); process.exit(1) }
  console.log('in step with Jarvis' + (commit ? ' ' + commit : ''))
} else { writeFileSync(file, out); console.log(`wrote ${Object.keys(products).length} products from ${plan}${commit ? ' at ' + commit : ''}`) }
