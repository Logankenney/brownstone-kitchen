import jarvis from './jarvis-products.json'
import type { Product, Release, SiteContent } from '../lib/types'

// Starting catalogue, from the business plan (Dec 15, 2026). After launch everything here is edited in the
// Kitchen view or the Jarvis Windows app, not in code. supabase-seed.sql holds the same rows for the database.
const P = (slug: string, name: string, category: Product['category'], description: string, ingredients: string[], allergens: string[], unit: Product['unit'], priceCents: number, sort: number, needsLicensedKitchen = false, pickupDays: number[] | null = null): Product =>
  ({ id: 'p-' + slug, slug, name, category, description, ingredients, allergens, unit, priceCents, imagePath: null, needsLicensedKitchen, active: true, sort, pickupDays })

export const seedProducts: Product[] = [
  // Home line (Phase 1): plain breads, crackers and dry kits. Store-bought dried herbs only.
  P('country-sourdough', 'Country sourdough', 'sourdough', 'A long, cold, two-day ferment. Dark crust, open crumb, mild sourness.',
    ['bread flour', 'water', 'whole wheat flour', 'sea salt'], ['wheat'], 'loaf', 1800, 10),
  // Baguettes (Logan 2026-12-15: Monday, $9). Flour, water, salt and starter, so the home kitchen can make them.
  P('baguette', 'Baguette', 'artisan', 'Long, thin and crackling, with a chewy, open middle. Baked Monday for Monday.',
    ['bread flour', 'water', 'sourdough starter', 'sea salt'], ['wheat'], 'each', 900, 25, false, [1]),
  P('sea-salt-focaccia', 'Olive oil focaccia', 'artisan', 'Baked in cold-pressed olive oil, finished with flaky salt and dried rosemary.',
    ['bread flour', 'water', 'extra virgin olive oil', 'flaky sea salt', 'dried rosemary'], ['wheat'], 'each', 2400, 30),
  P('olive-oil-crackers', 'Sea salt sourdough crackers', 'crackers', 'Rolled thin from the week’s starter and baked until they snap.',
    ['sourdough starter', 'whole wheat flour', 'extra virgin olive oil', 'sea salt'], ['wheat'], 'bag', 1100, 50),
  // More cracker flavours (Logan 2026-12-16: "more artisan and offer additional flavors and seasonal specials"). Dry, with
  // store-bought spices and seeds only, so they fit the home line, but they are new home products: the plan says each is
  // checked and added to the registration before it is listed. Stand-in recipes and prices, so they are in unconfirmedSlugs.
  P('black-pepper-crackers', 'Cracked black pepper crackers', 'crackers', 'The sea salt cracker with a heavy hand of coarsely cracked black pepper. Good with sharp cheese.',
    ['sourdough starter', 'whole wheat flour', 'extra virgin olive oil', 'black pepper', 'sea salt'], ['wheat'], 'bag', 1200, 52),
  P('seeded-crackers', 'Four seed crackers', 'crackers', 'Snapped thin and showered with sesame, poppy, flax and sunflower seeds, toasted in the oven.',
    ['sourdough starter', 'whole wheat flour', 'extra virgin olive oil', 'sesame seeds', 'poppy seeds', 'flax seeds', 'sunflower seeds', 'sea salt'], ['wheat', 'sesame'], 'bag', 1200, 54),
  P('seasonal-crackers', 'Seasonal cracker: orange, fennel and pepper', 'crackers', 'This winter’s cracker: dried orange peel, toasted fennel seed and black pepper. The flavour changes with the season.',
    ['sourdough starter', 'whole wheat flour', 'extra virgin olive oil', 'dried orange peel', 'fennel seed', 'black pepper', 'sea salt'], ['wheat'], 'bag', 1300, 56),
  // Za'atar crackers taken off the products for now (Logan 2026-12-18); their stand-in recipe is in the history.
  P('pasta-night-kit', 'Pasta night kit', 'pantry', 'Bronze-cut dried pasta, a dried garlic, chili and lemon blend, and a card with the method. Serves four.',
    ['durum wheat semolina', 'water', 'dried garlic', 'chili flakes', 'dried lemon peel', 'black pepper', 'sea salt'], ['wheat'], 'box', 2000, 60),
  P('dill-brining-blend', 'Dill brining spice blend', 'pantry', 'A dill and mustard seed blend with a measured brine card, for your own kitchen.',
    ['dill seed', 'mustard seed', 'coriander seed', 'black peppercorns', 'bay leaf', 'chili flakes', 'dried garlic'], ['mustard'], 'bag', 1200, 70),
  // The free dried ancient starter (slug ancient-starter, $0, one per order) is off the products for now (Logan 2026-12-18:
  // "remove the free starter from the products for now"). To bring it back, restore it from the history and set
  // ancient.offered in content/starter.ts.
  // Commercial kitchen line (Phase 2 on): fresh herbs we grow, fresh pasta, then pickles. Listed once that kitchen is producing (kitchen.phase).
  P('rosemary-focaccia', 'Fresh rosemary focaccia', 'artisan', 'The focaccia with rosemary we grow, cut that morning.',
    ['bread flour', 'water', 'extra virgin olive oil', 'fresh rosemary', 'flaky sea salt'], ['wheat'], 'each', 2000, 80, true),
  P('rosemary-thyme-crackers', 'Rosemary and thyme crackers', 'crackers', 'The sourdough cracker with our own rosemary and thyme.',
    ['sourdough starter', 'whole wheat flour', 'extra virgin olive oil', 'sea salt', 'rosemary', 'thyme'], ['wheat'], 'bag', 1000, 90, true),
  // Scallion chili sourdough (Logan 2026-12-15: replaces the seeded loaf, $22). Fresh scallions are a vegetable, so it is a
  // commercial kitchen loaf (the plan's table puts garlic and vegetable breads there). Ingredients are stand-ins until he confirms.
  P('scallion-chili-sourdough', 'Scallion chili sourdough', 'sourdough', 'The country loaf folded with fresh scallions and red chili, baked dark so the edges crisp.',
    ['bread flour', 'water', 'whole wheat flour', 'scallions', 'chili flakes', 'sea salt'], ['wheat'], 'loaf', 2200, 75, true),
  P('egg-tagliatelle', 'Fresh egg tagliatelle', 'pasta', 'Rolled and cut to order. Cooks in two minutes.',
    ['00 flour', 'eggs', 'semolina'], ['wheat', 'egg'], 'lb', 1600, 100, true),
  P('sage-ravioli', 'Sage and brown butter ravioli', 'pasta', 'Twelve ravioli, filled and frozen the day they are made.',
    ['00 flour', 'eggs', 'ricotta', 'butter', 'sage', 'sea salt'], ['wheat', 'egg', 'milk'], 'box', 1600, 110, true),
  // Pasta specials (Logan 2026-12-16: "offer pasta on limited release and specialty items"). Fresh egg pasta needs the
  // commercial kitchen: New York's home processor list has no pasta, and anything kept cold is barred. So these sit on the
  // commercial line with the tagliatelle and ravioli, hidden in Phase 1, and run as small limited batches (low stock, one or
  // two each) once the shared kitchen is producing. Stand-in recipes and prices until he confirms: in unconfirmedSlugs.
  P('lemon-pepper-tagliatelle', 'Lemon and black pepper tagliatelle', 'pasta', 'A limited run: egg tagliatelle with lemon zest and cracked black pepper rolled through the dough. Toss with butter and parmesan.',
    ['00 flour', 'eggs', 'semolina', 'lemon zest', 'black pepper'], ['wheat', 'egg'], 'lb', 1800, 102, true),
  P('saffron-pappardelle', 'Saffron pappardelle', 'pasta', 'A limited run: wide ribbons of saffron-gold egg pasta, cut by hand. Made for slow braises and rich ragù.',
    ['00 flour', 'eggs', 'semolina', 'saffron'], ['wheat', 'egg'], 'lb', 2000, 104, true),
  P('squash-ravioli', 'Winter squash and sage ravioli', 'pasta', 'This season’s ravioli: roasted squash, ricotta and sage. Twelve, frozen the day they are made.',
    ['00 flour', 'eggs', 'roasted winter squash', 'ricotta', 'parmesan', 'sage', 'nutmeg', 'sea salt'], ['wheat', 'egg', 'milk'], 'box', 1800, 112, true),
  P('garlic-dill-pickles', 'Garlic dill pickles', 'pickles', 'Cucumbers with our own dill and chilies.',
    ['cucumbers', 'water', 'vinegar', 'sea salt', 'garlic', 'dill', 'chili'], [], 'jar', 1200, 120, true),
  // PLACEHOLDERS, not Logan's recipes: giardiniera, Sunday sauce, the Margherita pizza and the two pinwheels were added on 2026-12-15 with stand-in
  // ingredients, allergens and prices so the preview could show them. Confirm each before the seed is run on the live store.
  // Sunday sauce sits in category 'pasta' because the store has no sauce category yet.
  // Until confirmed they are listed in unconfirmedSlugs below, so supabase-seed.sql adds them switched off (active = false).
  P('giardiniera', 'Giardiniera', 'pickles', 'Crisp pickled cauliflower, carrot, celery and pepper in a garlic and oregano brine.',
    ['cauliflower', 'carrots', 'celery', 'red bell pepper', 'water', 'vinegar', 'sea salt', 'garlic', 'oregano', 'chili'], [], 'jar', 1200, 130, true),
  P('sunday-sauce', 'Sunday sauce', 'pasta', 'Tomatoes simmered low and slow with garlic, onion and basil.',
    ['tomatoes', 'extra virgin olive oil', 'onion', 'garlic', 'basil', 'sea salt'], [], 'jar', 1400, 140, true, [0]),   // a Sunday sauce is made for Sunday
  P('margherita-pizza', 'Monday Margherita pizza', 'artisan', 'A Margherita pizza with tomato, fresh buffalo mozzarella and basil.',
    ['bread flour', 'water', 'extra virgin olive oil', 'tomatoes', 'fresh buffalo mozzarella', 'fresh basil', 'flaky sea salt'], ['wheat', 'milk'], 'each', 2800, 150, true, [1]),   // and the Monday pizza for Monday
  // Pinwheels (Logan 2026-12-15). The seasonal one is made for Saturday; the special is a limited run that is listed before it is
  // on sale (a release item with 0 made shows as "Not on the rack yet"). Both sit on the commercial line until Logan says what
  // goes in them: a seasonal filling is likely fresh, which the home kitchen cannot make.
  P('saturday-pinwheel', 'Saturday seasonal pinwheel', 'artisan', 'A soft spiral of slow dough rolled around what the season is giving. The filling changes with the market and is named on the label each Saturday.',
    ['bread flour', 'butter', 'milk', 'sugar', 'sea salt', 'the week’s seasonal filling'], ['wheat', 'milk'], 'each', 700, 40, true, [6]),
  P('special-pinwheel', 'Special pinwheel', 'artisan', 'A limited pinwheel, made a few at a time when something special turns up.',
    ['bread flour', 'butter', 'milk', 'sugar', 'sea salt', 'the special filling'], ['wheat', 'milk'], 'each', 900, 45, true),
]

