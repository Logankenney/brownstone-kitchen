import { useEffect, useState } from 'react'
import { useApp } from '../App'
import { fmtTime, money, payWords, slotLabel, statusWords, store } from '../lib/store'
import type { OrderStatus } from '../lib/types'
import { useLive } from './ui'
import { CalendarButton, ChangePickup, canChange } from './Pickup'
import type { Order, PayLinks } from '../lib/types'

const path: OrderStatus[] = ['confirmed', 'ready', 'picked_up']

/** Every order is paid ahead (Logan 2026-12-17). A card goes through Stripe's own page (when "Take cards" is on; the order
 *  turns paid by itself when Stripe confirms). Zelle has no payment link, so it shows who to send to and a copy button;
 *  Cash App opens with the amount filled in; Venmo opens the business profile. The kitchen marks Zelle, Cash App and Venmo
 *  payments paid when the money arrives. Apple Pay and Google Pay show on Stripe's page by themselves. */
export function PayAhead({ o, pay }: { o: Order; pay: PayLinks }) {
  const [copied, setCopied] = useState('')
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const copy = (k: string, v: string) => navigator.clipboard?.writeText(v).then(() => setCopied(k), () => {})
  const dollars = (o.totalCents / 100).toFixed(2), tag = pay.cashapp.trim().replace(/^\$?/, '$'), venmo = (pay.venmo ?? '').trim().replace(/^@/, '')
  // back from Stripe's page: the payment is confirmed by Stripe a moment later, and this page turns Paid by itself
  const back = typeof sessionStorage !== 'undefined' && sessionStorage.getItem(CARD_KEY) === o.code
  useEffect(() => { if (!back) return; const t = setInterval(() => store.order(o.code).then(x => { if (x && x.paymentStatus !== 'pay_at_pickup') { sessionStorage.removeItem(CARD_KEY); location.reload() } }), 4000)
    const stop = setTimeout(() => clearInterval(t), 90_000); return () => { clearInterval(t); clearTimeout(stop) } }, [back, o.code])
  const card = async () => {
    setBusy(true); setErr('')
    try { const url = await store.startCardPayment(o.id); if (url) { sessionStorage.setItem(CARD_KEY, o.code); location.assign(url) } else setBusy(false) }
    catch (e: any) { setErr(e.message); setBusy(false) }
  }
  if (!pay.cards && !pay.zelle.trim() && !pay.cashapp.trim() && !venmo) return <p className="small muted">Payment details are on their way by email.</p>
  return <div className="payahead">
    <h3>Pay ahead: {money(o.totalCents)}</h3>
    {back ? <p className="ok" role="status">Thanks. Your card payment is being confirmed, and this page will say Paid in a moment.</p>
      : <p className="small muted">{payHow(pay)}{(pay.zelle.trim() || pay.cashapp.trim() || venmo) && <> Put <b>{o.code}</b> in the note so we can match it.</>}</p>}
    <div className="payways">
      {pay.cards && !back && <button className="btn" onClick={card} disabled={busy}>{busy ? 'Opening the card page…' : `Pay ${money(o.totalCents)} by card`}</button>}
      {pay.cashapp.trim() && <a className={'btn' + (pay.cards ? ' quiet' : '')} href={`https://cash.app/${encodeURIComponent(tag)}/${dollars}`} target="_blank" rel="noopener noreferrer">Pay {money(o.totalCents)} with Cash App</a>}
      {venmo && <a className={'btn' + (pay.cards || pay.cashapp.trim() ? ' quiet' : '')} href={`https://account.venmo.com/u/${encodeURIComponent(venmo)}`} target="_blank" rel="noopener noreferrer">Pay {money(o.totalCents)} with Venmo (@{venmo})</a>}
      {pay.zelle.trim() && <div className="zelle"><b>Zelle</b> to {pay.zelle}{pay.zelleName && <> ({pay.zelleName})</>}
        <span className="copyrow"><button className="btn quiet" onClick={() => copy('to', pay.zelle)}>{copied === 'to' ? 'Copied' : 'Copy Zelle'}</button>
        <button className="btn quiet" onClick={() => copy('code', o.code)}>{copied === 'code' ? 'Copied' : 'Copy order code'}</button></span></div>}
    </div>
    {err && <div className="err" role="alert" style={{ marginTop: 10 }}>{err}</div>}
    {pay.cards && <p className="small muted" style={{ margin: '10px 0 0' }}>Cards, Apple Pay and Google Pay are handled by Stripe. Your card number never reaches us.</p>}
  </div>
}
const CARD_KEY = 'bk-card-pending'
function payHow(p: PayLinks) {
  const apps = [p.zelle.trim() && 'Zelle', p.cashapp.trim() && 'Cash App', (p.venmo ?? '').trim() && 'Venmo'].filter(Boolean).join(' or ')
  if (p.cards) return apps ? `Pay by card, Apple Pay or Google Pay on Stripe's secure page, or by ${apps}.` : "Pay by card, Apple Pay or Google Pay on Stripe's secure page."
  return `Pay by ${apps}. We mark your order paid as soon as it arrives.`
}

