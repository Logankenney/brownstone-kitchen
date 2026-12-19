import { useEffect, useState } from 'react'
import { useApp } from '../App'
import { money, store } from '../lib/store'
import { isStaff } from '../lib/types'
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
  if (me === undefined) return <div className="wrap page muted">Loading…</div>
  if (!isStaff(me)) return <div className="wrap page"><h1>The waiting list</h1><p className="muted">This page is for the kitchen team. Sign in with a kitchen account on <a href="#account">the sign-in page</a>.</p></div>
  const f = q.trim().toLowerCase(), shown = (rows ?? []).filter(r => !f || `${r.fullName} ${r.email} ${r.preordered} ${r.ordered}`.toLowerCase().includes(f))
  const preers = rows?.filter(r => r.preordered).length ?? 0, preSum = rows?.reduce((t, r) => t + r.preorderCents, 0) ?? 0
  const buyers = rows?.filter(r => r.orders > 0).length ?? 0, spent = rows?.reduce((t, r) => t + r.spentCents, 0) ?? 0
  const when = (iso: string) => new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  return <div className="wrap page waitboard">
    <h1>The waiting list</h1>
    <p className="lede">Everyone on the waitlist in the order they joined, with what each person has pre-ordered for the first bake and anything they have ordered. Kitchen only.</p>
    {!rows ? <p className="muted" role={err ? 'alert' : undefined}>{err ? `The list didn’t load: ${err}` : 'Counting the line…'}</p> : <>
      <div className="wb-stats">
        <div><b>{rows.length}</b><span>on the list</span></div>
        <div><b>{preers}</b><span>have pre-ordered</span></div>
        <div><b>{money(preSum)}</b><span>pre-ordered in all</span></div>
        {buyers > 0 && <div><b>{money(spent)}</b><span>ordered by {buyers}</span></div>}
      </div>
      <label className="wb-find"><span className="vh">Find someone</span>
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Find a name, email or product" /></label>
      {shown.length === 0 ? <p className="muted">{rows.length ? 'Nobody matches that.' : 'Nobody is on the waitlist yet.'}</p>
        : <div className="scroll"><table className="lines wb-table">
          <thead><tr><th>#</th><th>Name</th><th>Email</th><th>Joined</th><th>Pre-order</th><th>Orders</th></tr></thead>
          <tbody>{shown.map(r => <tr key={r.place}>
            <td className="wb-place">{r.place}</td>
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
