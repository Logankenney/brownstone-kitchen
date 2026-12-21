// Browser-only adapter for the preview: the whole store lives in localStorage and follows the same rules as the
// shared database functions (bk_place_order, bk_cancel_my_order, row-level security), so going live changes no screen.
import type { ActivityEvent, DataStore, JarvisRequest, Newsletter, Notice, Order, OrderStatus, Product, Profile, Release, SiteContent } from './types'
import { isStaff } from './types'
import { previewReleases, seedContent, seedProducts } from '../content/seed'
import { showcase, SHOWCASE_CLOSED } from './showcase'
import { dayOf, wrongDay } from './days'

// a waitlist-mode preview build keeps its own saved copy, so it never opens on a store-mode one left by another preview
const KEY = import.meta.env.VITE_PREVIEW_MODE === 'waitlist' ? 'bk.v3.waitlist' : 'bk.v2'   // v3: rack counts from Jarvis (2026-12-18)
type User = Profile & { hash: string; readNotices?: string[]; joinedAt?: string; waitlistAt?: string; preorder?: Record<string, number> }
type StoredNotice = Omit<Notice, 'read'>
type PreChange = { id: number; at: string; userId: string; productId: string; oldQty: number; newQty: number; kind: 'add' | 'raise' | 'cut' | 'remove' }
interface Db { preChanges?: PreChange[]; jarvisRequests?: JarvisRequest[]; previewLines?: number; products: Product[]; releases: Release[]; users: User[]; orders: Order[]; session: string | null; notices?: StoredNotice[]; newsletters?: Newsletter[]; events: ActivityEvent[]; content: SiteContent; seq: number }

let db: Db | null = null
const listeners = new Set<() => void>()
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x))

