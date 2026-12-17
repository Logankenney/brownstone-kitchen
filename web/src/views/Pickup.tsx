import { useState } from 'react'
import { clock, fmtDay, slotLabel, store } from '../lib/store'
import { allowsDay, dayOf } from '../lib/days'
import type { Order, PickupSlot, Product, Release, ReleaseItem } from '../lib/types'

/** What a window must suit: each item's name and its pickup days (the release item already carries the product's own). */
export type Need = { name: string; it: Pick<ReleaseItem, 'pickupDays'> }
export const needsOf = (o: Order, r: Release): Need[] => o.lines.map(l => ({ name: l.name, it: r.items.find(i => i.id === l.releaseItemId) ?? { pickupDays: null } }))

/** The pickup windows of a release, grouped by day. Each window shows its places as a row of little marks, one per order it
 *  holds, filled where someone has booked. A window that can't take every item in the bag says which item it can't take. */
export function Windows({ r, need, value, onPick, mine, label = 'Pickup time' }:
  { r: Release; need: Need[]; value: string; onPick: (id: string) => void; mine?: string; label?: string }) {
  const days = groupByDay(r.slots)
  return <div className="windows" role="radiogroup" aria-label={label}>
    {days.map(([day, slots]) => <fieldset key={day} className="wday">
      <legend>{fmtDay(slots[0].start, { weekday: 'long' })} <span>{fmtDay(slots[0].start, { month: 'long', day: 'numeric' })}</span></legend>
      <div className="wslots">{slots.map(s => {
        const not = need.filter(n => !allowsDay(n.it, dayOf(s.start))).map(n => n.name)
        const taken = s.booked - (mine === s.id ? 1 : 0), left = Math.max(0, s.capacity - taken), full = left === 0 && mine !== s.id
        return <label key={s.id} className={'wslot' + (not.length || full ? ' off' : '')}>
          <input type="radio" name={label} value={s.id} checked={value === s.id} disabled={full || not.length > 0} onChange={() => onPick(s.id)} />
          <b>{clock(s.start).replace(/ (am|pm)$/, m => clock(s.end).endsWith(m) ? '' : m)} to {clock(s.end)}</b>
          <span className="places" aria-hidden="true">{Array.from({ length: Math.min(s.capacity, 20) }, (_, i) => <i key={i} className={i < s.booked ? 'on' : ''} />)}</span>
          <small>{not.length ? `Not for ${not.join(', ')}` : mine === s.id ? 'Your time now' : full ? 'Full' : left <= 2 ? `Last ${left === 1 ? 'place' : '2 places'}` : `${left} of ${s.capacity} places left`}</small>
        </label> })}</div>
    </fieldset>)}
  </div>
}
const groupByDay = (slots: PickupSlot[]) => {
  const m = new Map<string, PickupSlot[]>()
  for (const s of [...slots].sort((a, b) => a.start.localeCompare(b.start))) { const k = fmtDay(s.start, { year: 'numeric', month: '2-digit', day: '2-digit' }); m.set(k, [...(m.get(k) ?? []), s]) }
  return [...m.entries()]
}

/** Changing the pickup time of a placed order: open until ordering closes, the same rules as checkout. */
export const canChange = (o: Order, r?: Release) => !!r && o.status === 'confirmed' && Date.now() < Date.parse(r.closesAt) && r.slots.length > 1
export function ChangePickup({ o, r, onDone }: { o: Order; r: Release; onDone: (msg: string) => void }) {
  const [pick, setPick] = useState(o.slotId ?? ''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('')
  const save = async () => {
    setBusy(true); setErr('')
    try { await store.changeSlot(o.id, pick); const s = r.slots.find(x => x.id === pick); onDone(s ? `Moved to ${slotLabel(s)}.` : 'Moved.') }
    catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  return <div className="change">
    <Windows r={r} need={needsOf(o, r)} value={pick} onPick={setPick} mine={o.slotId ?? undefined} label={`New pickup time for ${o.code}`} />
    <p className="small muted">You can change it until ordering closes, {fmtDay(r.closesAt, { weekday: 'long' })} at {clock(r.closesAt)}.</p>
    {err && <div className="err" role="alert">{err}</div>}
    <div className="acts"><button type="button" className="btn" disabled={busy || !pick || pick === o.slotId} onClick={save}>{busy ? 'Moving…' : 'Move my pickup'}</button>
      <button type="button" className="btn quiet" onClick={() => onDone('')}>Keep it as it is</button></div>
  </div>
}

/** A calendar file for the pickup. It names the neighbourhood only: the street address goes in the confirmation email. */
export function CalendarButton({ o, slot, className = 'btn quiet' }: { o: Order; slot?: PickupSlot; className?: string }) {
  if (!slot || o.status === 'cancelled' || o.status === 'picked_up') return null
  const save = () => {
    const url = URL.createObjectURL(new Blob([ics(o, slot)], { type: 'text/calendar' }))
    const a = document.createElement('a'); a.href = url; a.download = `brownstone-kitchen-${o.code}.ics`; document.body.append(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }
  return <button type="button" className={className} onClick={save}>Add to my calendar</button>
}
const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const esc = (t: string) => t.replace(/\\/g, '\\\\').replace(/[,;]/g, m => '\\' + m).replace(/\n/g, '\\n')
export function ics(o: Order, s: PickupSlot) {
  const page = location.href.split('#')[0] + '#order-' + o.code
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Brownstone Kitchen//Pickup//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:${o.code}@brownstone-kitchen`, `DTSTAMP:${stamp(new Date().toISOString())}`, `DTSTART:${stamp(s.start)}`, `DTEND:${stamp(s.end)}`,
    `SUMMARY:${esc(`Pick up bread: Brownstone Kitchen ${o.code}`)}`,
    `DESCRIPTION:${esc(o.lines.map(l => `${l.qty} × ${l.name}`).join('\n') + `\n\nYour order: ${page}`)}`,
    `LOCATION:${esc('Harlem, New York (street address in your order email)')}`, `URL:${page}`,
    'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', `DESCRIPTION:${esc('Bread pickup in two hours')}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'].join('\r\n') + '\r\n'
}

/** Words in a member's allergy note that match an item's allergens. The note is free text, so this looks for the usual
 *  ways of saying each one; it only adds a warning and never blocks an order. */
const SAYS: Record<string, string[]> = {
  wheat: ['wheat', 'gluten', 'celiac', 'coeliac', 'flour'], egg: ['egg'], milk: ['milk', 'dairy', 'lactose', 'cheese', 'butter'],
  sesame: ['sesame', 'tahini'], mustard: ['mustard'], soy: ['soy', 'soya'], 'tree nuts': ['nut', 'almond', 'walnut', 'pecan', 'hazelnut', 'pistachio', 'cashew'],
  peanuts: ['peanut'], fish: ['fish', 'anchov'], shellfish: ['shellfish', 'shrimp', 'crab', 'lobster'],
}
export function allergyClashes(note: string, items: { name: string; allergens: string[] }[]) {
  const n = note.toLowerCase(); if (!n.trim()) return []
  return items.flatMap(p => p.allergens.filter(a => (SAYS[a] ?? [a]).some(w => n.includes(w))).map(a => ({ name: p.name, allergen: a })))
}
export type BagProduct = Pick<Product, 'name' | 'allergens'>