// Products whose recipe, allergens and price Logan has not confirmed. The preview shows them; the database seed adds them
// switched off, so they cannot appear on the live store until he turns each one on in the Kitchen page. Remove a slug once confirmed.
export const unconfirmedSlugs = ['lemon-pepper-tagliatelle', 'saffron-pappardelle', 'squash-ravioli', 'black-pepper-crackers', 'seeded-crackers', 'seasonal-crackers', 'giardiniera', 'sunday-sauce', 'margherita-pizza', 'saturday-pinwheel', 'special-pinwheel', 'scallion-chili-sourdough']

// Which part of the generated flat-lay photo shows a product (0 = left edge, 1 = right edge). Empty since 2026-12-16:
// Where a product sits across the flat-lay photo (0 = left edge, 1 = right edge). Empty: Logan 2026-12-16 turned down the 3D
// renders ("these are terrible") and then the crops and drawings that came back ("110% worse"), and the crops showed bread
// beside crackers, which he had ruled out. The bake list is a menu now; a product shows a picture only when it has a real photo.
export const photoCrop: Record<string, number> = {}
// The bake list's sections, in menu order, each with its line.
export const menuSections: { category: Product['category']; title: string; line: string }[] = [
  { category: 'sourdough', title: 'Sourdough', line: '' },   // Logan 2026-12-17 removed this section's line,
  { category: 'artisan', title: 'Breads and bakes', line: 'Slow doughs, good olive oil, shaped by hand.' },
  { category: 'crackers', title: 'Crackers', line: 'Rolled thin from the week’s starter and baked until they snap.' },
  { category: 'pantry', title: 'Pantry', line: 'Kits and blends for your own kitchen.' },
  { category: 'pasta', title: 'Pasta and sauce', line: 'Rolled, cut and filled by hand, in small limited runs.' },
  { category: 'pickles', title: 'Pickles', line: 'Crisp, bright and packed by the jar.' },
]
export const unitWords: Record<Product['unit'], string> = {
  loaf: 'one 800 g loaf', bag: 'one 4 oz bag', jar: 'one pint jar', lb: 'one pound', half_lb: 'half a pound', box: 'one box', each: 'each',
}
export const keeps: Record<Product['category'], string> = {
  sourdough: 'Keeps 4 days in paper, or slice and freeze.', artisan: 'Best the same day; warm it in a hot oven after that.',
  crackers: 'Keeps 3 weeks sealed.', pasta: 'Keep cold. See the date on the label.', pickles: 'See the label for storage.', pantry: 'Keeps for months in a cool, dry cupboard.',
}

