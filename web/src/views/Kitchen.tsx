import { useEffect, useState } from 'react'
import { useApp } from '../App'
import { resetDemo } from '../lib/demo'
import { fmtTime, money, payWords, slotLabel, statusWords, store } from '../lib/store'
import { isStaff } from '../lib/types'
import type { Category, HistoryEntry, Newsletter, NoticeKind, Order, OrderStatus, Product, Release, SiteContent, Unit } from '../lib/types'
import { useLive } from './ui'
import { Garland } from './ui'
import { defaultDivider, dividerRenamed, dividerThemes } from '../content/dividers'
import { dayName, dayOf, dayWords } from '../lib/days'
import { renderNewsletter } from '../../supabase/functions/_shared/newsletter'
import { campaignFor, draftFromRelease } from '../lib/newsletterDraft'

const newId = () => crypto.randomUUID()
const dollars = (c: number) => (c / 100).toFixed(2)
const cents = (s: string) => Math.round(parseFloat(s || '0') * 100)
// datetime-local in New York time <-> ISO
const local = (iso: string) => { const d = new Date(iso); const p = (t: string) => d.toLocaleString('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', [t]: t === 'year' ? 'numeric' : '2-digit' } as any)
  return `${p('year')}-${p('month')}-${p('day')}T${p('hour').padStart(2, '0')}:${p('minute').padStart(2, '0')}` }
const fromLocal = (v: string) => { const guess = new Date(v + 'Z'); const off = guess.getTime() - Date.parse(local(guess.toISOString()) + 'Z'); return new Date(guess.getTime() + off).toISOString() }

