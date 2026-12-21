// Live adapter for the shared Supabase schema (tables bk_*). Customers read through row-level security and order
// only through bk_place_order / bk_cancel_my_order; staff write tables directly (RLS: bk_is_staff()).
import { createClient } from '@supabase/supabase-js'
import type { ActivityEvent, DataStore, Newsletter, Notice, Order, Product, Profile, Release, SiteContent } from './types'
import { seedContent } from '../content/seed'
import { visitTags } from './track'
import { checkNewPassword } from './password'
import type { SupabaseClient } from '@supabase/supabase-js'
import { authLinkFailed, takeAuthTokens } from './authlink'

// The live client, for the Kitchen's two-step sign-in (views/StaffGate.tsx). null in the browser preview.
export let liveClient: SupabaseClient | null = null

export function supabaseStore(url: string, key: string): DataStore {
  const sb = createClient(url, key)
  liveClient = sb
  const listeners = new Set<() => void>(); const ping = () => listeners.forEach(f => f())
  sb.auth.onAuthStateChange(() => ping())
  // a confirmation link opened this visit (lib/authlink.ts): sign the visitor in with what it carried
  const fromLink = takeAuthTokens()
  if (fromLink) sb.auth.setSession(fromLink).then(({ error }) => { if (error) authLinkFailed(); ping() }, () => { authLinkFailed(); ping() })
  sb.channel('bk-live').on('postgres_changes', { event: '*', schema: 'public', table: 'bk_orders' }, ping)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'bk_release_items' }, ping)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'bk_notices' }, ping).subscribe()
  const ok = ({ data, error }: { data: any; error: any }): any => { if (error) throw new Error(sentence(error.message)); return data }
  const sentence = (m: string) => m ? m.charAt(0).toUpperCase() + m.slice(1).replace(/\.?$/, '.') : 'Something went wrong. Try again.'

  const product = (r: any): Product => ({ id: r.id, slug: r.slug, name: r.name, category: r.category, description: r.description, ingredients: r.ingredients ?? [],
    allergens: r.allergens ?? [], unit: r.unit, priceCents: r.price_cents, imagePath: r.image_path, needsLicensedKitchen: r.needs_licensed_kitchen, active: r.active, sort: r.sort, pickupDays: r.pickup_days?.length ? r.pickup_days : null })
  const order = (r: any): Order => ({ id: r.id, code: r.code, profileId: r.profile_id, customerName: r.bk_profiles?.full_name ?? r.walk_in_name ?? '', customerEmail: r.bk_profiles?.email ?? '',
    allergyNote: r.bk_profiles?.allergy_note ?? null, releaseId: r.release_id, slotId: r.slot_id,
    lines: (r.bk_order_items ?? []).map((l: any) => ({ releaseItemId: l.release_item_id, productId: l.product_id, name: l.name, qty: l.qty, unitCents: l.unit_price_cents })),
    subtotalCents: r.subtotal_cents, taxCents: r.tax_cents, totalCents: r.total_cents, paymentStatus: r.payment_status, status: r.status, note: r.note ?? '', source: r.source,
    createdAt: r.created_at, updatedAt: r.updated_at, pickedUpAt: r.picked_up_at,
    transactions: (r.bk_transactions ?? []).map((t: any) => ({ id: t.id, kind: t.kind, method: t.method, amountCents: t.amount_cents, at: t.created_at, note: t.note, ref: t.provider_ref ?? null })) })
  const ORDER = '*, bk_order_items(*), bk_transactions(*)'
  // the kitchen's card actions (supabase/functions/bk-kitchen-pay): reader at pickup and card refunds
  const kitchenPay = async (body: Record<string, unknown>, fallback: string) => {
    const { data, error } = await sb.functions.invoke('bk-kitchen-pay', { body })
    if (error || data?.error) { let m = data?.error; try { m = m ?? (await (error as any)?.context?.json())?.error } catch { /* no body */ } throw new Error(m ?? fallback) }
    return data
  }

  const store: DataStore = {
    mode: 'supabase',
    async products() { return ok(await sb.from('bk_products').select('id,slug,name,category,description,ingredients,allergens,unit,price_cents,image_path,needs_licensed_kitchen,active,sort,pickup_days').order('sort')).map(product) },
    async releases() {
      const [rs, items, stock, slots, load, prods] = await Promise.all([
        sb.from('bk_releases').select('*').order('week_of', { ascending: false }), sb.from('bk_release_items').select('*'),
        sb.from('bk_release_stock').select('*'), sb.from('bk_pickup_slots').select('*').order('starts_at'), sb.from('bk_slot_load').select('*'), sb.from('bk_products').select('id,pickup_days')])
      const st = new Map(ok(stock).map((s: any) => [s.release_item_id, s])); const ld = new Map(ok(load).map((s: any) => [s.slot_id, s.booked]))
      const days = new Map(ok(prods).map((p: any) => [p.id, p.pickup_days]))   // a product's own pickup days stand when the release sets none
      const all = ok(rs) as any[]; const byWeek = [...all].filter(r => r.status !== 'draft').sort((a, b) => a.week_of.localeCompare(b.week_of)).map(r => r.id)
      return all.map((r): Release => ({ id: r.id, number: byWeek.indexOf(r.id) + 1 || byWeek.length + 1, title: r.title, weekOf: r.week_of, story: r.story, status: r.status,
        opensAt: r.opens_at, closesAt: r.closes_at,
        items: ok(items).filter((i: any) => i.release_id === r.id).sort((a: any, b: any) => a.sort - b.sort).map((i: any) => { const s: any = st.get(i.id)
          return { id: i.id, productId: i.product_id, stock: i.qty_total, sold: s?.qty_reserved ?? 0, priceCents: s?.price_cents ?? i.price_cents ?? 0, sort: i.sort, pickupDays: [i.pickup_days, days.get(i.product_id)].find(x => x?.length) ?? null } }),
        slots: ok(slots).filter((s: any) => s.release_id === r.id).map((s: any) => ({ id: s.id, start: s.starts_at, end: s.ends_at, capacity: s.capacity, booked: ld.get(s.id) ?? 0 })) }))
    },
    async currentRelease() {
      const rs = await store.releases()
      return rs.filter(r => r.status === 'open').sort((a, b) => b.weekOf.localeCompare(a.weekOf))[0] ?? rs.filter(r => r.status === 'scheduled').sort((a, b) => a.weekOf.localeCompare(b.weekOf))[0] ?? null
    },
    async content() {
      const rows = ok(await sb.from('bk_content').select('key, body')) as any[]; const get = (k: string) => rows.find(r => r.key === k)?.body
      const story = get('site.story'), history = get('site.history')
      return { mode: get('site.mode')?.mode === 'waitlist' ? 'waitlist' : 'store', phase: get('kitchen.phase')?.phase === 'apartment' ? 'apartment' : 'shared',
        story: Array.isArray(story?.paragraphs) ? story.paragraphs : typeof story?.text === 'string' ? story.text.split(/\n\s*\n/) : seedContent.story,
        history: Array.isArray(history) ? history : Array.isArray(history?.entries) ? history.entries : seedContent.history,
        pickup: get('site.pickup')?.text ?? seedContent.pickup, divider: get('site.divider')?.theme ?? seedContent.divider, pay: { ...seedContent.pay!, ...(get('site.pay') ?? {}) } } satisfies SiteContent
    },
    async me() {
      const { data: { user } } = await sb.auth.getUser(); if (!user) return null
      const p = ok(await sb.from('bk_profiles').select('*').eq('id', user.id).maybeSingle()) as any
      // A customer who ticked "email me" before confirming their address: apply it on their first signed-in visit.
      // The ask travels with the account (bk_join, set at sign-up) so it also holds when the email is opened on another
      // device; the note in this browser covers accounts made before 2026-12-19.
      // The mark is cleared first and the ask applied only once that worked, so it can never come back and switch the
      // email on again after someone has turned it off in their profile.
      const pend = 'bk.optin.' + (user.email ?? '').toLowerCase()
      let asked = !!localStorage.getItem(pend)
      if (p && user.user_metadata?.bk_join === true) asked = !(await sb.auth.updateUser({ data: { bk_join: null } })).error || asked
      if (p && !p.email_opt_in && asked) { await sb.from('bk_profiles').update({ email_opt_in: true }).eq('id', p.id); p.email_opt_in = true }
      if (p) localStorage.removeItem(pend)
      return p ? { id: p.id, email: p.email ?? user.email ?? '', fullName: p.full_name, phone: p.phone ?? '', role: p.role, emailOptIn: p.email_opt_in, smsOptIn: p.sms_opt_in, allergyNote: p.allergy_note ?? '' } : null
    },
    async signUp(email, password, fullName, emailOptIn, zip) {
      // bk_attr: the ZIP (reduced to a neighborhood in the database) and this visit's campaign tags, for the marketing numbers
      await checkNewPassword(password, email)
      const bk_attr = { zip: /^\d{5}$/.test(zip ?? '') ? zip : null, utm: visitTags() }
      const r = ok(await sb.auth.signUp({ email, password, options: { data: { full_name: fullName, bk_attr, ...(emailOptIn ? { bk_join: true } : {}) }, emailRedirectTo: location.origin + location.pathname.replace(/[^/]*$/, '') } })) as any   // no '#page' on the return address: the link adds its own '#' part (lib/authlink.ts)
      if (r.session && emailOptIn) await sb.from('bk_profiles').update({ email_opt_in: true }).eq('id', r.user.id)
      if (!r.session) { if (emailOptIn) localStorage.setItem('bk.optin.' + email.toLowerCase(), '1'); return null }   // confirmation email sent; the form says so
      return store.me()
    },
    async signIn(email, password) { ok(await sb.auth.signInWithPassword({ email, password })); return (await store.me())! },
    async signOut() { await sb.auth.signOut() },
    async saveProfile(p: Profile) { ok(await sb.from('bk_profiles').update({ full_name: p.fullName, phone: p.phone || null, email_opt_in: p.emailOptIn, sms_opt_in: p.smsOptIn, allergy_note: p.allergyNote || null }).eq('id', p.id)); ping() },
    async placeOrder({ releaseId, slotId, lines, note }) {
      const o = ok(await sb.rpc('bk_place_order', { p_release: releaseId, p_slot: slotId, p_items: lines.map(l => ({ release_item_id: l.releaseItemId, qty: l.qty })), p_note: note || null })) as any
      sb.rpc('bk_attribute_order', { p_order: o.id, p_utm: visitTags() }).then(() => {}, () => {})   // marketing tag; never blocks the order
      ping(); return (await store.order(o.code))!
    },
    async myOrders() {
      const { data: { user } } = await sb.auth.getUser(); if (!user) return []
      return ok(await sb.from('bk_orders').select(ORDER).eq('profile_id', user.id).order('created_at', { ascending: false })).map(order)
    },
    async order(code) { const r = ok(await sb.from('bk_orders').select(ORDER).eq('code', code.toUpperCase()).maybeSingle()); return r ? order(r) : null },
    async changeSlot(id, slotId) { const r = ok(await sb.rpc('bk_change_my_slot', { p_order: id, p_slot: slotId })) as any; ping(); return (await store.order(r.code))! },
    async cancelOrder(id) { const r = ok(await sb.rpc('bk_cancel_my_order', { p_order: id })) as any; ping(); return (await store.order(r.code))! },
    async newsletters(): Promise<Newsletter[]> {
      return ok(await sb.from('bk_newsletters').select('*').order('created_at', { ascending: false }).limit(60)).map((n: any): Newsletter => ({ id: n.id, subject: n.subject,
        preheader: n.preheader ?? '', body: n.body ?? '', releaseId: n.release_id, campaign: n.campaign, status: n.status, draftedBy: n.drafted_by, createdAt: n.created_at,
        updatedAt: n.updated_at, sentAt: n.sent_at, sentCount: n.sent_count }))
    },
    async unsubscribe(token) {
      const { data, error } = await sb.functions.invoke('bk-newsletter', { body: { unsubscribe: token } })
      if (error || data?.error) throw new Error(data?.error ?? 'That link didn’t work. Turn the newsletter off on your profile instead.'); ping()
    },
    async saveNewsletter(n) {
      const { data: { user } } = await sb.auth.getUser()
      ok(await sb.from('bk_newsletters').upsert({ id: n.id, subject: n.subject.trim(), preheader: n.preheader.trim(), body: n.body, release_id: n.releaseId, campaign: n.campaign,
        status: 'draft', drafted_by: n.draftedBy, created_by: user?.id })); ping()
    },
    async deleteNewsletter(id) { ok(await sb.from('bk_newsletters').delete().eq('id', id).neq('status', 'sent')); ping() },
    async waitlist() {
      const rows = ok(await sb.from('bk_profiles').select('full_name,email,consent_at,created_at').eq('email_opt_in', true).order('created_at', { ascending: false }).limit(500)) as any[]
      return rows.map(p => ({ name: p.full_name ?? '', email: p.email ?? '', at: p.consent_at ?? p.created_at }))
    },
    async waitlistBoard() {
      return (ok(await sb.rpc('bk_waitlist_board')) as any[]).map(r => ({ place: r.place, joined: r.joined, fullName: r.full_name ?? '', email: r.email ?? '',
        preordered: r.preordered ?? '', preorderCents: r.preorder_cents ?? 0,
        orders: r.orders ?? 0, ordered: r.ordered ?? '', spentCents: r.spent_cents ?? 0, onList: r.on_list ?? true }))
    },
    async preorderHistory(limit = 300) {
      return (ok(await sb.rpc('bk_preorder_history', { p_limit: limit })) as any[]).map(r => ({ id: r.id, at: r.at, place: r.place ?? null,
        fullName: r.full_name ?? '', onList: !!r.on_list, product: r.product ?? '', oldQty: r.old_qty, newQty: r.new_qty, kind: r.kind, via: r.via }))
    },
    async requestJarvisFiling() { ok(await sb.rpc('bk_request_jarvis_filing')) },
    async jarvisRequests() {
      return (ok(await sb.rpc('bk_jarvis_requests_list', { p_limit: 5 })) as any[]).map(r => ({ id: r.id, requestedAt: r.requested_at, status: r.status,
        doneAt: r.done_at ?? null, recordRef: r.record_ref ?? null, note: r.note ?? null }))
    },
    async myPreorder() {
      const { data: { user } } = await sb.auth.getUser()
      if (!user) return {}
      const rows = ok(await sb.from('bk_preorders').select('product_id,qty').eq('profile_id', user.id)) as any[]
      return Object.fromEntries(rows.map(r => [r.product_id, r.qty]))
    },
    async setPreorder(productId, qty) { ok(await sb.rpc('bk_set_preorder', { p_product: productId, p_qty: qty })); ping() },
    async newsletterAudience() { return ok(await sb.rpc('bk_newsletter_audience')) as number },
    async startCardPayment(id) {
      const { data, error } = await sb.functions.invoke('bk-card-checkout', { body: { order_id: id } })
      if (error || data?.error || !data?.url) { let m = data?.error; try { m = m ?? (await (error as any)?.context?.json())?.error } catch { /* no body */ } throw new Error(m ?? 'The card page could not be opened. Try again, or use Zelle or Cash App.') }
      return data.url as string
    },
    async sendNewsletter(id, test) {
      const { data, error } = await sb.functions.invoke('bk-newsletter', { body: { newsletter_id: id, test } })
      if (error || data?.error) { let m = data?.error; try { m = m ?? (await (error as any)?.context?.json())?.error } catch { /* no body */ } throw new Error(m ?? 'The newsletter could not be sent. Try again.') }
      ping(); return data
    },
    async notices(): Promise<Notice[]> {
      const { data: { user } } = await sb.auth.getUser(); if (!user) return []
      const [ns, rd] = await Promise.all([sb.from('bk_notices').select('*').order('created_at', { ascending: false }).limit(100), sb.from('bk_notice_reads').select('notice_id')])
      const read = new Set(ok(rd).map((x: any) => x.notice_id))
      return ok(ns).map((n: any) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body ?? '', profileId: n.profile_id, at: n.created_at, read: read.has(n.id) }))
    },
    async markNoticesRead(ids) {
      const { data: { user } } = await sb.auth.getUser(); if (!user || !ids.length) return
      ok(await sb.from('bk_notice_reads').upsert(ids.map(id => ({ notice_id: id, profile_id: user.id })), { ignoreDuplicates: true })); ping()
    },
    async sendNotice(n) {
      const { data: { user } } = await sb.auth.getUser()
      ok(await sb.from('bk_notices').insert({ kind: n.kind, title: n.title.trim(), body: n.body.trim(), profile_id: n.profileId, created_by: user?.id })); ping()
    },
    async deleteNotice(id) { ok(await sb.from('bk_notices').delete().eq('id', id)); ping() },
    async saveRelease(r) {
      ok(await sb.from('bk_releases').upsert({ id: r.id, week_of: r.weekOf, title: r.title, story: r.story, status: r.status, opens_at: r.opensAt, closes_at: r.closesAt }))
      if (r.items.length) ok(await sb.from('bk_release_items').upsert(r.items.map(i => ({ id: i.id, release_id: r.id, product_id: i.productId, qty_total: i.stock, price_cents: i.priceCents, sort: i.sort, pickup_days: i.pickupDays?.length ? i.pickupDays : null }))))
      if (r.slots.length) ok(await sb.from('bk_pickup_slots').upsert(r.slots.map(s => ({ id: s.id, release_id: r.id, starts_at: s.start, ends_at: s.end, capacity: s.capacity }))))
      ping()
    },
    async saveProduct(p) {
      ok(await sb.from('bk_products').upsert({ id: p.id, slug: p.slug, name: p.name, category: p.category, description: p.description, ingredients: p.ingredients, allergens: p.allergens,
        unit: p.unit, price_cents: p.priceCents, image_path: p.imagePath, needs_licensed_kitchen: p.needsLicensedKitchen, active: p.active, sort: p.sort, pickup_days: p.pickupDays?.length ? p.pickupDays : null })); ping()
    },
    async saveContent(c) {
      const rows: { key: string; body: unknown }[] = []
      if (c.mode) rows.push({ key: 'site.mode', body: { mode: c.mode } })
      if (c.phase) rows.push({ key: 'kitchen.phase', body: { phase: c.phase } })
      if (c.story) rows.push({ key: 'site.story', body: { paragraphs: c.story } })
      if (c.history) rows.push({ key: 'site.history', body: c.history })
      if (c.pickup !== undefined) rows.push({ key: 'site.pickup', body: { text: c.pickup } })
      if (c.divider) rows.push({ key: 'site.divider', body: { theme: c.divider } })
      if (c.pay) rows.push({ key: 'site.pay', body: c.pay })
      ok(await sb.from('bk_content').upsert(rows)); ping()
    },
    async allOrders(releaseId) { return ok(await sb.from('bk_orders').select(ORDER + ', bk_profiles(full_name, email, allergy_note)').eq('release_id', releaseId).order('created_at')).map(order) },
    async setStatus(id, status) { ok(await sb.from('bk_orders').update({ status, picked_up_at: status === 'picked_up' ? new Date().toISOString() : null }).eq('id', id)); ping() },
    async refundOrder(id, amountCents, method, note) {
      const { data, error } = await sb.rpc('bk_refund_order', { p_order: id, p_amount_cents: amountCents, p_method: method, p_note: note ?? null })
      if (error) throw new Error(/only \d+ cents/.test(error.message) ? `That is more than was paid on this order.` : error.message)
      ping(); return data as string
    },
    async cardRefund(id, amountCents) {
      const data = await kitchenPay({ action: 'card_refund', order_id: id, amount_cents: amountCents }, 'Stripe did not take the refund. Try again, or refund it in the Stripe dashboard.')
      ping(); return data.message as string
    },
    async reader(action, orderId, paymentIntent) {
      const data = await kitchenPay({ action: `reader_${action}`, order_id: orderId, payment_intent: paymentIntent }, 'The card reader did not answer. Try again.')
      if (data.state === 'done') ping()
      return { state: data.state, message: data.message, paymentIntent: data.payment_intent ?? paymentIntent }
    },
    async recordPayment(id, method, amountCents, note) {
      const { data: { user } } = await sb.auth.getUser()
      ok(await sb.from('bk_transactions').insert({ order_id: id, kind: 'payment', method, amount_cents: amountCents, by_profile: user?.id, note: note ?? null }))
      ok(await sb.from('bk_orders').update({ payment_status: 'paid' }).eq('id', id)); ping()
    },
    async activity(): Promise<ActivityEvent[]> {
      return ok(await sb.from('bk_events').select('*').order('seq', { ascending: false }).limit(200)).map((e: any) => ({ seq: e.seq, at: e.at, entity: e.entity, entityId: e.entity_id, action: e.action, data: e.data }))
    },
    subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn) } },
  }
  return store
}