// storage line for a product whose category line would be wrong for it (fresh cheese, a chilled sauce)
export const keepsBySlug: Record<string, string> = {
  'sunday-sauce': 'Keep cold. See the date on the label.',
  'margherita-pizza': 'Keep cold. See the date on the label.',
}

export const seedContent: SiteContent = {
  pay: { zelle: '', zelleName: 'Brownstone Kitchen', cashapp: '', cards: false },   // Logan fills these in on the Kitchen page; cards stays off until Stripe is set up
  divider: 'pantry',   // the garland between items; themes live in content/dividers.tsx
  mode: 'store', phase: 'apartment',   // Phase 1: selling is on, the home line only; switch to 'shared' when the commercial kitchen starts producing
  story: [
    'Brownstone Kitchen begins in a Harlem apartment kitchen: one oven, a starter fed morning and night, and plenty of patience.',
    'We bake a short list of things and give each one our full attention. Bread is flour, water, salt and time. Anything more earns its place by making the food better, and every ingredient is on the page before you order.',
    'One oven bakes a set number of loaves, so each week is a small bake made for the orders in hand. When the rack is empty, the next bake is a few days off.',
    'Next comes a shared commercial kitchen, with fresh pasta, pickles, more bread each week and more pickup times.',
  ],
  history: [{ date: '2026-12-15', title: 'Brownstone Kitchen begins', text: 'Recipes for country sourdough, seeded loaves and sourdough crackers are tested in a Harlem apartment kitchen.' }],
  pickup: 'The pickup address comes with your order confirmation.',
}

