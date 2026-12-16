import { useState } from 'react'
import { useApp } from '../App'
import { fmtTime, money, payWords, slotLabel, statusWords, store } from '../lib/store'
import type { OrderStatus } from '../lib/types'
import { useLive } from './ui'

const path: OrderStatus[] = ['confirmed', 'ready', 'picked_up']

export function OrderView({ code }: { code: string }) {
  const { me } = useApp()
  const [d, err] = useLive(async () => { const o = await store.order(code); const r = o ? (await store.releases()).find(x => x.id === o.releaseId) : undefined; return { o, r, c: await store.content() } }, [code, me?.id])
  const [msg, setMsg] = useState('')
  if (err) return <div className="wrap page"><div className="err">{err}</div></div>
  if (!d) return <div className="wrap page muted">Loading your order…</div>
  const { o, r, c } = d
  if (!o) return <div className="wrap page"><h1>Order not found</h1><p className="muted">We couldn’t find {code} on this account. Sign in with the account that placed it and it will be waiting on your account page.</p><a className="btn" href="#account">Sign in</a></div>
  const slot = r?.slots.find(s => s.id === o.slotId)
  const at = path.indexOf(o.status)
  const stamp: Partial<Record<OrderStatus, string | null>> = { confirmed: o.createdAt, picked_up: o.pickedUpAt }
  const canCancel = o.status === 'confirmed' && r && Date.now() < Date.parse(r.closesAt)
  return <div className="wrap page">
    <p className="muted" style={{ margin: 0 }}>Order</p>
    <div className="code">{o.code}</div>
    <h1 style={{ marginTop: 10 }}>{statusWords[o.status]}</h1>
    {at >= 0 && <ol className="track" aria-label="Order progress">{path.map((s, i) =>
      <li key={s} className={i < at ? 'done' : i === at ? 'now' : ''} aria-current={i === at ? 'step' : undefined}>{statusWords[s]}{stamp[s] && <small>{fmtTime(stamp[s]!)}</small>}</li>)}</ol>}
    <div className="cols">
      <div className="card">
        <h2>{r ? `Release ${r.number}: ${r.title}` : 'Your order'}</h2>
        <table className="lines"><tbody>{o.lines.map(l => <tr key={l.releaseItemId}><td>{l.qty} × {l.name}</td><td className="r">{money(l.qty * l.unitCents)}</td></tr>)}</tbody></table>
        <div className="total"><span>Total</span><span>{money(o.totalCents)}</span></div>
        <p className="small muted" style={{ marginTop: 8 }}>{payWords[o.paymentStatus]}.{o.note && <> Your note: “{o.note}”</>}</p>
        {canCancel && <button className="btn ghost" onClick={async () => {
          try { await store.cancelOrder(o.id); setMsg('Cancelled. Your items are back on the rack for someone else.') } catch (e: any) { setMsg(e.message) } }}>Cancel order</button>}
        {msg && <div className="ok" style={{ marginTop: 12 }} role="status">{msg}</div>}
      </div>
      <div className="card"><h2>Pickup</h2>
        <p style={{ fontSize: 20, fontWeight: 700, margin: '0 0 6px' }}>{slot ? slotLabel(slot) : 'Pickup time to be set'}</p>
        <p className="small muted">{c.pickup}</p>
        {o.transactions.length > 0 && <><h2 style={{ marginTop: 20 }}>Payments</h2>
          <ul className="log">{o.transactions.map(t => <li key={t.id}><b>{money(t.amountCents)}</b> {t.kind} by {t.method} <span className="muted">{fmtTime(t.at)}</span></li>)}</ul></>}
        <p className="small muted" style={{ marginTop: 12 }}>Keep this page open on pickup day: it changes the moment your order is ready.</p>
      </div>
    </div>
  </div>
}
