import { useEffect, useState } from 'react'
import { useApp } from '../App'
import { money, store } from '../lib/store'
import { isStaff } from '../lib/types'
import type { JarvisRequest, PreorderChange } from '../lib/types'
import { useLive } from './ui'

/** brownstonekitchen.com/waitinglist.html (and #waitinglist): the kitchen's view of the waitlist. Logan 2026-12-18:
 *  "build a waitlist viewing page to track and display where people sit on the list, store it in Database", then "make
 *  this an admin page / show full first and last name with what they ordered". Staff only, behind the authenticator
 *  code like the Kitchen; the store refuses everyone else (bk_waitlist_board). */
export function Waitinglist() {
  const { me } = useApp()
  const [n, tick] = useState(0), [q, setQ] = useState('')
  useEffect(() => { const i = setInterval(() => tick(x => x + 1), 60_000); return () => clearInterval(i) }, [])   // people join while it's open
  const [rows, err] = useLive(async () => isStaff(me) ? store.waitlistBoard() : [], [me?.id, n])
  const [showHist, setShowHist] = useState(false)
  if (me === undefined) return <div className="wrap page muted">Loading…</div>
  if (!isStaff(me)) return <div className="wrap page"><h1>The waiting list</h1><p className="muted">This page is for the kitchen team. Sign in with a kitchen account on <a href="#account">the sign-in page</a>.</p></div>
  const f = q.trim().toLowerCase(), shown = (rows ?? []).filter(r => !f || `${r.fullName} ${r.email} ${r.preordered} ${r.ordered}`.toLowerCase().includes(f))
  const onList = rows?.filter(r => r.onList).length ?? 0, offList = (rows?.length ?? 0) - onList
  const preers = rows?.filter(r => r.preordered).length ?? 0, preSum = rows?.reduce((t, r) => t + r.preorderCents, 0) ?? 0
  const buyers = rows?.filter(r => r.orders > 0).length ?? 0, spent = rows?.reduce((t, r) => t + r.spentCents, 0) ?? 0
  const when = (iso: string) => new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  return <div className="wrap page waitboard">
    <h1>The waiting list</h1>
    <p className="lede">Everyone on the waitlist in the order they joined, with what each person has pre-ordered for the first bake and anything they have ordered. Kitchen only.</p>
    {!rows ? <p className="muted" role={err ? 'alert' : undefined}>{err ? `The list didn’t load: ${err}` : 'Counting the line…'}</p> : <>
      <div className="wb-stats">
        <div><b>{onList}</b><span>on the list</span></div>
        {offList > 0 && <div><b>{offList}</b><span>left the list, still holding a pre-order</span></div>}
        <div><b>{preers}</b><span>have pre-ordered</span></div>
        <div><b>{money(preSum)}</b><span>pre-ordered in all</span></div>
        {buyers > 0 && <div><b>{money(spent)}</b><span>ordered by {buyers}</span></div>}
      </div>
      <div className="wb-actions">
        <button type="button" className="btn quiet" aria-expanded={showHist} onClick={() => setShowHist(v => !v)}>{showHist ? 'Hide pre-order history' : 'Pre-order history'}</button>
      </div>
      {showHist && <PreorderHistory />}
      <label className="wb-find"><span className="vh">Find someone</span>
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Find a name, email or product" /></label>
      {shown.length === 0 ? <p className="muted">{rows.length ? 'Nobody matches that.' : 'Nobody is on the waitlist yet.'}</p>
        : <div className="scroll"><table className="lines wb-table">
          <thead><tr><th>#</th><th>Name</th><th>Email</th><th>Joined</th><th>Pre-order</th><th>Orders</th></tr></thead>
          <tbody>{shown.map(r => <tr key={(r.place ?? 'x') + r.email} className={r.onList ? undefined : 'muted'}>
            <td className="wb-place">{r.place ?? <span className="small" title="Left the waitlist but still holds a pre-order">Left</span>}</td>
            <td><b>{r.fullName || '(no name given)'}</b></td>
            <td><a href={'mailto:' + r.email}>{r.email}</a></td>
            <td className="nowrap">{when(r.joined)}</td>
            <td>{r.preordered ? <>{r.preordered}<div className="small muted">{money(r.preorderCents)}</div></> : <span className="muted">None</span>}</td>
            <td>{r.orders ? <>{r.ordered}<div className="small muted">{r.orders} {r.orders === 1 ? 'order' : 'orders'}, {money(r.spentCents)}</div></> : <span className="muted">None yet</span>}</td>
          </tr>)}</tbody>
        </table></div>}
      {rows.some(r => r.sample) && <p className="small muted">Sample people shown in this preview.</p>}
    </>}
  </div>
}