export function Kitchen() {
  const { me } = useApp()
  const [tab, setTab] = useState<'orders' | 'money' | 'release' | 'products' | 'newsletter' | 'notes' | 'site' | 'activity'>('orders')
  if (me === undefined) return <div className="wrap page muted">Loading…</div>
  if (!isStaff(me)) return <div className="wrap page"><h1>Kitchen</h1><p className="muted">This page is for the kitchen team. Sign in with a kitchen account on <a href="#account">the sign-in page</a>.</p></div>
  return <div className="wrap page">
    <h1>Kitchen</h1>
    <div className="tabs" role="tablist">
      {([['orders', 'Orders and prep'], ['money', 'Money'], ['release', 'Releases'], ['products', 'Products'], ['newsletter', 'Newsletter'], ['notes', 'Notes to members'], ['site', 'Site text'], ['activity', 'Jarvis activity']] as const).map(([k, l]) =>
        <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}
    </div>
    {tab === 'orders' && <Orders />}{tab === 'money' && <Money />}{tab === 'release' && <Releases />}{tab === 'products' && <Products />}{tab === 'newsletter' && <NewsletterTab />}{tab === 'notes' && <Notes />}{tab === 'site' && <SiteText />}{tab === 'activity' && <Activity />}
  </div>
}

function Orders() {
  const [d, err] = useLive(async () => { const r = await store.currentRelease(); return { r, os: r ? await store.allOrders(r.id) : [], ps: await store.products(), c: await store.content() } })
  const [msg, setMsg] = useState('')
  const [refunding, setRefunding] = useState<string | null>(null)
  if (!d) return <p className="muted">{err || 'Loading…'}</p>
  if (!d.r) return <p className="muted">No release yet. Make one on the Releases tab.</p>
  const r = d.r, live = d.os.filter(o => o.status !== 'cancelled' && o.status !== 'no_show')
  const booked = live.reduce((s, o) => s + o.totalCents, 0), taken = d.os.reduce((s, o) => s + paidOn(o), 0)
  const prep = r.items.map(i => ({ p: d.ps.find(p => p.id === i.productId), i,
    qty: live.filter(o => o.status !== 'picked_up').reduce((s, o) => s + o.lines.filter(l => l.releaseItemId === i.id).reduce((a, l) => a + l.qty, 0), 0) })).filter(x => x.p)
  const act = async (o: Order, f: () => Promise<void>, done: string) => { setMsg(''); try { await f(); setMsg(`${o.code}: ${done}.`) } catch (x: any) { setMsg(x.message) } }
  const to = (o: Order, s: OrderStatus) => act(o, () => store.setStatus(o.id, s), statusWords[s].toLowerCase())
  const csv = () => {
    const rows = [['code', 'name', 'email', 'pickup', 'items', 'total', 'payment', 'status', 'allergy note'], ...d.os.map(o => [o.code, o.customerName, o.customerEmail,
      r.slots.find(s => s.id === o.slotId) ? slotLabel(r.slots.find(s => s.id === o.slotId)!) : '', o.lines.map(l => `${l.qty}x ${l.name}`).join('; '), dollars(o.totalCents), payWords[o.paymentStatus], statusWords[o.status], o.allergyNote ?? ''])]
    navigator.clipboard?.writeText(rows.map(x => x.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')).then(() => setMsg('Orders copied as CSV.'), () => setMsg('The browser blocked copying.'))
  }
  return <>
    <div className="kpis">
      <div><b>{live.length}</b>orders</div><div><b>{money(booked)}</b>booked</div><div><b>{money(taken)}</b>taken so far</div>
      <div><b>{r.items.reduce((s, i) => s + Math.max(0, i.stock - i.sold), 0)}</b>items left</div>
    </div>
    <div className="cols">
      <div className="card"><h2>Orders for Release {r.number}</h2>
        {msg && <p className="small" role="status">{msg}</p>}
        {!d.os.length ? <p className="muted">No orders yet.</p> : <div style={{ overflowX: 'auto' }}><table className="k"><thead><tr><th>Order</th><th>Pickup</th><th>Items</th><th>Total</th><th>Status</th><th /></tr></thead>
          <tbody>{d.os.map(o => { const s = r.slots.find(x => x.id === o.slotId); return <tr key={o.id}>
            <td><a href={'#order-' + o.code}><b>{o.code}</b></a><div className="small muted">{o.customerName}</div>
              {o.allergyNote && <div className="small"><b>Allergy:</b> {o.allergyNote}</div>}{o.note && <div className="small">“{o.note}”</div>}</td>
            <td className="small">{s ? slotLabel(s) : '—'}</td>
            <td className="small">{o.lines.map(l => `${l.qty} × ${l.name}`).join(', ')}</td>
            <td>{money(o.totalCents)}<div className="small muted">{payWords[o.paymentStatus]}</div></td>
            <td><span className={'chip' + (o.status === 'ready' ? ' g' : '')}>{statusWords[o.status]}</span></td>
            <td style={{ display: 'grid', gap: 6 }}>
              {o.status === 'confirmed' && <button className="btn quiet" onClick={() => to(o, 'ready')}>Mark ready</button>}
              {(o.status === 'ready' || o.status === 'confirmed') && <button className="btn quiet" onClick={() => to(o, 'picked_up')}>Picked up</button>}
              {o.paymentStatus === 'pay_at_pickup' && o.status !== 'cancelled' && <>
                {d.c.pay?.reader && <ReaderButton o={o} say={setMsg} />}
                <button className="btn quiet" onClick={() => act(o, () => store.recordPayment(o.id, 'card', o.totalCents), `${money(o.totalCents)} card payment recorded`)}>Paid by card</button>
                <button className="btn quiet" onClick={() => act(o, () => store.recordPayment(o.id, 'transfer', o.totalCents, 'Zelle'), `${money(o.totalCents)} Zelle payment recorded`)}>Paid by Zelle</button>
                <button className="btn quiet" onClick={() => act(o, () => store.recordPayment(o.id, 'transfer', o.totalCents, 'Cash App'), `${money(o.totalCents)} Cash App payment recorded`)}>Paid by Cash App</button>
                <button className="btn quiet" onClick={() => act(o, () => store.recordPayment(o.id, 'transfer', o.totalCents, 'Venmo'), `${money(o.totalCents)} Venmo payment recorded`)}>Paid by Venmo</button>
                <button className="btn quiet" onClick={() => act(o, () => store.recordPayment(o.id, 'cash', o.totalCents), `${money(o.totalCents)} cash payment recorded`)}>Paid in cash</button></>}
              {paidOn(o) > 0 && (refunding === o.id ? <RefundForm o={o} say={setMsg} close={() => setRefunding(null)} />
                : <button className="btn quiet" onClick={() => setRefunding(o.id)}>Refund</button>)}
              {o.status === 'ready' && <button className="btn quiet" onClick={() => to(o, 'no_show')}>Not collected</button>}
              {o.status === 'confirmed' && <button className="btn quiet" onClick={() => to(o, 'cancelled')}>Cancel</button>}
            </td></tr> })}</tbody></table></div>}
        {d.os.length > 0 && <button className="btn ghost" style={{ marginTop: 14 }} onClick={csv}>Copy orders as CSV</button>}
      </div>
      <div className="card"><h2>Prep list</h2><p className="small muted">Still to hand over, from orders not yet picked up.</p>
        <table className="k"><tbody>{prep.map(x => <tr key={x.i.id}><td>{x.p!.name}</td><td style={{ textAlign: 'right' }}><b>{x.qty}</b></td><td className="small muted">of {x.i.stock}</td></tr>)}</tbody></table>
        <h2 style={{ marginTop: 22 }}>Pickup windows</h2>
        <table className="k"><tbody>{r.slots.map(s => <tr key={s.id}><td>{slotLabel(s)}</td><td style={{ textAlign: 'right' }}>{s.booked} of {s.capacity}</td></tr>)}</tbody></table>
      </div>
    </div>
  </>
}

/** What has been paid on an order, net of refunds (refunds are stored negative; read as -abs either way). */
const paidOn = (o: Order) => o.transactions.reduce((s, t) => s + (t.kind === 'payment' ? t.amountCents : t.kind === 'refund' ? -Math.abs(t.amountCents) : 0), 0)
const viaStripe = (o: Order) => o.transactions.some(t => t.kind === 'payment' && t.method === 'card' && t.ref?.startsWith('pi_'))

/** The card reader at pickup (Stripe Terminal): put what is owed on it, then ask every two seconds until it is paid. */
function ReaderButton({ o, say }: { o: Order; say: (m: string) => void }) {
  const [st, setSt] = useState<{ state: 'idle' | 'waiting' | 'failed'; message?: string; pi?: string; since?: number }>({ state: 'idle' })
  useEffect(() => {
    if (st.state !== 'waiting' || !st.pi) return
    const t = setTimeout(async () => {
      try {
        const r = await store.reader('status', o.id, st.pi)
        if (r.state === 'done') { say(`${o.code}: ${money(o.totalCents - paidOn(o))} paid on the card reader.`); setSt({ state: 'idle' }) }
        else if (r.state === 'failed') setSt({ ...st, state: 'failed', message: r.message })
        else if (r.state === 'idle' || Date.now() - (st.since ?? 0) > 180_000) setSt({ state: 'idle' })
        else setSt({ ...st })
      } catch (x: any) { setSt({ ...st, state: 'failed', message: x.message }) }
    }, 2000)
    return () => clearTimeout(t)
  }, [st])
  const charge = async () => {
    try { const r = await store.reader('charge', o.id); setSt({ state: 'waiting', pi: r.paymentIntent, message: r.message, since: Date.now() }) }
    catch (x: any) { setSt({ state: 'failed', message: x.message }) }
  }
  const clear = async () => { try { await store.reader('cancel') } catch (x: any) { say(x.message) } setSt({ state: 'idle' }) }
  if (st.state === 'waiting') return <div className="reader" role="status"><b>Waiting for the card…</b><span className="small muted">{money(o.totalCents - paidOn(o))} is on the reader.</span>
    <button className="btn quiet" onClick={clear}>Clear the reader</button></div>
  if (st.state === 'failed') return <div className="reader" role="alert"><span className="small">{st.message}</span>
    <button className="btn quiet" onClick={charge}>Try again</button><button className="btn quiet" onClick={() => setSt({ state: 'idle' })}>Close</button></div>
  return <button className="btn" onClick={charge}>Charge on card reader</button>
}

/** Give money back: to the card through Stripe when the order was paid that way, otherwise record a Zelle, Cash App,
 *  cash or other refund the kitchen has sent. Never more than was paid; the order's status follows. */
function RefundForm({ o, say, close }: { o: Order; say: (m: string) => void; close: () => void }) {
  const stripe = viaStripe(o)
  const [amt, setAmt] = useState(dollars(paidOn(o)))
  const [way, setWay] = useState(stripe ? 'stripe' : 'zelle')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const go = async () => {
    const c = cents(amt); if (!(c > 0)) { say('How much should go back?'); return }
    setBusy(true)
    try {
      const done = way === 'stripe' ? await store.cardRefund(o.id, c)
        : await store.refundOrder(o.id, c, way === 'cash' ? 'cash' : way === 'other' ? 'other' : 'transfer', way === 'zelle' ? ['Zelle', note].filter(Boolean).join(': ') : way === 'cashapp' ? ['Cash App', note].filter(Boolean).join(': ') : way === 'venmo' ? ['Venmo', note].filter(Boolean).join(': ') : note)
      say(`${o.code}: ${money(c)} refund recorded. ${done === 'refunded' ? 'Refunded in full.' : done === 'part_refunded' ? 'Partly refunded.' : done}`); close()
    } catch (x: any) { say(x.message) } finally { setBusy(false) }
  }
  return <div className="refund">
    <label>Amount <input inputMode="decimal" value={amt} onChange={e => setAmt(e.target.value)} /></label>
    <label>Back by <select value={way} onChange={e => setWay(e.target.value)}>
      {stripe && <option value="stripe">The card (Stripe sends it)</option>}
      <option value="zelle">Zelle (you send it)</option><option value="cashapp">Cash App (you send it)</option><option value="venmo">Venmo (you send it)</option>
      <option value="cash">Cash</option><option value="other">Other</option></select></label>
    {way !== 'stripe' && <label>Note <input value={note} maxLength={120} onChange={e => setNote(e.target.value)} placeholder="Optional" /></label>}
    <div style={{ display: 'flex', gap: 6 }}><button className="btn" disabled={busy} onClick={go}>{busy ? 'Refunding…' : way === 'stripe' ? 'Refund to the card' : 'Record refund'}</button>
      <button className="btn quiet" onClick={close}>Cancel</button></div>
  </div>
}

/** Dollars with cents, and a real zero (the shop's money() says Free for 0). */
const usd = (c: number) => (c < 0 ? '−' : '') + '$' + (Math.abs(c) / 100).toFixed(2)

/** How each money row came in or went out, in the kitchen's words. */
function wayOf(t: Order['transactions'][number]): string {
  if (t.method === 'card') return /reader/i.test(t.note ?? '') ? 'Card reader' : t.ref || /stripe/i.test(t.note ?? '') ? 'Card online (Stripe)' : 'Card'
  if (t.method === 'transfer') return /cash ?app/i.test(t.note ?? '') ? 'Cash App' : /zelle/i.test(t.note ?? '') ? 'Zelle' : /venmo/i.test(t.note ?? '') ? 'Venmo' : 'Transfer'
  return t.method === 'cash' ? 'Cash' : 'Other'
}
const FEES: Record<string, (c: number) => number> = { 'Card online (Stripe)': c => Math.round(c * 0.029) + 30, 'Card reader': c => Math.round(c * 0.027) + 5 }
const issueWords: Record<string, string> = { dispute: 'Card dispute opened. Answer it in the Stripe dashboard before its deadline.', dispute_won: 'Card dispute won. The money stays.',
  dispute_lost: 'Card dispute lost. The money went back to the cardholder and is counted as a refund.', refund_failed: 'A card refund failed. Send it another way and record it.', card_declined: 'A card was declined.' }

/** The week's money: what came in by each way, what went back, what is still owed, and anything to look at. */
function Money() {
  const [d, err] = useLive(async () => { const r = await store.currentRelease(); const os = r ? await store.allOrders(r.id) : []
    const ev = (await store.activity().catch(() => [])).filter(e => e.entity === 'payment'); return { r, os, ev } })
  const [msg, setMsg] = useState('')
  if (!d) return <p className="muted">{err || 'Loading…'}</p>
  if (!d.r) return <p className="muted">No release yet.</p>
  // a card refund counts against the way its order was paid by card (online or on the reader)
  const wayIn = (o: Order, t: Order['transactions'][number]) => t.kind === 'refund' && t.method === 'card'
    ? wayOf([...o.transactions].reverse().find(x => x.kind === 'payment' && x.method === 'card') ?? t) : wayOf(t)
  const rows = d.os.flatMap(o => o.transactions.map(t => ({ o, t, way: wayIn(o, t) }))).sort((a, b) => b.t.at.localeCompare(a.t.at))
  const ways = [...new Set(rows.map(x => x.way))]
  const sum = (w: string, k: string) => rows.filter(x => x.way === w && x.t.kind === k).reduce((s, x) => s + Math.abs(x.t.amountCents), 0)
  const fee = (w: string) => FEES[w] ? rows.filter(x => x.way === w && x.t.kind === 'payment').reduce((s, x) => s + FEES[w](x.t.amountCents), 0) : 0
  const tin = ways.reduce((s, w) => s + sum(w, 'payment'), 0), tout = ways.reduce((s, w) => s + sum(w, 'refund'), 0), tfee = ways.reduce((s, w) => s + fee(w), 0)
  const owed = d.os.filter(o => o.status !== 'cancelled' && o.status !== 'no_show' && o.paymentStatus === 'pay_at_pickup' && o.totalCents > paidOn(o))
  const stuck = d.os.filter(o => (o.status === 'cancelled' || o.status === 'no_show') && paidOn(o) > 0)
  const ids = new Set(d.os.map(o => o.id))
  const notes = d.ev.filter(e => { const x = e.data as any; return !x?.order_id || ids.has(x.order_id) })
  const csv = () => {
    const out = [['when', 'order', 'kind', 'way', 'amount', 'note'], ...rows.map(x => [x.t.at, x.o.code, x.t.kind, x.way, dollars(x.t.kind === 'refund' ? -Math.abs(x.t.amountCents) : x.t.amountCents), x.t.note ?? ''])]
    navigator.clipboard?.writeText(out.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')).then(() => setMsg('Money rows copied as CSV.'), () => setMsg('The browser blocked copying.'))
  }
  return <>
    <div className="kpis">
      <div><b>{usd(tin)}</b>taken</div><div><b>{usd(tout)}</b>given back</div><div><b>{usd(tin - tout)}</b>kept</div>
      <div><b>{usd(owed.reduce((s, o) => s + o.totalCents - paidOn(o), 0))}</b>still owed</div>
    </div>
    <div className="cols">
      <div className="card"><h2>By way of paying, Release {d.r.number}</h2>
        {!rows.length ? <p className="muted">Nothing paid yet this week.</p> : <table className="k"><thead><tr><th>Way</th><th>Taken</th><th>Given back</th><th>Kept</th><th>Card fees (est.)</th></tr></thead>
          <tbody>{ways.map(w => <tr key={w}><td>{w}</td><td>{usd(sum(w, 'payment'))}</td><td>{usd(sum(w, 'refund'))}</td><td><b>{usd(sum(w, 'payment') - sum(w, 'refund'))}</b></td><td className="muted">{FEES[w] ? usd(fee(w)) : ''}</td></tr>)}
            <tr><td><b>All</b></td><td><b>{usd(tin)}</b></td><td><b>{usd(tout)}</b></td><td><b>{usd(tin - tout)}</b></td><td className="muted">{tfee ? usd(tfee) : ''}</td></tr></tbody></table>}
        <p className="small muted">Card fees are Stripe's standard US rates (2.9% + 30¢ online, 2.7% + 5¢ on the reader); Stripe's own report is exact. Cash App and Venmo business accounts take a fee that isn't counted here; their own reports show it. Zelle is usually free (check with your bank), and cash costs nothing.</p>
        <h2 style={{ marginTop: 22 }}>Every payment and refund</h2>
        {msg && <p className="small" role="status">{msg}</p>}
        {!rows.length ? <p className="muted">None yet.</p> : <><table className="k"><tbody>{rows.slice(0, 60).map(x => <tr key={x.t.id}>
          <td className="small">{fmtTime(x.t.at)}</td><td><a href={'#order-' + x.o.code}>{x.o.code}</a></td><td className="small">{x.t.kind === 'refund' ? 'Refund' : x.t.kind === 'payment' ? 'Payment' : 'Adjustment'}, {x.way}</td>
          <td style={{ textAlign: 'right' }}>{x.t.kind === 'refund' ? '−' : ''}{usd(Math.abs(x.t.amountCents))}</td></tr>)}</tbody></table>
          <button className="btn ghost" style={{ marginTop: 14 }} onClick={csv}>Copy money rows as CSV</button></>}
      </div>
      <div className="card"><h2>To look at</h2>
        {!notes.length && !stuck.length ? <p className="muted">No disputes, failed refunds or paid cancelled orders.</p> : <ul className="hist">
          {stuck.map(o => <li key={o.id}><div><b>{o.code}</b> is {statusWords[o.status].toLowerCase()} but {usd(paidOn(o))} was paid. Refund it on the Orders tab.</div></li>)}
          {notes.map(e => { const x = e.data as any; return <li key={e.seq}><div><b>{x?.code ?? 'A card payment'}</b>: {issueWords[e.action] ?? e.action} {x?.amount_cents ? usd(x.amount_cents) + '.' : ''}{x?.reason ? <span className="muted"> Stripe says: {String(x.reason).replace(/_/g, ' ')}.</span> : null}
            <div className="small muted">{fmtTime(e.at)}</div></div></li> })}</ul>}
        <h2 style={{ marginTop: 22 }}>Still owed</h2>
        {!owed.length ? <p className="muted">Every order this week is paid.</p> : <table className="k"><tbody>{owed.map(o => <tr key={o.id}><td><a href={'#order-' + o.code}>{o.code}</a><div className="small muted">{o.customerName}</div></td>
          <td style={{ textAlign: 'right' }}>{usd(o.totalCents - paidOn(o))}</td></tr>)}</tbody></table>}
      </div>
    </div>
  </>
}

function nextWeekFrom(r: Release, ps: Product[]): Release {
  const wk = 7 * 864e5, add = (iso: string) => new Date(Date.parse(iso) + wk).toISOString()
  return { ...r, id: newId(), number: r.number + 1, title: 'Next bake', story: '', status: 'draft',
    weekOf: new Date(Date.parse(r.weekOf + 'T12:00:00Z') + wk).toISOString().slice(0, 10), opensAt: add(r.opensAt), closesAt: add(r.closesAt),
    items: r.items.filter(i => ps.find(p => p.id === i.productId)?.active).map(i => ({ ...i, id: newId(), sold: 0 })),
    slots: r.slots.map(s => ({ ...s, id: newId(), start: add(s.start), end: add(s.end), booked: 0 })) }
}

function Releases() {
  const [d, err] = useLive(async () => ({ rs: await store.releases(), ps: await store.products(), c: await store.content() }))
  const [pick, setPick] = useState<string | null>(null)
  const [r, setR] = useState<Release | null>(null)
  const [msg, setMsg] = useState('')
  useEffect(() => { if (d && !r) { const first = d.rs.find(x => x.id === pick) ?? d.rs[0]; if (first) setR(structuredCloneSafe(first)) } }, [d, pick])
  if (!d) return <p className="muted">{err || 'Loading…'}</p>
  const startNext = () => { const base = d.rs[0]; if (!base) return; const n = nextWeekFrom(base, d.ps); setR(n); setPick(n.id); setMsg('Draft made from the latest release. Check it, then save.') }
  // the days this release has pickup windows on, plus any day an item is still tied to (so it can be unticked)
  const windowDays = r ? [...new Set(r.slots.map(s => dayOf(s.start)))] : []
  const slotDays = r ? [...new Set([...windowDays, ...r.items.flatMap(i => i.pickupDays ?? [])])] : []
  const save = async () => {
    if (!r) return; setMsg('')
    const stuck = r.items.find(i => i.stock > 0 && i.pickupDays?.length && !i.pickupDays.some(x => windowDays.includes(x)))
    if (stuck) { setMsg(`${d.ps.find(p => p.id === stuck.productId)?.name ?? 'An item'} is set for ${dayWords(stuck.pickupDays!)} pickup, but this release has no window on that day. Add a window or untick the day.`); return }
    try { await store.saveRelease(r); setMsg(`Release ${r.number} saved.`) } catch (x: any) { setMsg(x.message) }
  }
  const allowed = d.ps.filter(p => p.active && (!p.needsLicensedKitchen || d.c.phase === 'shared'))
  return <div className="cols">
    <div className="card"><h2>Releases</h2>
      <ul className="hist">{d.rs.map(x => <li key={x.id}><div><button className="btn quiet" onClick={() => { setPick(x.id); setR(structuredCloneSafe(x)); setMsg('') }}>Release {x.number}: {x.title}</button>
        <div className="small muted">Week of {x.weekOf}. {x.status}.</div></div></li>)}</ul>
      <button className="btn" style={{ marginTop: 14 }} onClick={startNext}>Start next week’s release</button>
      {d.c.mode === 'waitlist' && <p className="small muted" style={{ marginTop: 12 }}>The site is in waitlist mode, so no release is shown to customers until you switch it to store on the Site text tab.</p>}
    </div>
    {r && <div className="card"><h2>Release {r.number}</h2>
      <label className="f">Title<input value={r.title} onChange={e => setR({ ...r, title: e.target.value })} /></label>
      <label className="f">A line about this week<textarea maxLength={600} value={r.story} onChange={e => setR({ ...r, story: e.target.value })} /></label>
      <label className="f">Status<select value={r.status} onChange={e => setR({ ...r, status: e.target.value as Release['status'] })}>
        {['draft', 'scheduled', 'open', 'closed'].map(s => <option key={s}>{s}</option>)}</select></label>
      <label className="f">Ordering opens (New York time)<input type="datetime-local" value={local(r.opensAt)} onChange={e => setR({ ...r, opensAt: fromLocal(e.target.value) })} /></label>
      <label className="f">Ordering closes<input type="datetime-local" value={local(r.closesAt)} onChange={e => setR({ ...r, closesAt: fromLocal(e.target.value) })} /></label>
      <h3>What’s in it</h3>
      <p className="small muted">Set Made to 0 to list an item before it is on sale. It shows as “Not on the rack yet” and cannot be ordered.</p>
      <table className="k"><thead><tr><th>Item</th><th>Made</th><th>Price $</th><th>Pickup days</th></tr></thead><tbody>{r.items.map((i, n) => { const p = d.ps.find(x => x.id === i.productId)
        const up = (c: Partial<typeof i>) => setR({ ...r, items: r.items.map((x, k) => k === n ? { ...x, ...c } : x) })
        return <tr key={i.id}><td>{p?.name}<div className="small muted">{i.sold} reserved</div></td>
          <td><input type="number" min={i.sold} aria-label={`How many ${p?.name} made`} value={i.stock} onChange={e => up({ stock: +e.target.value })} style={{ width: 70 }} /></td>
          <td><input inputMode="decimal" aria-label={`Price of ${p?.name}`} value={dollars(i.priceCents)} onChange={e => up({ priceCents: cents(e.target.value) })} style={{ width: 80 }} /></td>
          <td><div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, max-content)', gap: '2px 12px' }}>{slotDays.map(dn => <label key={dn} className="check" style={{ margin: 0 }}><input type="checkbox" aria-label={`${p?.name} on ${dayName(dn)}`}
            checked={!!i.pickupDays?.includes(dn)} onChange={e => { const next = e.target.checked ? [...(i.pickupDays ?? []), dn] : (i.pickupDays ?? []).filter(x => x !== dn); up({ pickupDays: next.length ? next : null }) }} />{dayName(dn).slice(0, 3)}</label>)}</div></td></tr> })}</tbody></table>
      <p className="small muted">Set Made to 0 to leave an item out this week. A product made for one day (the Sunday sauce, the Monday pizza) comes in with that day ticked; its day is set on the Products tab. Tick days here to make any other item a day special for this week; leave them all unticked and it follows the product, or goes in any window if the product has no day.</p>
      <label className="f">Add an item<select value="" onChange={e => { const p = d.ps.find(x => x.id === e.target.value); if (p) setR({ ...r, items: [...r.items, { id: newId(), productId: p.id, stock: 12, sold: 0, priceCents: p.priceCents, sort: r.items.length, pickupDays: p.pickupDays ?? null }] }) }}>
        <option value="">Choose a product</option>{allowed.filter(p => !r.items.some(i => i.productId === p.id)).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <h3>Pickup windows</h3>
      {r.slots.map((s, n) => { const up = (c: Partial<typeof s>) => setR({ ...r, slots: r.slots.map((x, k) => k === n ? { ...x, ...c } : x) })
        return <div key={s.id} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 80px', gap: 8, marginBottom: 8 }}>
          <input type="datetime-local" aria-label="Window starts" value={local(s.start)} onChange={e => up({ start: fromLocal(e.target.value) })} />
          <input type="datetime-local" aria-label="Window ends" value={local(s.end)} onChange={e => up({ end: fromLocal(e.target.value) })} />
          <input type="number" min={Math.max(1, s.booked)} aria-label="Orders in this window" value={s.capacity} onChange={e => up({ capacity: +e.target.value })} /></div> })}
      <button type="button" className="btn quiet" onClick={() => { const last = r.slots[r.slots.length - 1]; const st = last ? last.end : r.closesAt
        setR({ ...r, slots: [...r.slots, { id: newId(), start: st, end: new Date(Date.parse(st) + 90 * 6e4).toISOString(), capacity: 10, booked: 0 }] }) }}>Add a window</button>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 16, flexWrap: 'wrap' }}><button className="btn" onClick={save}>Save release</button>{msg && <span className="small" role="status">{msg}</span>}</div>
    </div>}
  </div>
}
const structuredCloneSafe = <T,>(x: T): T => JSON.parse(JSON.stringify(x))

