import { useState } from 'react'
import { useApp } from '../App'
import { money, slotLabel, store } from '../lib/store'
import type { Product, ReleaseItem } from '../lib/types'
import { AuthForm } from './Account'
import { Qty, useLive } from './ui'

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
const maxFor = (it: ReleaseItem) => Math.min(it.limitPerCustomer, it.stock - it.sold)

export function BagDrawer({ onClose }: { onClose: () => void }) {
  const { setQty, go } = useApp(); const { lines, total } = useBagData()
  return <>
    <div className="scrim" onClick={onClose} />
    <aside className="drawer" role="dialog" aria-modal="true" aria-label="Your bag" onKeyDown={e => e.key === 'Escape' && onClose()}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <h2 style={{ fontStretch: '118%', fontSize: 28 }}>Your bag</h2>
        <button className="btn quiet" onClick={onClose} autoFocus>Close</button>
      </div>
      {!lines.length ? <p className="muted">Your bag is empty. Add something from this week’s release.</p> : <>
        <table className="lines"><tbody>{lines.map(({ p, it, qty }) => <tr key={it.id}>
          <td><b>{p.name}</b><div className="small muted">{money(it.priceCents)} each</div></td>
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
  if (!r || !lines.length) return <div className="wrap page"><h1>Your bag is empty</h1><a className="btn" href="#week">See this week’s release</a></div>
  const units = lines.reduce((s, l) => s + l.qty, 0)
  const reserve = async () => {
    setErr(''); setBusy(true)
    try { const o = await store.placeOrder({ releaseId: r.id, slotId: slot, lines: lines.map(l => ({ releaseItemId: l.it.id, qty: l.qty })), note }); clear(); go('order-' + o.code) }
    catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  return <div className="wrap page">
    <h1>Reserve for pickup</h1>
    <div className="cols">
      <div>
        <div className="card"><h2>Pickup time</h2>
          <div className="slots" role="radiogroup" aria-label="Pickup time">{r.slots.map(s => { const full = s.booked >= s.capacity
            return <label className="slot" key={s.id}><input type="radio" name="slot" value={s.id} checked={slot === s.id} disabled={full} onChange={() => setSlot(s.id)} />
              <b>{slotLabel(s)}</b><small>{full ? 'Full' : `${s.capacity - s.booked} of ${s.capacity} open`}</small></label> })}</div>
        </div>
        <div className="card"><h2>Note for the kitchen</h2>
          <label className="f">Optional<span className="h">Slicing, a late arrival, anything we should know.</span>
            <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={300} /></label>
          <p className="small muted" style={{ margin: 0 }}>You pay when you pick up, by card or cash.</p>
        </div>
        {!me && <div className="card"><h2>Sign in to reserve</h2><p className="small muted">Your account keeps your orders and lets you follow them on pickup day.</p><AuthForm /></div>}
      </div>
      <div className="card" style={{ position: 'sticky', top: 90 }}>
        <h2>Release {r.number}: {r.title}</h2>
        <table className="lines"><tbody>{lines.map(({ p, it, qty }) => <tr key={it.id}>
          <td>{p.name}<div className="small muted">{money(it.priceCents)} each</div></td>
          <td className="r"><Qty value={qty} max={maxFor(it)} label={p.name} onChange={n => setQty(it.id, n)} /></td>
          <td className="r">{money(qty * it.priceCents)}</td></tr>)}</tbody></table>
        <div className="total"><span>Total</span><span>{money(total)}</span></div>
        {units > r.perOrderLimit && <div className="err" role="alert">One order holds up to {r.perOrderLimit} items this week. Take {units - r.perOrderLimit} out to continue.</div>}
        {err && <div className="err" role="alert">{err}</div>}
        <button className="btn" style={{ width: '100%' }} disabled={!me || !slot || busy || units > r.perOrderLimit} onClick={reserve}>{busy ? 'Reserving…' : `Reserve for ${money(total)}`}</button>
        {(!me || !slot) && <p className="small muted" style={{ marginTop: 8 }}>{!slot ? 'Pick a pickup time to continue.' : 'Sign in to continue.'}</p>}
      </div>
    </div>
  </div>
}
