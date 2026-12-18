import { useState } from 'react'
import { useApp } from '../App'
import { showcase, SHOWCASE_CLOSED } from '../lib/showcase'
import { money, slotLabel, store } from '../lib/store'
import type { Product, ReleaseItem } from '../lib/types'
import { AuthForm } from './Account'
import { Qty, useLive } from './ui'
import { allowsDay, dayOf, dayWords } from '../lib/days'

function useBagData() {
  const { bag } = useApp()
  const [d] = useLive(async () => ({ r: await store.currentRelease(), ps: await store.products() }))
  const lines = Object.entries(bag).map(([id, qty]) => {
    const it = d?.r?.items.find(i => i.id === id); const p = it && d?.ps.find(x => x.id === it.productId)
    return p && it ? { p, it, qty } : null
  }).filter(Boolean) as { p: Product; it: ReleaseItem; qty: number }[]
  const total = lines.reduce((s, l) => s + l.qty * l.it.priceCents, 0)
  return { r: d?.r, lines, total, loaded: !!d }
}
const maxFor = (it: ReleaseItem) => Math.min(it.priceCents === 0 ? 1 : Infinity, it.stock - it.sold)   // free items: one per order
const DayNote = ({ it }: { it: ReleaseItem }) => it.pickupDays?.length ? <div className="small muted">{dayWords(it.pickupDays)} pickup only</div> : null

export function BagDrawer({ onClose }: { onClose: () => void }) {
  const { setQty, go } = useApp(); const { lines, total } = useBagData()
  return <>
    <div className="scrim" onClick={onClose} />
    <aside className="drawer" role="dialog" aria-modal="true" aria-label="Your bag" onKeyDown={e => e.key === 'Escape' && onClose()}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <h2 style={{ fontStretch: '118%', fontSize: 28 }}>Your bag</h2>
        <button className="btn quiet" onClick={onClose} autoFocus>Close</button>
      </div>
      {!lines.length ? <p className="muted">Nothing in here yet. Have a look at <a href="#week" onClick={onClose}>this week’s bake</a>.</p> : <>
        <table className="lines"><tbody>{lines.map(({ p, it, qty }) => <tr key={it.id}>
          <td><b>{p.name}</b><div className="small muted">{money(it.priceCents)} each</div><DayNote it={it} /></td>
          <td className="r"><Qty value={qty} max={maxFor(it)} label={p.name} onChange={n => setQty(it.id, n)} /></td>
        </tr>)}</tbody></table>
        <div className="total"><span>Total</span><span>{money(total)}</span></div>
        <button className="btn" style={{ width: '100%', marginTop: 18 }} onClick={() => go('bag')}>Choose a pickup time</button>
      </>}
    </aside>
  </>
}

export function Bag() {
  const { setQty, clear, go, me } = useApp(); const { r, lines, total, loaded } = useBagData()
  const [slot, setSlot] = useState(''); const [note, setNote] = useState('')
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  if (!loaded) return <div className="wrap page muted">Loading…</div>
  if (!r || !lines.length) return <div className="wrap page"><h1>Your bag is waiting</h1><p className="prose muted">Nothing in it yet. The rack is just through here.</p><a className="btn" href="#week">See this week’s bake</a></div>
  const units = lines.reduce((s, l) => s + l.qty, 0)
  // a window is offered only if every item in the bag is made for its day
  const blockers = (start: string) => lines.filter(l => !allowsDay(l.it, dayOf(start))).map(l => l.p.name)
  const fits = r.slots.some(s => !blockers(s.start).length)
  const picked = r.slots.find(s => s.id === slot && !blockers(s.start).length)
  const reserve = async () => {
    setErr(''); setBusy(true)
    try { const o = await store.placeOrder({ releaseId: r.id, slotId: picked?.id ?? '', lines: lines.map(l => ({ releaseItemId: l.it.id, qty: l.qty })), note }); clear(); go('order-' + o.code) }
    catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  return <div className="wrap page">
    <h1>Reserve for pickup</h1>
    <ol className="crumbsteps" aria-label="Steps"><li className="done">Your bag</li><li aria-current="step">Pickup time</li><li>Reserved</li></ol>
    <div className="cols">
      <div>
        <div className="card"><h2>Pickup time</h2>
          <div className="slots" role="radiogroup" aria-label="Pickup time">{r.slots.map(s => { const full = s.booked >= s.capacity, not = blockers(s.start)
            return <label className="slot" key={s.id}><input type="radio" name="slot" value={s.id} checked={picked?.id === s.id} disabled={full || not.length > 0} onChange={() => setSlot(s.id)} />
              <b>{slotLabel(s)}</b><small>{not.length ? `Not for ${not.join(', ')}` : full ? 'Full' : `${s.capacity - s.booked} of ${s.capacity} open`}</small></label> })}</div>
          {!fits && <div className="err" role="alert" style={{ marginTop: 12 }}>These items are baked for different days, so they go in separate orders. Take one out, reserve the rest, then come back for it.</div>}
        </div>
        <div className="card"><h2>Note for the kitchen</h2>
          <label className="f">Optional<span className="h">Sliced or whole, running late, a birthday: tell us anything that helps.</span>
            <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={300} /></label>
          <p className="small muted" style={{ margin: 0 }}>You pay when you pick up, by card or cash.</p>
        </div>
        {!me && <div className="card"><h2>Sign in to reserve</h2><p className="small muted">Your account keeps your orders in one place and shows you when they’re ready on pickup day.</p><AuthForm /></div>}
      </div>
      <div className="card" style={{ position: 'sticky', top: 90 }}>
        <h2>Release {r.number}: {r.title}</h2>
        <table className="lines"><tbody>{lines.map(({ p, it, qty }) => <tr key={it.id}>
          <td>{p.name}<div className="small muted">{money(it.priceCents)} each</div><DayNote it={it} /></td>
          <td className="r"><Qty value={qty} max={maxFor(it)} label={p.name} onChange={n => setQty(it.id, n)} /></td>
          <td className="r">{money(qty * it.priceCents)}</td></tr>)}</tbody></table>
        <div className="total"><span>Total</span><span>{money(total)}</span></div>
        {units > r.perOrderLimit && <div className="err" role="alert">One order holds up to {r.perOrderLimit} items this week. Take {units - r.perOrderLimit} out to continue.</div>}
        {err && <div className="err" role="alert">{err}</div>}
        <button className="btn" style={{ width: '100%' }} disabled={showcase || !me || !picked || busy || units > r.perOrderLimit} onClick={reserve}>{showcase ? 'Ordering opens soon' : busy ? 'Reserving…' : `Reserve for ${money(total)}`}</button>
        <p className="small muted" style={{ marginTop: 8 }}>{showcase ? SHOWCASE_CLOSED : !picked ? 'Choose a pickup time to continue.' : !me ? 'Sign in to continue.' : 'Nothing is charged now. You pay at pickup.'}</p>
      </div>
    </div>
  </div>
}