const blank = (): Product => ({ id: newId(), slug: '', name: '', category: 'sourdough', description: '', ingredients: [], allergens: [], unit: 'loaf', priceCents: 1400, imagePath: null, needsLicensedKitchen: false, active: true, sort: 99 })
function Products() {
  const [ps, err] = useLive(() => store.products())
  const [p, setP] = useState<Product | null>(null)
  const [msg, setMsg] = useState('')
  if (!ps) return <p className="muted">{err || 'Loading…'}</p>
  const save = async (e: React.FormEvent) => { e.preventDefault(); if (!p) return; setMsg(''); try { await store.saveProduct(p); setMsg(`${p.name} saved.`) } catch (x: any) { setMsg(x.message) } }
  return <div className="cols">
    <div className="card"><h2>Products</h2>
      <ul className="hist">{ps.map(x => <li key={x.id}><div><button className="btn quiet" onClick={() => { setP(structuredCloneSafe(x)); setMsg('') }}>{x.name}</button>
        <div className="small muted">{x.ingredients.length} ingredients. {x.active ? 'In use' : 'Retired'}{x.needsLicensedKitchen ? '. Shared kitchen only' : ''}.</div></div><div>{money(x.priceCents)}</div></li>)}</ul>
      <button className="btn" style={{ marginTop: 14 }} onClick={() => { setP(blank()); setMsg('') }}>Add a product</button>
    </div>
    {p && <form className="card" onSubmit={save} noValidate><h2>{p.name || 'New product'}</h2>
      <label className="f">Name<input value={p.name} onChange={e => setP({ ...p, name: e.target.value })} /></label>
      <label className="f">Web name<span className="h">Lowercase letters and dashes, used in links.</span><input value={p.slug} onChange={e => setP({ ...p, slug: e.target.value })} /></label>
      <label className="f">Kind<select value={p.category} onChange={e => setP({ ...p, category: e.target.value as Category })}>{['sourdough', 'artisan', 'crackers', 'pasta', 'pickles', 'pantry'].map(c => <option key={c}>{c}</option>)}</select></label>
      <label className="f">Sold by<select value={p.unit} onChange={e => setP({ ...p, unit: e.target.value as Unit })}>{['loaf', 'bag', 'box', 'jar', 'lb', 'half_lb', 'each'].map(c => <option key={c}>{c}</option>)}</select></label>
      <label className="f">One sentence about it<textarea maxLength={300} value={p.description} onChange={e => setP({ ...p, description: e.target.value })} /></label>
      <label className="f">Ingredients<span className="h">One per line, heaviest first, exactly as on the label.</span>
        <textarea value={p.ingredients.join('\n')} onChange={e => setP({ ...p, ingredients: e.target.value.split('\n').map(s => s.trim()).filter(Boolean) })} /></label>
      <label className="f">Allergens<span className="h">Comma separated, for example wheat, sesame.</span><input value={p.allergens.join(', ')} onChange={e => setP({ ...p, allergens: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })} /></label>
      <label className="f">Usual price $<input inputMode="decimal" value={dollars(p.priceCents)} onChange={e => setP({ ...p, priceCents: cents(e.target.value) })} /></label>
      <label className="f">Photo path<span className="h">The file’s path in the site’s photo storage, for example breads/country.jpg.</span><input value={p.imagePath ?? ''} onChange={e => setP({ ...p, imagePath: e.target.value || null })} /></label>
      <fieldset style={{ border: 0, padding: 0, margin: '0 0 14px' }}><legend style={{ fontSize: 15, fontWeight: 600, padding: 0 }}>Made for<span className="h" style={{ display: 'block', fontWeight: 400, color: 'var(--ink2)', fontSize: 14 }}>Tick a day and it can only be picked up then, in every release. None ticked means any pickup day.</span></legend>
        <div style={{ display: 'flex', gap: '2px 16px', flexWrap: 'wrap' }}>{[5, 6, 0, 1].map(dn => <label key={dn} className="check"><input type="checkbox" aria-label={`Made for ${dayName(dn)}`} checked={!!p.pickupDays?.includes(dn)}
          onChange={e => { const next = e.target.checked ? [...(p.pickupDays ?? []), dn] : (p.pickupDays ?? []).filter(x => x !== dn); setP({ ...p, pickupDays: next.length ? next : null }) }} />{dayName(dn)}</label>)}</div></fieldset>
      <label className="check"><input type="checkbox" checked={p.needsLicensedKitchen} onChange={e => setP({ ...p, needsLicensedKitchen: e.target.checked })} />Needs the shared commercial kitchen</label>
      <label className="check"><input type="checkbox" checked={p.active} onChange={e => setP({ ...p, active: e.target.checked })} />In use</label>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 12, flexWrap: 'wrap' }}><button className="btn">Save product</button>{msg && <span className="small" role="status">{msg}</span>}</div>
    </form>}
  </div>
}

