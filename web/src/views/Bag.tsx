import { useState } from 'react'
import { useApp } from '../App'
import { showcase, SHOWCASE_CLOSED } from '../lib/showcase'
import { money, slotLabel, store } from '../lib/store'
import type { Product, Profile, ReleaseItem } from '../lib/types'
import { AuthForm } from './Account'
import { orList, payApps } from './Order'
import { Qty, useLive } from './ui'
import { allowsDay, dayOf, dayWords } from '../lib/days'
import { Windows, allergyClashes } from './Pickup'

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
      {!lines.length ? <p className="muted">Nothing in here yet. Have a look at <a href="#week" onClick={onClose}>what we have baking</a>.</p> : <>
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
  const [content] = useLive(async () => store.content())
  const ways = content?.pay ? [content.pay.cards && 'card', ...payApps(content.pay)].filter(Boolean) as string[] : []
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  if (!loaded) return <div className="wrap page muted">Loading…</div>
  if (!r || !lines.length) return <div className="wrap page"><h1>Your bag is waiting</h1><p className="prose muted">Nothing in it yet. The rack is just through here.</p><a className="btn" href="#week">See what we have baking</a></div>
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
        {!me && <div className="card signin-first"><h2>Sign in to reserve</h2>
          <p className="small muted">Your bag stays as it is while you sign in or make an account. The account keeps your orders together and shows you when one is ready.</p><AuthForm /></div>}
        <div className="card"><h2>Pickup time</h2>
          <Windows r={r} need={lines.map(l => ({ name: l.p.name, it: l.it }))} value={picked?.id ?? ''} onPick={setSlot} />
          {!fits && <div className="err" role="alert" style={{ marginTop: 12 }}>These items are baked for different days, so they go in separate orders. Take one out, reserve the rest, then come back for it.</div>}
        </div>
        {me && <Allergies me={me} items={lines.map(l => l.p)} />}
        <div className="card"><h2>Note for the kitchen</h2>
          <label className="f">Optional<span className="h">Sliced or whole, running late, a birthday: tell us anything that helps.</span>
            <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={300} /></label>
          <p className="small muted" style={{ margin: 0 }}>Every order is paid ahead. {ways.length ? `Once you reserve, you can pay on your order page by ${orList(ways)}.` : 'Once you reserve, your order page shows how to pay.'}</p>
        </div>
      </div>
      <div className="card" style={{ position: 'sticky', top: 90 }}>
        <h2>Release {r.number}: {r.title}</h2>
        <table className="lines"><tbody>{lines.map(({ p, it, qty }) => <tr key={it.id}>
          <td>{p.name}<div className="small muted">{money(it.priceCents)} each</div><DayNote it={it} /></td>
          <td className="r"><Qty value={qty} max={maxFor(it)} label={p.name} onChange={n => setQty(it.id, n)} /></td>
          <td className="r">{money(qty * it.priceCents)}</td></tr>)}</tbody></table>
        <div className="total"><span>Total</span><span>{money(total)}</span></div>
        {err && <div className="err" role="alert">{err}</div>}
        <button className="btn" style={{ width: '100%' }} disabled={showcase || !me || !picked || busy} onClick={reserve}>{showcase ? 'Ordering opens soon' : busy ? 'Reserving…' : `Reserve for ${money(total)}`}</button>
        <p className="small muted" style={{ marginTop: 8 }}>{showcase ? SHOWCASE_CLOSED : !picked ? 'Choose a pickup time to continue.' : !me ? 'Sign in to continue.' : 'Every order is paid ahead.'}</p>
      </div>
    </div>
  </div>
}

/** The allergy check before reserving: what the kitchen has on file, any item in the bag that matches it, and a quick edit.
 *  It warns and never blocks; every item lists its ingredients and the kitchen handles wheat and sesame. */
function Allergies({ me, items }: { me: Profile; items: Product[] }) {
  const [edit, setEdit] = useState(false); const [note, setNote] = useState(me.allergyNote); const [err, setErr] = useState('')
  const clash = allergyClashes(me.allergyNote, items)
  const all = [...new Set(items.flatMap(p => p.allergens))]
  const save = async () => { setErr(''); try { await store.saveProfile({ ...me, allergyNote: note.trim() }); setEdit(false) } catch (e: any) { setErr(e.message) } }
  return <div className={'card allergy' + (clash.length ? ' warn' : '')}><h2>Allergies</h2>
    {!edit ? <>
      <p className="small" style={{ marginTop: 0 }}>{me.allergyNote ? <>On file for the kitchen: <b>{me.allergyNote}</b></> : 'No allergies on file.'}{' '}
        <button type="button" className="linkish" onClick={() => { setNote(me.allergyNote); setEdit(true) }}>{me.allergyNote ? 'Change' : 'Add one'}</button></p>
      {clash.length > 0 && <div className="err" role="alert">Check before you reserve: {clash.map(c => `${c.name} contains ${c.allergen}`).join('; ')}.</div>}
      <p className="small muted" style={{ margin: '8px 0 0' }}>{all.length ? `In this bag: ${all.join(', ')}.` : 'Nothing in this bag lists an allergen.'} Our kitchen handles wheat and sesame.</p>
    </> : <>
      <label className="f">Allergies we should know about<span className="h">Only the kitchen sees this, at pickup.</span>
        <textarea maxLength={500} value={note} onChange={e => setNote(e.target.value)} autoFocus /></label>
      {err && <div className="err" role="alert">{err}</div>}
      <div className="acts"><button type="button" className="btn" onClick={save}>Save</button><button type="button" className="btn quiet" onClick={() => setEdit(false)}>Cancel</button></div>
    </>}
  </div>
}