function fresh(): Db {
  return { products: clone(seedProducts), releases: previewReleases(), orders: [], session: null, events: [], seq: 0,
    content: { ...clone(seedContent), mode: import.meta.env.VITE_PREVIEW_MODE === 'waitlist' ? 'waitlist' : 'store', phase: 'shared' }, notices: welcome(),   // the preview shows the store working with both kitchen lines; the live store starts on 'apartment' (seedContent)
    previewLines: 12,   // raise this when the preview's starting data changes, so load() upgrades a saved preview once
    users: [{ id: 'u-owner', email: 'kitchen@brownstone.test', fullName: 'Kitchen', phone: '', role: 'owner', emailOptIn: false, smsOptIn: false, allergyNote: '', hash: '' }] }
}
function load(): Db {
  if (db) return db
  try { const raw = localStorage.getItem(KEY); db = raw ? JSON.parse(raw) : fresh() } catch { db = fresh() }
  // a preview saved by an earlier build: turn the commercial line on once, add the new items, pickup days and windows, keep its orders
  if (db && (db.previewLines ?? 1) < 8) {
    const f = fresh(); db.content.phase = 'shared'; db.previewLines = 8
    // the Margherita was first listed as a focaccia; it is a pizza. The babka is off the menu (Logan, 2026-12-15)
    // the seeded loaf became the scallion chili sourdough (Logan, 2026-12-15)
    const cut = ['p-focaccia-margherita', 'p-cinnamon-babka', 'p-seeded-whole-grain']
    db.products = db.products.filter(x => !cut.includes(x.id))
    for (const r of db.releases) r.items = r.items.filter(i => !cut.includes(i.productId))
    for (const p of f.products) { const have = db.products.find(x => x.id === p.id); if (!have) db.products.push(p); else { have.pickupDays = p.pickupDays ?? null; have.priceCents = p.priceCents } }   // a product carries its own pickup day; prices follow the catalogue
    const cur = db.releases.find(r => r.id === 'rel-preview-2'), src = f.releases.find(r => r.id === 'rel-preview-2')
    if (cur && src) {
      for (const i of src.items) { const have = cur.items.find(x => x.id === i.id); if (have) { have.pickupDays = i.pickupDays ?? null; have.priceCents = i.priceCents } else cur.items.push(i) }
      for (const sl of src.slots) if (!cur.slots.some(x => x.id === sl.id)) cur.slots.push(sl)   // Sunday and Monday windows
      cur.story = src.story
    }
    try { localStorage.setItem(KEY, JSON.stringify(db)) } catch { /* memory only */ }
  }
  // Logan, 2026-12-16: "Capitalize Bake"
  if (db && (db.previewLines ?? 1) < 9) {
    db.previewLines = 9
    const cur = db.releases.find(r => r.id === 'rel-preview-2'); if (cur?.title === 'First bake') cur.title = 'First Bake'
    try { localStorage.setItem(KEY, JSON.stringify(db)) } catch { /* memory only */ }
  }
  // Logan, 2026-12-18: these show as unavailable (0 made, "Not on the rack yet"), and the za'atar crackers are off the
  // products for now; a saved preview takes the same once (its orders keep their lines)
  if (db && (db.previewLines ?? 1) < 10) {
    db.previewLines = 10
    db.products = db.products.filter(x => x.id !== 'p-zaatar-crackers')
    for (const r of db.releases) r.items = r.items.filter(i => i.productId !== 'p-zaatar-crackers')
    const off = ['scallion-chili-sourdough', 'baguette', 'saturday-pinwheel', 'margherita-pizza']
    const cur = db.releases.find(r => r.id === 'rel-preview-2'), src = fresh().releases.find(r => r.id === 'rel-preview-2')
    if (cur) {
      for (const i of cur.items) { const p = db.products.find(x => x.id === i.productId); if (p && (off.includes(p.slug) || p.category === 'crackers')) i.stock = 0 }
      if (src) cur.story = src.story
    }
    try { localStorage.setItem(KEY, JSON.stringify(db)) } catch { /* memory only */ }
  }
  // Logan, 2026-12-18: the free starter is off the products for now; a saved preview drops it once (its orders keep their lines)
  if (db && (db.previewLines ?? 1) < 11) {
    db.previewLines = 11
    db.products = db.products.filter(x => x.id !== 'p-ancient-starter')
    for (const r of db.releases) r.items = r.items.filter(i => i.productId !== 'p-ancient-starter')
    try { localStorage.setItem(KEY, JSON.stringify(db)) } catch { /* memory only */ }
  }
  // Logan, 2026-12-18: "change to from the Brownstone Kitchen"; a saved preview takes the new line once
  if (db && (db.previewLines ?? 1) < 12) {
    db.previewLines = 12
    for (const r of db.releases) r.story = r.story?.replace('from the commercial kitchen', 'from the Brownstone Kitchen')
    try { localStorage.setItem(KEY, JSON.stringify(db)) } catch { /* memory only */ }
  }
  // notes from the baker came after the first previews: start a saved preview with the welcome note
  if (db && !db.notices) { db.notices = welcome(); try { localStorage.setItem(KEY, JSON.stringify(db)) } catch { /* memory only */ } }
  return db!
}
/** The preview's first note from the baker, so the profile page shows what a note looks like. */
const welcome = (): StoredNotice[] => [{ id: 'n-welcome', kind: 'note', title: 'Welcome to the kitchen', profileId: null, at: new Date().toISOString(),
  body: 'Thanks for joining. Notes from the oven land here: when a release opens, when your order is ready, and anything else worth knowing.' }]
function save() { try { localStorage.setItem(KEY, JSON.stringify(db)) } catch { /* private mode: memory only */ } listeners.forEach(f => f()) }
export function resetDemo() { db = fresh(); save() }

async function hash(s: string) {
  try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('bk:' + s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('') }
  catch { return 'plain:' + s }
}
const uid = (p: string) => p + '-' + Math.random().toString(36).slice(2, 10)
const now = () => new Date().toISOString()
const me = (d: Db) => d.users.find(u => u.id === d.session) ?? null
const strip = ({ hash: _h, ...p }: User): Profile => p
const staff = (d: Db) => isStaff(me(d))
const paidOn = (o: Order) => o.transactions.reduce((s, t) => s + (t.kind === 'payment' ? t.amountCents : t.kind === 'refund' ? -Math.abs(t.amountCents) : 0), 0)
let onReader: { orderId: string; pi: string; at: number } | null = null
const needStaff = (d: Db) => { if (!staff(d)) throw new Error('Sign in with the kitchen account to do this.') }
const log = (d: Db, entity: string, entityId: string, action: string, data: unknown) => {
  d.events.unshift({ seq: ++d.seq, at: now(), entity, entityId, action, data }); d.events = d.events.slice(0, 300)
}
const visible = (d: Db, p: Product) => staff(d) || (p.active && (!p.needsLicensedKitchen || d.content.phase === 'shared'))
const reserved = (d: Db, releaseItemId: string) => d.orders.filter(o => o.status !== 'cancelled').flatMap(o => o.lines).filter(l => l.releaseItemId === releaseItemId).reduce((s, l) => s + l.qty, 0)
const withLive = (d: Db, r: Release): Release => ({ ...r,
  items: r.items.filter(i => { const p = d.products.find(x => x.id === i.productId); return p && visible(d, p) }).map(i => ({ ...i, pickupDays: [i.pickupDays, d.products.find(x => x.id === i.productId)?.pickupDays].find(x => x?.length) ?? null, sold: r.status === 'closed' && !d.orders.some(o => o.releaseId === r.id) ? i.sold : reserved(d, i.id) })),
  slots: r.slots.map(s => ({ ...s, booked: d.orders.filter(o => o.slotId === s.id && o.status !== 'cancelled').length })) })
