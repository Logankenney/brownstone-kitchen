import type { Product, Release, SiteContent } from '../lib/types'

// Starting catalogue, from the business plan (Dec 15, 2026). After launch everything here is edited in the
// Kitchen view or the Jarvis Windows app, not in code. supabase-seed.sql holds the same rows for the database.
const P = (slug: string, name: string, category: Product['category'], description: string, ingredients: string[], allergens: string[], unit: Product['unit'], priceCents: number, sort: number, needsLicensedKitchen = false): Product =>
  ({ id: 'p-' + slug, slug, name, category, description, ingredients, allergens, unit, priceCents, imagePath: null, needsLicensedKitchen, active: true, sort })

export const seedProducts: Product[] = [
  P('country-sourdough', 'Country sourdough', 'sourdough', 'A long, cold, two-day ferment. Dark crust, open crumb, mild sourness.',
    ['organic bread flour', 'water', 'organic whole wheat flour', 'sea salt'], ['wheat'], 'loaf', 1400, 10),
  P('seeded-whole-grain', 'Seeded whole grain', 'sourdough', 'Whole wheat with toasted sunflower, flax and sesame. Nutty, keeps well, best sliced thin.',
    ['organic whole wheat flour', 'water', 'organic bread flour', 'sunflower seeds', 'flax seeds', 'sesame seeds', 'sea salt'], ['wheat', 'sesame'], 'loaf', 1400, 20),
  P('rye', 'Rye with caraway', 'sourdough', 'Dense and dark, with a little caraway. Better on day two.',
    ['organic rye flour', 'water', 'organic bread flour', 'sea salt', 'caraway'], ['wheat'], 'loaf', 1400, 30),
  P('sea-salt-focaccia', 'Sea salt focaccia', 'artisan', 'Soft inside, crisp underneath, dimpled with olive oil.',
    ['organic bread flour', 'water', 'extra virgin olive oil', 'sea salt'], ['wheat'], 'loaf', 1400, 40),
  P('olive-oil-crackers', 'Olive oil and sea salt crackers', 'crackers', 'Rolled thin from the week’s starter and baked until they snap.',
    ['organic whole wheat flour', 'water', 'extra virgin olive oil', 'sea salt'], ['wheat'], 'bag', 900, 50),
  P('rosemary-thyme-crackers', 'Rosemary and thyme crackers', 'crackers', 'The same cracker with dried rosemary and thyme.',
    ['organic whole wheat flour', 'water', 'extra virgin olive oil', 'sea salt', 'dried rosemary', 'dried thyme'], ['wheat'], 'bag', 900, 60),
  // made only once the licensed shared kitchen is running; hidden from customers until then (kitchen.phase)
  P('egg-tagliatelle', 'Fresh egg tagliatelle', 'pasta', 'Rolled and cut by hand. Cooks in two minutes.',
    ['organic 00 flour', 'pasture-raised eggs', 'organic semolina'], ['wheat', 'egg'], 'lb', 1400, 70, true),
  P('half-sour-pickles', 'Half-sour pickles', 'pickles', 'New York farm cucumbers in salt brine. Crisp and barely sour.',
    ['cucumbers', 'water', 'sea salt', 'garlic', 'dill'], [], 'jar', 1200, 80, true),
]

// which part of the generated flat-lay photo shows each product (0 = left edge, 1 = right edge)
export const photoCrop: Record<string, number> = {
  'country-sourdough': 0.137, 'seeded-whole-grain': 0.34, rye: 0.34, 'olive-oil-crackers': 0.42, 'rosemary-thyme-crackers': 0.42,
  'egg-tagliatelle': 0.685, 'half-sour-pickles': 0.89,
}
export const unitWords: Record<Product['unit'], string> = {
  loaf: 'one 800 g loaf', bag: 'one 4 oz bag', jar: 'one pint jar', lb: 'one pound', half_lb: 'half a pound', box: 'one box', each: 'each',
}
export const keeps: Record<Product['category'], string> = {
  sourdough: 'Keeps 4 days in paper, or slice and freeze.', artisan: 'Best the same day; warm it in a hot oven after that.',
  crackers: 'Keeps 3 weeks sealed.', pasta: 'Keep refrigerated. 3 days chilled, 2 months frozen.', pickles: 'Keep refrigerated.',
}