/** The newsletter: write or start an issue from this week's release, see it exactly as members will, send a test to
 *  yourself, then send it to every member who turned the newsletter on. A sent issue is kept and cannot change. */
function NewsletterTab() {
  const [d, err] = useLive(async () => ({ list: await store.newsletters(), cur: await store.currentRelease(), ps: await store.products(), n: await store.newsletterAudience() }))
  const [ed, setEd] = useState<Newsletter | null>(null); const [msg, setMsg] = useState(''); const [armed, setArmed] = useState(false); const [busy, setBusy] = useState(false)
  if (!d) return <p className="muted">{err || 'Loading…'}</p>
  const site = location.origin + location.pathname
  const blank = (): Newsletter => ({ id: newId(), subject: '', preheader: '', body: '', releaseId: d.cur?.id ?? null, campaign: d.cur ? campaignFor(d.cur) : 'oven-' + new Date().toISOString().slice(0, 7),
    status: 'draft', draftedBy: 'kitchen', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), sentAt: null, sentCount: 0 })
  const open = (n: Newsletter) => { setEd(n); setMsg(''); setArmed(false) }
  const fromRelease = () => d.cur && setEd({ ...(ed ?? blank()), ...draftFromRelease(d.cur, d.ps, site) })
  const run = async (f: () => Promise<string>) => { setBusy(true); setMsg(''); try { setMsg(await f()) } catch (x: any) { setMsg(x.message) } finally { setBusy(false); setArmed(false) } }
  const save = () => run(async () => { await store.saveNewsletter(ed!); return 'Draft saved.' })
  const test = () => run(async () => { await store.saveNewsletter(ed!); await store.sendNewsletter(ed!.id, true); return store.mode === 'demo' ? 'The preview sends no email; on the live site a test goes to your own address.' : 'Test sent to your own address.' })
  const send = () => armed ? run(async () => { await store.saveNewsletter(ed!); const r = await store.sendNewsletter(ed!.id, false); setEd(null)
    return `Sent to ${r.sent} member${r.sent === 1 ? '' : 's'}.${r.failed ? ` ${r.failed} could not be sent; the email service refused them.` : ''}${store.mode === 'demo' ? ' (The preview sends no email.)' : ''}` }) : setArmed(true)
  const mail = ed && renderNewsletter(ed, { siteUrl: site, unsubscribeUrl: site + '#unsubscribe-preview', canReply: true })
  const sent = ed?.status !== undefined && ed.status !== 'draft'
  return <div className="cols">
    <div className="card">
      {!ed ? <><h2>Issues</h2>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
          {d.cur && <button className="btn" onClick={() => { const n = blank(); setEd({ ...n, ...draftFromRelease(d.cur!, d.ps, site) }); setMsg('') }}>Start from {d.cur.title}</button>}
          <button className="btn ghost" onClick={() => open(blank())}>Blank issue</button></div>
        <p className="small muted">{d.n} member{d.n === 1 ? '' : 's'} have the newsletter on. Members turn it on and off on their profile, and every issue has a stop link.</p>
        {!d.list.length ? <p className="muted">No issues yet.</p> : <ul className="hist">{d.list.map(n => <li key={n.id}><div><b>{n.subject}</b>
          <div className="small muted">{n.status === 'sent' ? `Sent ${fmtTime(n.sentAt!)} to ${n.sentCount}` : n.status === 'sending' ? 'Sending…' : `Draft${n.draftedBy === 'duet' ? ' from Claude Duet' : ''}, saved ${fmtTime(n.updatedAt)}`} · {n.campaign}</div></div>
          <div style={{ display: 'flex', gap: 4 }}><button className="btn quiet" onClick={() => open(n)}>{n.status === 'draft' ? 'Open' : 'View'}</button>
            {n.status === 'draft' && <button className="btn quiet" onClick={() => store.deleteNewsletter(n.id).catch(e => setMsg(e.message))}>Delete</button>}</div></li>)}</ul>}
        {msg && <p className="small" role="status">{msg}</p>}</>
      : <><h2>{sent ? 'Sent issue' : 'Write the issue'}</h2>
        <fieldset disabled={sent || busy} style={{ border: 0, padding: 0, margin: 0 }}>
          <label className="f">Subject<input value={ed.subject} maxLength={120} onChange={e => setEd({ ...ed, subject: e.target.value })} /></label>
          <label className="f">Inbox line<span className="h">The grey line inboxes show after the subject.</span><input value={ed.preheader} maxLength={160} onChange={e => setEd({ ...ed, preheader: e.target.value })} /></label>
          <label className="f">Letter<span className="h">A blank line starts a paragraph. “## ” starts a heading, “- ” a list line, and a link on its own line becomes a button. Never the pickup street address.</span>
            <textarea rows={14} maxLength={8000} value={ed.body} onChange={e => setEd({ ...ed, body: e.target.value })} /></label>
          <label className="f">Campaign tag<span className="h">For the email numbers: justproofed-YYYY-wNN for a weekly issue, oven-YYYY-MM for the monthly one.</span>
            <input value={ed.campaign} onChange={e => setEd({ ...ed, campaign: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} /></label>
        </fieldset>
        {!sent && <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <button className="btn" disabled={busy || ed.subject.trim().length < 2} onClick={send}>{armed ? `Press again to send to ${d.n}` : `Send to ${d.n} member${d.n === 1 ? '' : 's'}`}</button>
          <button className="btn ghost" disabled={busy || ed.subject.trim().length < 2} onClick={test}>Send a test to me</button>
          <button className="btn quiet" disabled={busy || ed.subject.trim().length < 2} onClick={save}>Save draft</button>
          {d.cur && <button className="btn quiet" disabled={busy} onClick={fromRelease}>Refill from {d.cur.title}</button>}</div>}
        <button className="btn quiet" onClick={() => { setEd(null); setArmed(false) }}>Back to issues</button>
        {msg && <p className="small" role="status">{msg}</p>}</>}
    </div>
    <div className="card"><h2>As members see it</h2>
      {mail ? <><p className="small muted" style={{ margin: '0 0 8px' }}><b>{mail.subject || 'No subject yet'}</b> · {ed!.preheader}</p>
        <iframe title="Newsletter preview" srcDoc={mail.html} sandbox="" style={{ width: '100%', height: 640, border: '1px solid var(--line)', borderRadius: 6, background: '#e3e4e0' }} /></>
        : <p className="muted small">Open or start an issue to see it here, exactly as it will arrive.</p>}
    </div>
  </div>
}

/** Notes from the baker: they show on each member's profile page under "From the kitchen". Nothing is emailed. */
function Notes() {
  const [d, err] = useLive(async () => { const r = await store.currentRelease(); return { notes: await store.notices(), os: r ? await store.allOrders(r.id) : [] } })
  const blank = { kind: 'note' as NoticeKind, title: '', body: '', profileId: null as string | null }
  const [n, setN] = useState(blank); const [msg, setMsg] = useState('')
  if (!d) return <p className="muted">{err || 'Loading…'}</p>
  const people = [...new Map(d.os.filter(o => o.profileId).map(o => [o.profileId!, o.customerName || o.customerEmail || o.code])).entries()]
  const who = (id: string | null) => !id ? 'Every member' : people.find(([k]) => k === id)?.[1] ?? 'One member'
  const send = async (e: React.FormEvent) => { e.preventDefault(); setMsg(''); try { await store.sendNotice(n); setN(blank); setMsg('Sent. It shows on their profile now.') } catch (x: any) { setMsg(x.message) } }
  return <div className="cols">
    <form className="card" onSubmit={send} noValidate><h2>Write a note</h2>
      <p className="small muted">It shows on the member's profile under “From the kitchen”, marked new until they open it. No email or text is sent.</p>
      <label className="f">Kind<select value={n.kind} onChange={e => setN({ ...n, kind: e.target.value as NoticeKind })}>
        <option value="note">From the baker</option><option value="release">New release</option><option value="pickup">Pickup</option></select></label>
      <label className="f">To<select value={n.profileId ?? ''} onChange={e => setN({ ...n, profileId: e.target.value || null })}>
        <option value="">Every member</option>{people.map(([id, name]) => <option key={id} value={id}>{name} (ordered this week)</option>)}</select></label>
      <label className="f">Title<input value={n.title} maxLength={90} onChange={e => setN({ ...n, title: e.target.value })} /></label>
      <label className="f">Note<span className="h">A sentence or two. Never the pickup street address.</span><textarea maxLength={600} value={n.body} onChange={e => setN({ ...n, body: e.target.value })} /></label>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><button className="btn" disabled={n.title.trim().length < 2}>Send note</button>{msg && <span className="small" role="status">{msg}</span>}</div>
    </form>
    <div className="card"><h2>Sent notes</h2>
      {!d.notes.length ? <p className="muted">None yet.</p> : <ul className="hist">{d.notes.map(x => <li key={x.id}><div><b>{x.title}</b>
        <div className="small muted">{fmtTime(x.at)} · {who(x.profileId)}</div>{x.body && <div className="small">{x.body}</div>}</div>
        <button type="button" className="btn quiet" onClick={() => store.deleteNotice(x.id).catch(e => setMsg(e.message))}>Remove</button></li>)}</ul>}
    </div>
  </div>
}

/** Who is on the waitlist: the members who asked for the email when a bake opens. Staff only; names and emails stay on
 *  this page (they are never logged or filed). The Newsletter tab writes to the same people. */
function WaitlistCard() {
  const [list, err] = useLive(() => store.waitlist())
  const [copied, setCopied] = useState(false)
  if (!list) return <div className="card"><h2>Waitlist</h2><p className="muted">{err || 'Loading…'}</p></div>
  const copy = async () => { try { await navigator.clipboard.writeText(list.map(m => m.email).join(', ')); setCopied(true); setTimeout(() => setCopied(false), 2500) } catch { /* no clipboard here */ } }
  return <div className="card"><h2>Waitlist</h2>
    <p><b style={{ fontSize: 28, fontFamily: 'var(--display)' }}>{list.length}</b> {list.length === 1 ? 'person is' : 'people are'} waiting to hear when a bake opens.</p>
    {list.length > 0 && <>
      <ul className="hist">{list.slice(0, 12).map(m => <li key={m.email}><div><b>{m.name || 'No name given'}</b><div className="small muted">{m.email}{m.at && `, joined ${new Date(m.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' })}`}</div></div></li>)}</ul>
      {list.length > 12 && <p className="small muted">Newest 12 shown.</p>}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><button className="btn ghost" onClick={copy}>Copy all emails</button>{copied && <span className="small" role="status">Copied.</span>}</div>
    </>}
    <p className="small muted" style={{ marginTop: 12 }}>Write to them from the Newsletter tab the day the first bake opens.</p>
  </div>
}

function SiteText() {
  const [c0, err] = useLive(() => store.content())
  const [c, setC] = useState<SiteContent | null>(null)
  const [h, setH] = useState<HistoryEntry>({ date: new Date().toISOString().slice(0, 10), title: '', text: '' })
  const [msg, setMsg] = useState('')
  useEffect(() => { if (c0 && !c) setC(structuredCloneSafe(c0)) }, [c0])
  if (!c) return <p className="muted">{err || 'Loading…'}</p>
  const save = async () => { setMsg(''); try { await store.saveContent(c); setMsg('Site text saved. It shows on the site right away.') } catch (x: any) { setMsg(x.message) } }
  return <div className="cols">
    <div className="card"><h2>What the site shows</h2>
      <fieldset className="slots"><legend>Front page</legend>
        <label className="check"><input type="radio" name="mode" checked={c.mode === 'waitlist'} onChange={() => setC({ ...c, mode: 'waitlist' })} />Waitlist: people sign up and join the waitlist, Add to bag is switched off</label>
        <label className="check"><input type="radio" name="mode" checked={c.mode === 'store'} onChange={() => setC({ ...c, mode: 'store' })} />Store: the open release can be ordered</label></fieldset>
      <fieldset className="slots"><legend>Kitchen</legend>
        <label className="check"><input type="radio" name="phase" checked={c.phase === 'apartment'} onChange={() => setC({ ...c, phase: 'apartment' })} />Phase 1: home line only</label>
        <label className="check"><input type="radio" name="phase" checked={c.phase === 'shared'} onChange={() => setC({ ...c, phase: 'shared' })} />Phase 2 on: home line and commercial kitchen line</label></fieldset>
      <fieldset className="slots dividers"><legend>Divider between items</legend>
        {Object.entries(dividerThemes).map(([k, t]) => <label key={k} className="check"><input type="radio" name="divider" checked={(dividerRenamed[c.divider ?? ''] ?? c.divider ?? defaultDivider) === k} onChange={() => setC({ ...c, divider: k })} />
          <span><b>{t.name}</b> <span className="small muted">{t.about}</span><Garland theme={k} /></span></label>)}</fieldset>
      <fieldset className="slots"><legend>Paying ahead</legend>
        <p className="small muted" style={{ margin: 0 }}>Shown to customers on their order page. Leave one empty to hide it.</p>
        <label className="f">Zelle email or phone<input value={c.pay?.zelle ?? ''} onChange={e => setC({ ...c, pay: { zelleName: 'Brownstone Kitchen', cashapp: '', ...c.pay, zelle: e.target.value } })} /></label>
        <label className="f">Name Zelle shows<input value={c.pay?.zelleName ?? ''} onChange={e => setC({ ...c, pay: { zelle: '', cashapp: '', ...c.pay, zelleName: e.target.value } })} /></label>
        <label className="f">Venmo business username<input value={c.pay?.venmo ?? ''} onChange={e => setC({ ...c, pay: { zelle: '', zelleName: 'Brownstone Kitchen', cashapp: '', ...c.pay, venmo: e.target.value } })} /></label>
        <label className="f">Cash App $cashtag<input value={c.pay?.cashapp ?? ''} onChange={e => setC({ ...c, pay: { zelle: '', zelleName: 'Brownstone Kitchen', ...c.pay, cashapp: e.target.value } })} /></label>
        <label className="check"><input type="checkbox" checked={!!c.pay?.cards} onChange={e => setC({ ...c, pay: { zelle: '', zelleName: 'Brownstone Kitchen', cashapp: '', ...c.pay, cards: e.target.checked } })} />Take cards with Stripe</label>
        <label className="check"><input type="checkbox" checked={!!c.pay?.reader} onChange={e => setC({ ...c, pay: { zelle: '', zelleName: 'Brownstone Kitchen', cashapp: '', ...c.pay, reader: e.target.checked } })} />Card reader at pickup</label>
        <p className="small muted" style={{ margin: 0 }}>Turn these on only after the Stripe steps in docs/STRIPE.md are done (the card reader also needs a reader bought and registered). Card payments and card refunds are written down by themselves.</p></fieldset>
      <label className="f">Pickup note<span className="h">Public. Never the street address; that goes in the confirmation.</span><textarea value={c.pickup} onChange={e => setC({ ...c, pickup: e.target.value })} /></label>
      <label className="f">Our kitchen page<span className="h">One paragraph per blank line.</span><textarea rows={10} value={c.story.join('\n\n')} onChange={e => setC({ ...c, story: e.target.value.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean) })} /></label>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><button className="btn" onClick={save}>Save site text</button>{msg && <span className="small" role="status">{msg}</span>}</div>
    </div>
    <div><WaitlistCard />
    <div className="card"><h2>History</h2><p className="small muted">Shown under Past releases.</p>
      <ul className="hist">{c.history.map((x, i) => <li key={i}><div><b>{x.date}</b> {x.title}<div className="small muted">{x.text}</div></div>
        <button className="btn quiet" onClick={() => setC({ ...c, history: c.history.filter((_, k) => k !== i) })}>Remove</button></li>)}</ul>
      <label className="f">Date<input type="date" value={h.date} onChange={e => setH({ ...h, date: e.target.value })} /></label>
      <label className="f">What happened<input value={h.title} onChange={e => setH({ ...h, title: e.target.value })} /></label>
      <label className="f">A sentence or two<textarea value={h.text} onChange={e => setH({ ...h, text: e.target.value })} /></label>
      <button className="btn quiet" disabled={!h.title} onClick={() => { setC({ ...c, history: [...c.history, h] }); setH({ ...h, title: '', text: '' }) }}>Add to history</button>
      <p className="small muted">Save site text to publish history changes.</p>
    </div>
  </div></div>
}

function Activity() {
  const [ev, err] = useLive(() => store.activity())
  const [armed, setArmed] = useState(false)
  if (!ev) return <p className="muted">{err || 'Loading…'}</p>
  return <div className="card"><h2>Activity sent to Jarvis</h2>
    <p className="small muted">Every order, payment, release and product change is written to this log. The Jarvis Windows app reads it and syncs it into Jarvis CRM and Document Control.</p>
    {!ev.length ? <p className="muted">Nothing yet.</p> : <div className="log" style={{ overflowX: 'auto' }}><table className="k"><thead><tr><th>#</th><th>When</th><th>What</th><th>Change</th></tr></thead>
      <tbody>{[...ev].reverse().slice(0, 200).map(e => <tr key={e.seq}><td>{e.seq}</td><td className="small">{fmtTime(e.at)}</td><td>{e.entity}</td><td className="small">{e.action}</td></tr>)}</tbody></table></div>}
    {store.mode === 'demo' && <button className="btn ghost" style={{ marginTop: 14 }} onClick={() => armed ? (resetDemo(), setArmed(false)) : setArmed(true)}>{armed ? 'Press again to reset the preview' : 'Reset the preview data'}</button>}
  </div>
}