const code = (d: Db) => 'BK-' + new Date().toLocaleDateString('en-US', { timeZone: 'America/New_York', year: '2-digit', month: '2-digit' }).split('/').reverse().join('') + '-' + String(d.orders.length + 1).padStart(4, '0')

export const demoStore: DataStore = {
  mode: 'demo',
  async products() { const d = load(); return d.products.filter(p => visible(d, p)).sort((a, b) => a.sort - b.sort) },
  async releases() { const d = load(); return d.releases.filter(r => r.status !== 'draft' || staff(d)).map(r => withLive(d, r)).sort((a, b) => b.weekOf.localeCompare(a.weekOf)) },
  async currentRelease() {
    const rs = await this.releases()
    return rs.filter(r => r.status === 'open').sort((a, b) => b.weekOf.localeCompare(a.weekOf))[0] ?? rs.filter(r => r.status === 'scheduled').sort((a, b) => a.weekOf.localeCompare(b.weekOf))[0] ?? null
  },
  // the browser preview shows example payment details until Logan's real ones are set on the Kitchen page
  async content() { const c = clone(load().content); c.pay = { zelle: 'zelle@example.com', zelleName: 'Brownstone Kitchen', cashapp: '$ExampleCashtag', cards: true, reader: true, ...Object.fromEntries(Object.entries(c.pay ?? {}).filter(([, v]) => v !== '' && v !== false)) } as any; return c },
  async me() { const u = me(load()); return u ? strip(u) : null },
  async signUp(email, password, fullName, emailOptIn) {
    if (showcase) throw new Error(SHOWCASE_CLOSED)
    const d = load(); email = email.trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Enter an email address like name@example.com.')
    if (password.length < 8) throw new Error('Use at least 8 characters for your password.')
    if (d.users.some(u => u.email === email)) throw new Error('That email already has an account. Sign in instead.')
    const u: User = { id: uid('u'), email, fullName: fullName.trim(), phone: '', role: 'customer', emailOptIn, smsOptIn: false, allergyNote: '', hash: await hash(password), joinedAt: now(), waitlistAt: emailOptIn ? now() : undefined }
    d.users.push(u); d.session = u.id; log(d, 'profile', u.id, 'insert', { fullName: u.fullName, emailOptIn }); save(); return strip(u)
  },
  async signIn(email, password) {
    if (showcase) throw new Error(SHOWCASE_CLOSED)
    const d = load(); const u = d.users.find(x => x.email === email.trim().toLowerCase())
    const ok = u && (u.id === 'u-owner' ? password === 'bake-demo' : u.hash === await hash(password))
    if (!u || !ok) throw new Error('That email and password don’t match an account.')
    d.session = u.id; save(); return strip(u)
  },
  async signOut() { const d = load(); d.session = null; save() },
  async saveProfile(p) {
    const d = load(); const u = me(d); if (!u || u.id !== p.id) throw new Error('Sign in again to save your profile.')
    if (p.phone && !/^[0-9+() .-]{7,25}$/.test(p.phone)) throw new Error('Enter a phone number with digits only, like 212 555 0100.')
    // the same rule as the store's bk_stamp_waitlist: joining stamps the time, leaving clears it
    u.waitlistAt = p.emailOptIn ? (u.emailOptIn ? u.waitlistAt ?? now() : now()) : undefined
    Object.assign(u, { fullName: p.fullName.slice(0, 120), phone: p.phone, emailOptIn: p.emailOptIn, smsOptIn: p.smsOptIn, allergyNote: p.allergyNote.slice(0, 500) }); save()
  },
  async placeOrder({ releaseId, slotId, lines, note }) {
    if (showcase) throw new Error(SHOWCASE_CLOSED)
    const d = load(); const u = me(d); if (!u) throw new Error('Sign in to order.')
    // the same rule as the store's bk_orders_waitlist trigger: nothing is reserved while the site is a waitlist
    if (d.content.mode === 'waitlist' && !staff(d)) throw new Error('Ordering opens with the first bake. Join the waitlist to hear the day.')
    const r = d.releases.find(x => x.id === releaseId); const t = Date.now()
    if (!r || r.status !== 'open' || t < Date.parse(r.opensAt) || t > Date.parse(r.closesAt)) throw new Error('This release is not taking orders.')
    const s = r.slots.find(x => x.id === slotId); if (!s) throw new Error('Pick a pickup time for this release.')
    if (d.orders.filter(o => o.slotId === slotId && o.status !== 'cancelled').length >= s.capacity) throw new Error('That pickup time is full.')
    if (!lines.length) throw new Error('The bag is empty.')
    let units = 0; const out: Order['lines'] = []
    for (const l of lines) {
      const it = r.items.find(i => i.id === l.releaseItemId); const p = it && d.products.find(x => x.id === it.productId)
      if (!it || !p) throw new Error('An item is not in this release.')
      if (p.needsLicensedKitchen && d.content.phase !== 'shared') throw new Error(`${p.name} is not available yet.`)
      const days = [it.pickupDays, p.pickupDays].find(x => x?.length)
      if (days && !days.includes(dayOf(s.start))) throw new Error(wrongDay(p.name, days))
      if (!(l.qty >= 1)) throw new Error('Quantities start at 1.')
      if (it.priceCents === 0 && l.qty + out.filter(x => x.releaseItemId === it.id).reduce((a, x) => a + x.qty, 0) > 1) throw new Error(`${p.name} is one per order.`)
      const left = it.stock - reserved(d, it.id); if (l.qty > left) throw new Error(`Only ${left} left of ${p.name}.`)
      out.push({ releaseItemId: it.id, productId: p.id, name: p.name, qty: l.qty, unitCents: it.priceCents }); units += l.qty
    }
    const sub = out.reduce((a, l) => a + l.qty * l.unitCents, 0)
    const o: Order = { id: uid('o'), code: code(d), profileId: u.id, customerName: u.fullName, customerEmail: u.email, allergyNote: u.allergyNote || null,
      releaseId, slotId, lines: out, subtotalCents: sub, taxCents: 0, totalCents: sub, paymentStatus: 'pay_at_pickup', status: 'confirmed',
      note: note.slice(0, 300), source: 'site', createdAt: now(), updatedAt: now(), pickedUpAt: null, transactions: [] }
    d.orders.push(o); log(d, 'order', o.id, 'placed', { code: o.code, total_cents: sub, units }); save(); return clone(o)
  },
  async myOrders() { const d = load(); const u = me(d); return u ? clone(d.orders.filter(o => o.profileId === u.id).reverse()) : [] },
  async order(c) { const d = load(); const u = me(d); const o = d.orders.find(x => x.code === c.toUpperCase()); return o && u && (o.profileId === u.id || staff(d)) ? clone(o) : null },
  // the preview has no Stripe: the card payment is recorded at once, as the webhook would after Stripe's page
  async startCardPayment(id) {
    const d = load(); const u = me(d); const o = d.orders.find(x => x.id === id && x.profileId === u?.id); if (!o) throw new Error('No such order.')
    if (o.status === 'cancelled' || o.paymentStatus !== 'pay_at_pickup') throw new Error('This order is already paid.')
    o.transactions.push({ id: uid('t'), kind: 'payment', method: 'card', amountCents: o.totalCents, at: now(), note: 'Stripe (preview)', ref: uid('pi_preview_') }); o.paymentStatus = 'paid'
    log(d, 'transaction', o.id, 'insert', { code: o.code, method: 'card', amount_cents: o.totalCents }); save(); return null
  },
  // the same rules as bk_change_my_slot: your own order, still confirmed, before ordering closes, room in the window, the right day
  async changeSlot(id, slotId) {
    const d = load(); const u = me(d); if (!u) throw new Error('Sign in to change your order.')
    const o = d.orders.find(x => x.id === id && x.profileId === u.id); if (!o) throw new Error('No such order.')
    const r = d.releases.find(x => x.id === o.releaseId)
    if (!r || o.status !== 'confirmed' || Date.now() > Date.parse(r.closesAt)) throw new Error('The pickup time can no longer be changed online; message the kitchen.')
    const s = r.slots.find(x => x.id === slotId); if (!s) throw new Error('Pick a pickup time from this release.')
    if (s.id === o.slotId) return clone(o)
    if (d.orders.filter(x => x.slotId === s.id && x.status !== 'cancelled').length >= s.capacity) throw new Error('That pickup time is full.')
    for (const l of o.lines) {
      const it = r.items.find(i => i.id === l.releaseItemId); const p = d.products.find(x => x.id === l.productId)
      const days = [it?.pickupDays, p?.pickupDays].find(x => x?.length)
      if (days && !days.includes(dayOf(s.start))) throw new Error(wrongDay(l.name, days))
    }
    const was = o.slotId; o.slotId = s.id; o.updatedAt = now()
    log(d, 'order', o.id, 'pickup_changed_by_customer', { code: o.code, from_slot: was, to_slot: s.id }); save(); return clone(o)
  },
  // Logan 2026-12-18: "no cancellations" — every sale is final; staff cancel in the Kitchen
  async cancelOrder(_id) { throw new Error('Orders can’t be cancelled; every sale is final. Message the kitchen if something is wrong.') },
  async newsletters() { const d = load(); return clone((d.newsletters ?? []).filter(n => n.status === 'sent' || staff(d))).sort((a, b) => (b.sentAt ?? b.createdAt).localeCompare(a.sentAt ?? a.createdAt)) },
  async unsubscribe(token) {
    // the preview has no signed links: a token is the member's id, and only the signed-in member can use their own
    const d = load(); const u = d.users.find(x => x.id === token.split('.')[0])
    if (!u) throw new Error('That link didn’t work. Turn the newsletter off on your profile instead.')
    u.emailOptIn = false; log(d, 'profile', u.id, 'unsubscribe', {}); save()
  },
  async saveNewsletter(n) {
    const d = load(); needStaff(d)
    if (n.subject.trim().length < 2 || n.subject.length > 120) throw new Error('Give the issue a subject of 2 to 120 characters.')
    if (!/^[a-z0-9][a-z0-9-]{1,60}$/.test(n.campaign)) throw new Error('Use lowercase letters, numbers and dashes for the campaign tag.')
    const list = d.newsletters ?? (d.newsletters = []); const i = list.findIndex(x => x.id === n.id)
    if (i >= 0 && list[i].status === 'sent') throw new Error('This issue has been sent and cannot be changed.')
    const keep = { ...clone(n), status: 'draft' as const, updatedAt: now() }; if (i >= 0) list[i] = keep; else list.unshift(keep)
    log(d, 'newsletter', n.id, i >= 0 ? 'update' : 'insert', { campaign: n.campaign }); save()
  },
  async deleteNewsletter(id) { const d = load(); needStaff(d); d.newsletters = (d.newsletters ?? []).filter(n => n.id !== id || n.status === 'sent'); save() },
  async myPreorder() { const u = me(load()); return { ...(u?.preorder ?? {}) } },
  async setPreorder(productId, qty) {
    const d = load(); const u = me(d); if (!u) throw new Error('Sign in to pre-order.')
    if (qty < 0 || qty > 20) throw new Error('Pre-order between 0 and 20 of an item.')
    const p = { ...(u.preorder ?? {}) }, old = p[productId] ?? 0; if (qty) p[productId] = qty; else delete p[productId]
    u.preorder = p
    if (old !== qty) {   // the same log as bk_preorder_events
      const log = d.preChanges ??= []
      log.push({ id: log.length + 1, at: now(), userId: u.id, productId, oldQty: old, newQty: qty, kind: !old ? 'add' : !qty ? 'remove' : qty > old ? 'raise' : 'cut' })
    }
    if (qty && !u.emailOptIn) { u.emailOptIn = true; u.waitlistAt = now() }   // the same as bk_set_preorder: pre-ordering joins the list
    save()
  },
  async waitlistBoard() {
    const d = load(); needStaff(d)
    const live = d.orders.filter(o => o.status !== 'cancelled')
    const bought = (id: string) => {
      const os = live.filter(o => o.profileId === id), qty = new Map<string, number>()
      for (const o of os) for (const l of o.lines) qty.set(l.name, (qty.get(l.name) ?? 0) + l.qty)
      return { orders: os.length, ordered: [...qty].map(([n, q]) => `${q} × ${n}`).join(', '), spentCents: os.reduce((t, o) => t + o.totalCents, 0) }
    }
    const pre = (u: User) => {
      const ls = Object.entries(u.preorder ?? {}).map(([id, q]) => ({ p: d.products.find(x => x.id === id), q })).filter(x => x.p)
      return { preordered: ls.map(x => `${x.q} × ${x.p!.name}`).join(', '), preorderCents: ls.reduce((t, x) => t + x.q * x.p!.priceCents, 0) }
    }
    // the waitlist preview shows a few sample people ahead of anyone who joins in it, so the list isn't empty
    const sample = import.meta.env.VITE_PREVIEW_MODE === 'waitlist' ? [['Maria Rossi', 0, ''], ['Andre Thomas', 0, ''], ['Jenna Okafor', 0, ''], ['Sam Park', 0, ''], ['Dana Wells', 0, ''], ['Kofi Lartey', 0, '']]
      .map(([fullName, orders, ordered], i) => ({ at: new Date(Date.parse('2026-12-18T15:00:00Z') + i * 2.6e6).toISOString(), fullName: fullName as string, email: (fullName as string).toLowerCase().replace(' ', '.') + '@example.test', preordered: i === 1 ? '2 × Country sourdough' : i === 3 ? '1 × Olive oil focaccia, 2 × Fresh egg tagliatelle' : '', preorderCents: i === 1 ? 3600 : i === 3 ? 5600 : 0,
        orders: orders as number, ordered: ordered as string, spentCents: orders ? 4700 : 0, sample: true })) : []
    const real = d.users.filter(u => u.emailOptIn).map(u => ({ at: u.waitlistAt ?? u.joinedAt ?? now(), fullName: u.fullName, email: u.email, ...pre(u), ...bought(u.id), sample: false }))
    // people who left the list but still hold a pre-order: shown after the line, without a place (as bk_waitlist_board)
    const left = d.users.filter(u => !u.emailOptIn && Object.keys(u.preorder ?? {}).length)
      .map(u => ({ place: null, onList: false, joined: u.joinedAt ?? now(), fullName: u.fullName, email: u.email, ...pre(u), ...bought(u.id), sample: false }))
    return [...[...sample, ...real].sort((a, b) => a.at.localeCompare(b.at)).map(({ at, ...r }, i) => ({ place: i + 1 as number | null, onList: true, joined: at, ...r })), ...left]
  },
  async preorderHistory(limit = 300) {
    const d = load(); needStaff(d)
    const listed = d.users.filter(u => u.emailOptIn).sort((a, b) => (a.waitlistAt ?? a.joinedAt ?? '').localeCompare(b.waitlistAt ?? b.joinedAt ?? ''))
    return (d.preChanges ?? []).slice(-limit).reverse().map(c => {
      const u = d.users.find(x => x.id === c.userId), i = listed.findIndex(x => x.id === c.userId)
      return { id: c.id, at: c.at, place: i < 0 ? null : i + 1, fullName: u?.fullName || '(no name given)', onList: !!u?.emailOptIn,
        product: d.products.find(p => p.id === c.productId)?.name ?? '(removed item)', oldQty: c.oldQty, newQty: c.newQty, kind: c.kind, via: 'site' }
    })
  },
  async requestJarvisFiling() {
    // the preview has no kitchen app or Jarvis: the request is marked filed at once so the button's states can be seen
    const d = load(); needStaff(d); const rs = d.jarvisRequests ??= []
    rs.unshift({ id: rs.length + 1, requestedAt: now(), status: 'filed', doneAt: now(), recordRef: 'PREVIEW', note: 'Preview only: nothing was sent to Jarvis.' })
    save()
  },
  async jarvisRequests() { const d = load(); needStaff(d); return (d.jarvisRequests ?? []).slice(0, 5) },
  async waitlist() { const d = load(); needStaff(d); return d.users.filter(u => u.emailOptIn).map(u => ({ name: u.fullName, email: u.email, at: u.joinedAt ?? '' })).sort((a, b) => b.at.localeCompare(a.at)) },
  async newsletterAudience() { const d = load(); needStaff(d); return d.users.filter(u => u.emailOptIn).length },
  async sendNewsletter(id, test) {
    // the preview sends nothing: it marks the issue sent and counts who would have had it
    const d = load(); needStaff(d); const n = (d.newsletters ?? []).find(x => x.id === id); if (!n) throw new Error('No such issue.')
    if (test) return { sent: 1 }
    if (n.status !== 'draft') throw new Error('This issue is already sent or being sent.')
    const count = d.users.filter(u => u.emailOptIn).length
    Object.assign(n, { status: 'sent', sentAt: now(), sentCount: count }); log(d, 'newsletter', n.id, 'sent', { campaign: n.campaign, sent: count }); save(); return { sent: count }
  },
  async notices() {
    const d = load(); const u = me(d); if (!u) return []
    const read = new Set(u.readNotices ?? [])
    return clone((d.notices ?? []).filter(n => !n.profileId || n.profileId === u.id || staff(d))).map(n => ({ ...n, read: read.has(n.id) })).sort((a, b) => b.at.localeCompare(a.at))
  },
  async markNoticesRead(ids) {
    const d = load(); const u = me(d); if (!u || !ids.length) return
    u.readNotices = [...new Set([...(u.readNotices ?? []), ...ids])].slice(-300); save()
  },
  async sendNotice(n) {
    const d = load(); needStaff(d)
    const title = n.title.trim(), body = n.body.trim()
    if (title.length < 2 || title.length > 90) throw new Error('Give the note a title of 2 to 90 characters.')
    if (body.length > 600) throw new Error('Keep the note under 600 characters.')
    const x: StoredNotice = { id: uid('n'), kind: n.kind, title, body, profileId: n.profileId, at: now() }
    d.notices = [x, ...(d.notices ?? [])]; log(d, 'notice', x.id, 'insert', { kind: x.kind, to: x.profileId ? 'one' : 'all' }); save()
  },
  async deleteNotice(id) { const d = load(); needStaff(d); d.notices = (d.notices ?? []).filter(n => n.id !== id); log(d, 'notice', id, 'delete', {}); save() },
  async saveRelease(r) {
    const d = load(); needStaff(d)
    if (Date.parse(r.closesAt) <= Date.parse(r.opensAt)) throw new Error('Ordering has to close after it opens.')
    if (r.status !== 'draft' && d.releases.some(x => x.id !== r.id && x.weekOf === r.weekOf && x.status !== 'draft')) throw new Error('Another release already uses that week.')
    const i = d.releases.findIndex(x => x.id === r.id); const keep = clone(r)
    if (i >= 0) d.releases[i] = keep; else d.releases.push(keep)
    log(d, 'release', r.id, i >= 0 ? 'update' : 'insert', { title: r.title, status: r.status, week_of: r.weekOf }); save()
  },
  async saveProduct(p) {
    const d = load(); needStaff(d)
    if (!/^[a-z0-9][a-z0-9-]{1,60}$/.test(p.slug)) throw new Error('Use lowercase letters, numbers and dashes for the web name.')
    if (d.products.some(x => x.slug === p.slug && x.id !== p.id)) throw new Error('Another product already uses that web name.')
    const i = d.products.findIndex(x => x.id === p.id); if (i >= 0) d.products[i] = clone(p); else d.products.push(clone(p))
    log(d, 'product', p.id, i >= 0 ? 'update' : 'insert', { name: p.name, price_cents: p.priceCents }); save()
  },
  async saveContent(c) { const d = load(); needStaff(d); d.content = { ...d.content, ...clone(c) }; log(d, 'content', Object.keys(c).join(','), 'update', c); save() },
  async allOrders(releaseId) { const d = load(); needStaff(d); return clone(d.orders.filter(o => o.releaseId === releaseId)) },
  async setStatus(id, status: OrderStatus) {
    const d = load(); needStaff(d); const o = d.orders.find(x => x.id === id); if (!o) throw new Error('No such order.')
    o.status = status; o.updatedAt = now(); o.pickedUpAt = status === 'picked_up' ? now() : o.pickedUpAt
    log(d, 'order', o.id, 'update', { code: o.code, status }); save()
  },
  async recordPayment(id, method, amountCents, note) {
    const d = load(); needStaff(d); const o = d.orders.find(x => x.id === id); if (!o) throw new Error('No such order.')
    o.transactions.push({ id: uid('t'), kind: 'payment', method, amountCents, at: now(), note: note ?? null }); o.paymentStatus = 'paid'
    log(d, 'transaction', o.id, 'insert', { code: o.code, method, amount_cents: amountCents }); save()
  },
  // refunds: stored negative, like the database; the order's status follows (bk_refund_order, bk_record_stripe_refund)
  async refundOrder(id, amountCents, method, note) {
    const d = load(); needStaff(d); const o = d.orders.find(x => x.id === id); if (!o) throw new Error('No such order.')
    if (!(amountCents > 0)) throw new Error('How much should go back?')
    if (amountCents > paidOn(o)) throw new Error('That is more than was paid on this order.')
    o.transactions.push({ id: uid('t'), kind: 'refund', method, amountCents: -amountCents, at: now(), note: note || null })
    o.paymentStatus = paidOn(o) <= 0 ? 'refunded' : 'part_refunded'
    log(d, 'transaction', o.id, 'insert', { code: o.code, kind: 'refund', method, amount_cents: -amountCents }); save(); return o.paymentStatus
  },
  async cardRefund(id, amountCents) {
    const d = load(); needStaff(d); const o = d.orders.find(x => x.id === id); if (!o) throw new Error('No such order.')
    const card = [...o.transactions].reverse().find(t => t.kind === 'payment' && t.ref?.startsWith('pi_') && t.amountCents >= amountCents)
    if (!card) throw new Error('This order has no card payment through Stripe that size. Record a Zelle, Cash App or cash refund instead.')
    if (amountCents > paidOn(o)) throw new Error('That is more than was paid on this order.')
    o.transactions.push({ id: uid('t'), kind: 'refund', method: 'card', amountCents: -amountCents, at: now(), note: 'Stripe refund (preview)', ref: uid('re_preview_') })
    o.paymentStatus = paidOn(o) <= 0 ? 'refunded' : 'part_refunded'
    log(d, 'transaction', o.id, 'insert', { code: o.code, kind: 'refund', method: 'card', amount_cents: -amountCents }); save(); return 'Refunded to the card.'
  },
  // the preview has no reader: the customer "taps" three seconds after the charge starts
  async reader(action, orderId, pi) {
    const d = load(); needStaff(d)
    if (action === 'cancel') { onReader = null; return { state: 'idle', message: 'The reader is clear.' } }
    const o = d.orders.find(x => x.id === orderId); if (!o) throw new Error('No such order.')
    if (action === 'charge') {
      if (o.status === 'cancelled') throw new Error('This order is cancelled.')
      if (o.paymentStatus !== 'pay_at_pickup') throw new Error('This order is already paid.')
      onReader = { orderId: o.id, pi: uid('pi_preview_'), at: Date.now() }
      return { state: 'waiting', message: 'Waiting for the card on the reader.', paymentIntent: onReader.pi }
    }
    if (!onReader || onReader.pi !== pi) return { state: 'idle', message: 'The reader is not working on this order.' }
    if (Date.now() - onReader.at < 3000) return { state: 'waiting', message: 'Waiting for the card on the reader.', paymentIntent: pi }
    const due = o.totalCents - paidOn(o); onReader = null
    o.transactions.push({ id: uid('t'), kind: 'payment', method: 'card', amountCents: due, at: now(), note: 'Card reader (preview)', ref: pi }); o.paymentStatus = 'paid'
    log(d, 'transaction', o.id, 'insert', { code: o.code, method: 'card', amount_cents: due }); save()
    return { state: 'done', message: 'Paid on the reader.', paymentIntent: pi }
  },
  async activity() { const d = load(); needStaff(d); return clone(d.events) },
  subscribe(fn) { listeners.add(fn); const f = (e: StorageEvent) => { if (e.key === KEY) { db = null; fn() } }; addEventListener('storage', f); return () => { listeners.delete(fn); removeEventListener('storage', f) } },
}