export const seedContent: SiteContent = {
  mode: 'waitlist', phase: 'apartment',
  story: [
    'Brownstone Kitchen starts in an apartment kitchen in Harlem, with one oven and a starter fed twice a day.',
    'We make a few things and make them carefully. Bread is flour, water, salt and time. When we add something, it’s because it makes the food better, and every ingredient is on the page before you order.',
    'That’s also why there’s a limit. One oven bakes a set number of loaves, so each week is one small release. When it’s gone, the next one is a few days away.',
    'As we grow we’ll move into a shared commercial kitchen, bake more each week and add more pickup times.',
  ],
  history: [{ date: '2026-12-15', title: 'Brownstone Kitchen begins', text: 'Recipes for country sourdough, seeded and rye loaves and sourdough crackers are tested in a Harlem apartment kitchen.' }],
  pickup: 'The pickup address comes with your order confirmation.',
}

// ---- dates for the browser preview: an open release this week, pickup Friday and Saturday ----
function nyIso(day: string, h: number, m = 0) {
  const guess = new Date(`${day}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00Z`)
  const ny = new Date(guess.toLocaleString('en-US', { timeZone: 'America/New_York' }))
  const utc = new Date(guess.toLocaleString('en-US', { timeZone: 'UTC' }))
  return new Date(guess.getTime() + (utc.getTime() - ny.getTime())).toISOString()
}
const addDays = (day: string, n: number) => new Date(Date.parse(day + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)

export function previewReleases(now = new Date()): Release[] {
  const today = now.toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
  const dow = new Date(today + 'T12:00:00Z').getUTCDay()            // 0 Sunday
  const monday = addDays(today, -((dow + 6) % 7))
  const pickupFri = addDays(today, ((5 - dow + 7) % 7) || 7)          // the next Friday after today
  const slots = (fri: string, tag: string) => [
    { id: `${tag}-f1`, start: nyIso(fri, 16), end: nyIso(fri, 17, 30), capacity: 10, booked: 0 },
    { id: `${tag}-f2`, start: nyIso(fri, 17, 30), end: nyIso(fri, 19), capacity: 10, booked: 0 },
    { id: `${tag}-s1`, start: nyIso(addDays(fri, 1), 10), end: nyIso(addDays(fri, 1), 11, 30), capacity: 10, booked: 0 },
    { id: `${tag}-s2`, start: nyIso(addDays(fri, 1), 11, 30), end: nyIso(addDays(fri, 1), 13), capacity: 10, booked: 0 },
  ]
  const item = (slug: string, stock: number, sold: number, lim = 2, sort = 0) => ({ id: `ri-${slug}-${sort}`, productId: 'p-' + slug, stock, sold, limitPerCustomer: lim, priceCents: seedProducts.find(p => p.slug === slug)!.priceCents, sort })
  const prevFri = addDays(pickupFri, -7)
  return [
    { id: 'rel-preview-2', number: 2, title: 'First bake', weekOf: monday, story: 'Three loaves and two crackers from the apartment oven. Thirty-two loaves this week.',
      status: 'open', opensAt: new Date(now.getTime() - 864e5).toISOString(), closesAt: new Date(Math.min(now.getTime() + 2.5 * 864e5, Date.parse(nyIso(addDays(pickupFri, -1), 12)))).toISOString(),
      perOrderLimit: 6, items: [item('country-sourdough', 12, 0, 2, 1), item('seeded-whole-grain', 10, 0, 2, 2), item('rye', 10, 0, 2, 3), item('olive-oil-crackers', 24, 0, 3, 4), item('rosemary-thyme-crackers', 16, 0, 3, 5)],
      slots: slots(pickupFri, 'p2') },
    { id: 'rel-preview-1', number: 1, title: 'Test bake for neighbors', weekOf: addDays(monday, -7), story: 'A small test run to set oven times and portions.',
      status: 'closed', opensAt: nyIso(addDays(monday, -8), 19), closesAt: nyIso(addDays(monday, -6), 22),
      perOrderLimit: 6, items: [item('country-sourdough', 8, 8, 2, 1), item('olive-oil-crackers', 12, 11, 3, 2)],
      slots: slots(prevFri, 'p1').slice(2) },
  ]
}