export function OrderView({ code }: { code: string }) {
  const { me } = useApp()
  const [d, err] = useLive(async () => { if (!me) return null; const o = await store.order(code); const r = o ? (await store.releases()).find(x => x.id === o.releaseId) : undefined; return { o, r, c: await store.content() } }, [code, me?.id])
  const [msg, setMsg] = useState(''); const [moving, setMoving] = useState(false); const [moved, setMoved] = useState('')
  // an order email's link opened while signed out: ask for the sign-in instead of showing the store's refusal
  if (me === null) return <div className="wrap page"><h1>Sign in to see your order</h1><p className="muted">Order {code} is on the account that placed it. Sign in and it will be waiting on your account page.</p><a className="btn" href="#account">Sign in</a></div>
  if (err) return <div className="wrap page"><div className="err">{err}</div></div>
  if (!d) return <div className="wrap page muted">Loading your order…</div>
  const { o, r, c } = d
  if (!o) return <div className="wrap page"><h1>Order not found</h1><p className="muted">We couldn’t find {code} on this account. Sign in with the account that placed it and it will be waiting on your account page.</p><a className="btn" href="#account">Sign in</a></div>
  const slot = r?.slots.find(s => s.id === o.slotId)
  const at = path.indexOf(o.status)
  const stamp: Partial<Record<OrderStatus, string | null>> = { confirmed: o.createdAt, picked_up: o.pickedUpAt }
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
        {o.paymentStatus === 'pay_at_pickup' && o.status !== 'cancelled' && c.pay && <PayAhead o={o} pay={c.pay} />}
        {/* Logan 2026-12-18: "no cancellations". No cancel button for customers; staff can still cancel in the Kitchen */}
        {msg && <div className="ok" style={{ marginTop: 12 }} role="status">{msg}</div>}
      </div>
      <div className="card"><h2>Pickup</h2>
        <p style={{ fontSize: 20, fontWeight: 700, margin: '0 0 6px' }}>{slot ? slotLabel(slot) : 'Pickup time to be set'}</p>
        <p className="small muted">{c.pickup}</p>
        {!moving && <div className="acts" style={{ marginBottom: 8 }}>
          {canChange(o, r) && <button type="button" className="btn quiet" onClick={() => { setMoved(''); setMoving(true) }}>Change pickup time</button>}
          <CalendarButton o={o} slot={slot} /></div>}
        {moving && r && <ChangePickup o={o} r={r} onDone={m => { setMoving(false); setMoved(m) }} />}
        {moved && <p className="ok small" role="status">{moved}</p>}
        {o.transactions.length > 0 && <><h2 style={{ marginTop: 20 }}>Payments</h2>
          <ul className="log">{o.transactions.map(t => <li key={t.id}><b>{t.kind === 'refund' ? '−' : ''}{money(Math.abs(t.amountCents))}</b> {t.kind === 'refund' ? 'refunded' : t.kind} {t.method === 'transfer' ? `by ${t.note?.split(':')[0] || 'transfer'}` : t.method === 'card' ? 'by card' : `in ${t.method}`} <span className="muted">{fmtTime(t.at)}</span></li>)}</ul></>}
        <p className="small muted" style={{ marginTop: 12 }}>Keep this page open on pickup day: it changes the moment your order is ready.</p>
      </div>
    </div>
  </div>
}