// ---- dates for the browser preview: an open release this week, pickup Friday to Monday ----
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
    // Sunday and Monday windows: the days are Logan's, the times are stand-ins until he sets them
    { id: `${tag}-u1`, start: nyIso(addDays(fri, 2), 11, 30), end: nyIso(addDays(fri, 2), 13), capacity: 10, booked: 0 },
    { id: `${tag}-u2`, start: nyIso(addDays(fri, 2), 13), end: nyIso(addDays(fri, 2), 14, 30), capacity: 10, booked: 0 },
    { id: `${tag}-m1`, start: nyIso(addDays(fri, 3), 17), end: nyIso(addDays(fri, 3), 18, 30), capacity: 10, booked: 0 },
    { id: `${tag}-m2`, start: nyIso(addDays(fri, 3), 18, 30), end: nyIso(addDays(fri, 3), 20), capacity: 10, booked: 0 },
  ]
  // Logan 2026-12-18: show the scallion chili sourdough, baguette, Saturday pinwheel, Monday Margherita and every cracker as
  // unavailable. They stay listed with 0 made, so they read "Not on the rack yet" and cannot be ordered.
  // Logan 2026-12-18: "make sure the product prices and counts come from the Jarvis Database": prices and the open
  // bake's rack counts are the Jarvis business plan's price and planned units (jarvis-products.json); none made stays none.
  const J = jarvis.products as Record<string, { priceCents: number; plannedUnits: number }>
  const item = (slug: string, stock: number, sold: number, sort = 0, pickupDays: number[] | null = null, fromJarvis = false) => ({ id: `ri-${slug}-${sort}`, productId: 'p-' + slug,
    stock: fromJarvis && stock > 0 ? J[slug]?.plannedUnits ?? stock : stock, sold, priceCents: J[slug]?.priceCents ?? seedProducts.find(p => p.slug === slug)!.priceCents, sort, pickupDays })
  const now2 = (slug: string, stock: number, sold: number, sort = 0) => item(slug, stock, sold, sort, null, true)
  const prevFri = addDays(pickupFri, -7)
  return [
    { id: 'rel-preview-2', number: 2, title: 'First Bake', weekOf: monday, story: 'Country sourdough and olive oil focaccia, plus fresh pasta, sauce and pickles from the Brownstone Kitchen.',
      status: 'open', opensAt: new Date(now.getTime() - 864e5).toISOString(), closesAt: new Date(Math.min(now.getTime() + 2.5 * 864e5, Date.parse(nyIso(addDays(pickupFri, -1), 12)))).toISOString(),
      items: [now2('country-sourdough', 12, 0, 1), now2('scallion-chili-sourdough', 0, 0, 2), now2('baguette', 0, 0, 13), now2('sea-salt-focaccia', 10, 0, 3), now2('olive-oil-crackers', 0, 0, 4), now2('black-pepper-crackers', 0, 0, 15), now2('seeded-crackers', 0, 0, 16), now2('seasonal-crackers', 0, 0, 17), now2('saturday-pinwheel', 0, 0, 5),
        now2('egg-tagliatelle', 12, 0, 6), now2('sage-ravioli', 10, 0, 7), now2('lemon-pepper-tagliatelle', 6, 0, 7), now2('saffron-pappardelle', 6, 0, 7), now2('squash-ravioli', 8, 0, 7), now2('garlic-dill-pickles', 12, 0, 8), now2('giardiniera', 12, 0, 9), now2('sunday-sauce', 12, 0, 10), now2('margherita-pizza', 0, 0, 11),   // day specials: Saturday only, Sunday only, Monday only
        now2('special-pinwheel', 0, 0, 14)],   // listed, none made yet: shows as not on the rack
      slots: slots(pickupFri, 'p2') },
    { id: 'rel-preview-1', number: 1, title: 'Test bake for neighbors', weekOf: addDays(monday, -7), story: 'A small test run to set oven times and portions.',
      status: 'closed', opensAt: nyIso(addDays(monday, -8), 19), closesAt: nyIso(addDays(monday, -6), 22),
      items: [item('country-sourdough', 8, 8, 1), item('olive-oil-crackers', 12, 11, 2)],
      slots: slots(prevFri, 'p1').slice(2, 4) },
  ]
}