const KIND: Record<PreorderChange['kind'], string> = { add: 'Added', raise: 'Raised', cut: 'Cut', remove: 'Took off' }
const nyTime = (iso: string) => new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

/** Logan 2026-12-21: "i immediately want to fix the no order history, it should be publishing to a jarvis database and make
 *  an admin page button within the existing admin waitlist page". Every pre-order change (bk_preorder_events), newest
 *  first, a CSV download, and Send to Jarvis: the kitchen app on Logan's computer files the history to Jarvis Document
 *  Control (members as codes, no names) on its next sync and the request shows Jarvis's record number here. */
function PreorderHistory() {
  const [n, tick] = useState(0), [busy, setBusy] = useState(false), [msg, setMsg] = useState('')
  useEffect(() => { const i = setInterval(() => tick(x => x + 1), 20_000); return () => clearInterval(i) }, [])   // a request turns filed within a sync
  const [hist, err] = useLive(() => store.preorderHistory(300), [n])
  const [reqs] = useLive(() => store.jarvisRequests(), [n])
  const last: JarvisRequest | undefined = reqs?.[0]
  const send = async () => {
    setBusy(true); setMsg('')
    try { await store.requestJarvisFiling(); setMsg('Sending. The kitchen app sends it to Jarvis on its next sync, usually within 3 minutes, while it is open on your computer.'); tick(x => x + 1) }
    catch (x: any) { setMsg(x.message) } finally { setBusy(false) }
  }
  const csv = () => {
    const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const lines = [['When (New York)', 'Place', 'Name', 'On the list', 'Product', 'Change', 'From', 'To', 'How'].map(q).join(',')]
      .concat((hist ?? []).map(h => [nyTime(h.at), h.place ?? '', h.fullName, h.onList ? 'yes' : 'no', h.product, KIND[h.kind], h.oldQty, h.newQty, h.via].map(q).join(',')))
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }))
    a.download = `brownstone-preorder-history-${new Date().toISOString().slice(0, 10)}.csv`
    a.click(); URL.revokeObjectURL(a.href)
  }
  return <section className="wb-history" aria-labelledby="wb-hist-h">
    <h2 id="wb-hist-h">Pre-order history</h2>
    <p className="small muted">Every pre-order added, raised, cut or taken off, newest first. Names stay on this page; the Jarvis copy uses member codes.</p>
    <div className="wb-actions">
      <button type="button" className="btn" disabled={busy || last?.status === 'pending'} onClick={send}>{last?.status === 'pending' ? 'Waiting for the kitchen app…' : 'Send to Jarvis'}</button>
      <button type="button" className="btn quiet" disabled={!hist?.length} onClick={csv}>Download CSV</button>
    </div>
    {msg && <p className="small" role="status">{msg}</p>}
    {last && <p className="small muted" role="status">Last request {nyTime(last.requestedAt)}: {last.status === 'filed' ? `sent to Jarvis as ${last.recordRef}${last.doneAt ? ', ' + nyTime(last.doneAt) : ''}` : last.status === 'failed' ? `not sent: ${last.note ?? 'the kitchen app gave no reason'}. Check the kitchen app's Sync page, then press Send to Jarvis again` : 'waiting for the kitchen app'}.{last.note && last.status === 'filed' ? ' ' + last.note + '.' : ''}</p>}
    {!hist ? <p className="muted" role={err ? 'alert' : undefined}>{err ? `The history didn’t load: ${err}` : 'Loading…'}</p>
      : hist.length === 0 ? <p className="muted">No pre-order changes yet. Counting starts when the history update is installed in the store.</p>
      : <div className="scroll"><table className="lines wb-table">
        <thead><tr><th>When</th><th>#</th><th>Name</th><th>Product</th><th>Change</th></tr></thead>
        <tbody>{hist.map(h => <tr key={h.id}>
          <td className="nowrap">{nyTime(h.at)}</td>
          <td className="wb-place">{h.place ?? <span className="small">Left</span>}</td>
          <td>{h.fullName}</td>
          <td>{h.product}</td>
          <td>{KIND[h.kind]} {h.oldQty} → {h.newQty}{h.via !== 'site' && <span className="small muted"> ({h.via})</span>}</td>
        </tr>)}</tbody>
      </table></div>}
  </section>
}
