import { useEffect, useMemo, useState } from 'react'
import { useApp } from '../App'
import { fmtDay, fmtTime, money, payWords, slotLabel, statusWords, store } from '../lib/store'
import type { Newsletter, Notice, Order, PayLinks, Profile, Release } from '../lib/types'
import { blocks } from '../../supabase/functions/_shared/newsletter'
import { useLive } from './ui'
import { authLink } from '../lib/authlink'
import { CalendarButton, ChangePickup, canChange } from './Pickup'
import { PayAhead } from './Order'

/** Sign in or make an account. `join` is the waitlist form: no tabs, no tick box, because pressing Join is the ask to be
 *  emailed when a bake opens. `word` is what the list is called on the page it sits on. */
export function AuthForm({ start = 'in', join = false, word = 'list' }: { start?: 'in' | 'up'; join?: boolean; word?: 'list' | 'waitlist' }) {
  const [mode, setMode] = useState<'in' | 'up'>(join ? 'up' : start)
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [name, setName] = useState(''); const [optIn, setOptIn] = useState(false); const [zip, setZip] = useState('')
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [sent, setSent] = useState('')
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try { if (mode === 'in') await store.signIn(email, pw); else if (!await store.signUp(email, pw, name, join || optIn, zip)) setSent(email.trim()) } catch (x: any) { setErr(x.message) } finally { setBusy(false) }
  }
  // the live site emails a link first; the account works once it is opened
  if (sent) return <div className="sent" role="status">
    <h3>Check your email</h3>
    <p>We sent a link to <b>{sent}</b>. Open it to confirm the address{join ? `, and you’re on the ${word}` : ', then sign in'}.</p>
    <p className="small muted">Nothing after a few minutes? Look in spam, or <button type="button" className="linkish" onClick={() => setSent('')}>try another address</button>.</p>
  </div>
  return <form onSubmit={submit} noValidate>
    {!join && <div className="tabs" role="tablist">
      <button type="button" role="tab" aria-selected={mode === 'in'} onClick={() => setMode('in')}>Sign in</button>
      <button type="button" role="tab" aria-selected={mode === 'up'} onClick={() => setMode('up')}>Create account</button>
    </div>}
    {mode === 'up' && <label className="f">Your name<input type="text" autoComplete="name" value={name} onChange={e => setName(e.target.value)} required /></label>}
    <label className="f">Email<input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
    <label className="f">Password{mode === 'up' && <span className="h">At least 12 characters. A few unrelated words work well.</span>}
      <input type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={pw} onChange={e => setPw(e.target.value)} required /></label>
    {mode === 'up' && <label className="f">ZIP code<span className="h">Optional. Helps us plan pickup spots near you.</span>
      <input type="text" inputMode="numeric" autoComplete="postal-code" maxLength={5} pattern="[0-9]{5}" value={zip} onChange={e => setZip(e.target.value.replace(/\D/g, ''))} /></label>}
    {mode === 'up' && !join && <label className="check"><input type="checkbox" checked={optIn} onChange={e => setOptIn(e.target.checked)} />Email me when a release opens</label>}
    {err && <div className="err" role="alert">{err}</div>}
    <button className="btn" style={{ marginTop: 8 }} disabled={busy || !email || !pw || (mode === 'up' && !name)}>
      {mode === 'in' ? 'Sign in' : join ? `Join the ${word}` : 'Create account'}</button>
    {join && <p className="small muted" style={{ marginTop: 10 }}>Joining means one email when a bake opens, and you can stop it from your profile. Already have an account? <a href="#account">Sign in</a>.</p>}
  </form>
}

/** The card that puts someone on the list, whatever state they arrive in: no account yet (the join form), signed in but
 *  not on it (one button), or already on it. Used under the front picture in waitlist mode and on the Join page. */
export function ListCard({ word = 'list' }: { word?: 'list' | 'waitlist' }) {
  const { me } = useApp()
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('')
  if (me === undefined) return <div className="card listcard" aria-busy="true" />
  if (!me) return <div className="card listcard"><AuthForm join word={word} /></div>
  const add = async () => { setBusy(true); setErr(''); try { await store.saveProfile({ ...me, emailOptIn: true }) } catch (x: any) { setErr(x.message) } finally { setBusy(false) } }
  const first = me.fullName.trim().split(/\s+/)[0]
  return <div className="card listcard">{me.emailOptIn
    ? <div className="onlist" role="status">
      <h3>You’re on the {word}{first ? `, ${first}` : ''}</h3>
      <p>We’ll write to <b>{me.email}</b> the day {word === 'waitlist' ? 'the first bake' : 'a bake'} opens, with what’s in it and the pickup times.</p>
      <p className="small muted">Change your details or stop the email on <a href="#account">your profile</a>.</p>
    </div>
    : <>
      <h3>You’re signed in{first ? `, ${first}` : ''}</h3>
      <p>Add <b>{me.email}</b> to the {word} to get one email the day {word === 'waitlist' ? 'the first bake' : 'a bake'} opens.</p>
      {err && <div className="err" role="alert">{err}</div>}
      <button className="btn" disabled={busy} onClick={add}>Add me to the {word}</button>
    </>}</div>
}

export function Join() {
  const [c] = useLive(() => store.content())
  const word = c?.mode === 'waitlist' ? 'waitlist' : 'list'
  return <div className="wrap page"><div className="cols">
    <div><h1>Join the {word}</h1>
      <p className="prose">{word === 'waitlist' ? 'The first bake isn’t open yet. Join and you’ll get one email the day it does, with what’s in it and the pickup times.' : 'One email when a release opens, with what’s in it and the pickup times.'} Nothing else, and you can stop it from your profile.</p></div>
    <ListCard word={word} />
  </div></div>
}

/** Where the link in the confirmation email lands (Logan 2026-12-19: "provide a verification complete page with a log
 *  in link"). The link signs the visitor in when it can; either way the page says the email is confirmed and offers the
 *  way in. A link that was already used or has expired gets its own plain words. */
export function Verified() {
  const { me } = useApp()
  const [st] = useLive(async () => authLink()?.state ?? 'none')
  // opened by hand with nothing to confirm: the sign-in page is the useful place
  useEffect(() => { if (st === 'none' && me === null) location.replace('#account') }, [st, me])
  if (st === undefined || (st === 'none' && !me)) return <div className="wrap page muted">One moment…</div>
  if (st === 'error') return <div className="wrap page verified"><div className="card">
    <h1>That link didn’t work</h1>
    <p className="lede">A confirmation link works once and then expires. If you already opened yours, your email is confirmed and you can log in.</p>
    <p><a className="btn" href="#account">Log in</a></p>
    <p className="small muted">Still stuck? <a href="#join">Join again</a> with the same email and we’ll send a fresh link.</p>
  </div></div>
  return <div className="wrap page verified"><div className="card done" role="status">
    <h1>Verification complete</h1>
    <p className="lede">Your email is confirmed{me?.emailOptIn ? ', and you’re on the waitlist. We’ll email you the day the first bake opens' : ''}.</p>
    {me ? <p>You’re signed in{me.fullName ? `, ${me.fullName.split(' ')[0]}` : ''}.</p> : null}
    <p><a className="btn" href="#account">{me ? 'Go to your account' : 'Log in'}</a></p>
    <p className="small muted"><a href="#week">See what’s baking</a></p>
  </div></div>
}

/** One page for a member (Logan 2026-12-16): what's coming up, notes from the kitchen, past orders, their details, and
 *  the release email and order texts. Each part stays short and opens up on request. */
export function Account() {
  const { me, setQty, openBag } = useApp()
  const [d] = useLive(async () => me ? { orders: await store.myOrders(), releases: await store.releases(), notes: await store.notices(), issues: (await store.newsletters()).filter(n => n.status === 'sent'), c: await store.content() } : null, [me?.id])
  if (me === undefined) return <div className="wrap page muted">Loading…</div>
  if (!me) return <div className="wrap page"><h1>Sign in</h1><div className="cols"><div className="card"><AuthForm /></div>
    <div><p className="prose">An account keeps your pickup orders together, lets you follow an order on pickup day, and can email you when a release opens.</p></div></div></div>
  if (!d) return <div className="wrap page muted">Loading your account…</div>
  const cur = d.releases.find(r => r.status === 'open') ?? null
  const slotOf = (o: Order) => d.releases.find(r => r.id === o.releaseId)?.slots.find(s => s.id === o.slotId)
  const coming = d.orders.filter(o => (o.status === 'confirmed' || o.status === 'ready') && Date.parse(slotOf(o)?.end ?? o.createdAt) > Date.now() - 864e5)
  const past = d.orders.filter(o => !coming.includes(o))
  const reorder = (lines: { productId: string; qty: number }[]) => {
    lines.forEach(l => { const it = cur?.items.find(i => i.productId === l.productId); if (it) setQty(it.id, Math.min(l.qty, it.priceCents === 0 ? 1 : l.qty, it.stock - it.sold)) })
    openBag()
  }
  const first = me.fullName.trim().split(' ')[0]
  return <div className="wrap page acct">
    <div className="acct-head">
      <div><h1>{first ? `Hello, ${first}` : 'Your account'}</h1>
        <p className="muted">{me.email} · {d.orders.length ? `${d.orders.length} order${d.orders.length === 1 ? '' : 's'}` : 'No orders yet'} · {me.emailOptIn ? 'On the release list' : 'Not on the release list'}</p></div>
      <button type="button" className="btn quiet" onClick={() => store.signOut()}>Sign out</button>
    </div>

    {coming.length > 0 && <section className="acct-next" aria-label="Coming up">{coming.map(o =>
      <NextPickup key={o.id} o={o} r={d.releases.find(r => r.id === o.releaseId)} pay={d.c.pay} />)}</section>}

    <div className="acct-grid">
      <div className="acct-main">
        <Notes notes={d.notes} cur={cur} />
        <section className="card" aria-labelledby="acct-orders"><h2 id="acct-orders">Past orders</h2>
          {!past.length ? <p className="muted small">{coming.length ? 'Your first order is above.' : 'Nothing here yet.'}{!d.orders.length && cur && <> {cur.title} is open. <a href="#week">See what’s in it</a>.</>}</p>
            : <Orders orders={past} cur={cur} reorder={reorder} />}
        </section>
      </div>
      <div className="acct-side">
        <Details me={me} />
        <Prefs me={me} issues={d.issues} />
      </div>
    </div>
  </div>
}

/** A coming pickup: when and what, and the three things a member does before it: pay, move the time, put it in a calendar. */
function NextPickup({ o, r, pay }: { o: Order; r?: Release; pay?: PayLinks }) {
  const [open, setOpen] = useState<'' | 'pay' | 'move'>(''); const [msg, setMsg] = useState('')
  const s = r?.slots.find(x => x.id === o.slotId)
  const owes = o.paymentStatus === 'pay_at_pickup' && o.status !== 'cancelled' && !!pay
  const flip = (k: 'pay' | 'move') => { setMsg(''); setOpen(open === k ? '' : k) }
  return <article className={'acct-pick' + (o.status === 'ready' ? ' ready' : '')} aria-label={`Order ${o.code}`}>
    <span className={'chip' + (o.status === 'ready' ? ' g' : '')}>{statusWords[o.status]}</span>
    <b>{s ? slotLabel(s) : 'Pickup time to be set'}</b>
    <span className="small">{o.lines.map(l => `${l.qty} × ${l.name}`).join(', ')}</span>
    <span className="small muted">{o.code}, {money(o.totalCents)}, {payWords[o.paymentStatus].toLowerCase()}</span>
    <div className="acct-acts">
      {owes && <button type="button" className="btn" aria-expanded={open === 'pay'} onClick={() => flip('pay')}>Pay {money(o.totalCents)} now</button>}
      {canChange(o, r) && <button type="button" className="btn quiet" aria-expanded={open === 'move'} onClick={() => flip('move')}>Change pickup time</button>}
      <CalendarButton o={o} slot={s} />
      <a className="btn quiet" href={'#order-' + o.code}>Follow this order</a>
    </div>
    {open === 'pay' && owes && <PayAhead o={o} pay={pay!} />}
    {open === 'move' && r && <ChangePickup o={o} r={r} onDone={m => { setOpen(''); setMsg(m) }} />}
    {msg && <p className="ok small" role="status">{msg}</p>}
  </article>
}

/** Notes from the baker, with this week's release at the top while it is open. New ones are marked until opened. */
function Notes({ notes, cur }: { notes: Notice[]; cur: Release | null }) {
  const [all, setAll] = useState(false)
  const unread = notes.filter(n => !n.read)
  const shown = all ? notes : notes.slice(0, 3)
  return <section className="card acct-notes" aria-labelledby="acct-notes">
    <div className="acct-h"><h2 id="acct-notes">From the kitchen</h2>
      {unread.length > 0 && <><span className="acct-new">{unread.length} new</span>
        <button type="button" className="btn quiet" onClick={() => store.markNoticesRead(unread.map(n => n.id))}>Mark all read</button></>}</div>
    {cur && <a className="acct-note live" href="#week"><span className="k">Open now</span>
      <b>{cur.title} is taking orders</b><span className="small muted">Orders close {fmtTime(cur.closesAt)}.</span></a>}
    {!notes.length && !cur && <p className="muted small">Notes from the baker land here: new releases, pickup reminders and the odd bit of news.</p>}
    {shown.map(n => <details key={n.id} className={'acct-note' + (n.read ? '' : ' unread')} onToggle={e => { if ((e.target as HTMLDetailsElement).open && !n.read) store.markNoticesRead([n.id]) }}>
      <summary><span className="k">{kindWords[n.kind]} · {fmtDay(n.at, { month: 'short', day: 'numeric' })}</span><b>{n.title}</b></summary>
      {n.body && <p className="small">{n.body}</p>}
    </details>)}
    {notes.length > 3 && <button type="button" className="btn quiet" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${notes.length} notes`}</button>}
  </section>
}
const kindWords: Record<Notice['kind'], string> = { release: 'New release', pickup: 'Pickup', note: 'From the baker' }

function Orders({ orders, cur, reorder }: { orders: Order[]; cur: Release | null; reorder: (l: Order['lines']) => void }) {
  const [all, setAll] = useState(false)
  const shown = all ? orders : orders.slice(0, 4)
  return <>
    <ul className="acct-orders">{shown.map(o => <li key={o.id}>
      <div><a href={'#order-' + o.code}>{fmtDay(o.createdAt, { month: 'short', day: 'numeric', year: 'numeric' })}</a>
        <div className="small muted">{o.lines.map(l => `${l.qty} × ${l.name}`).join(', ')}</div></div>
      <div className="r"><span className={'chip' + (o.status === 'picked_up' ? ' g' : '')}>{statusWords[o.status]}</span>
        <div className="small">{money(o.totalCents)}</div>
        {cur && (cur.id !== o.releaseId || o.status === 'cancelled') && o.lines.some(l => cur.items.some(i => i.productId === l.productId)) &&
          <button type="button" className="btn quiet" onClick={() => reorder(o.lines)}>Order again</button>}</div>
    </li>)}</ul>
    {orders.length > 4 && <button type="button" className="btn quiet" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${orders.length} orders`}</button>}
  </>
}

/** Name, mobile and allergies: a short summary, edited in place. */
function Details({ me }: { me: Profile }) {
  const [edit, setEdit] = useState(false); const [p, setP] = useState(me); const [msg, setMsg] = useState('')
  useEffect(() => { if (!edit) setP(me) }, [me, edit])
  const save = async (e: React.FormEvent) => { e.preventDefault(); setMsg(''); try { await store.saveProfile(p); setEdit(false); setMsg('Saved.') } catch (x: any) { setMsg(x.message) } }
  if (!edit) return <section className="card" aria-labelledby="acct-me">
    <div className="acct-h"><h2 id="acct-me">Your details</h2><button type="button" className="btn quiet" onClick={() => { setMsg(''); setEdit(true) }}>Edit</button></div>
    <dl className="acct-dl">
      <dt>Name</dt><dd>{me.fullName || <span className="muted">Not set</span>}</dd>
      <dt>Email</dt><dd>{me.email}</dd>
      <dt>Mobile</dt><dd>{me.phone || <span className="muted">Not set</span>}</dd>
      <dt>Allergies</dt><dd>{me.allergyNote || <span className="muted">None noted</span>}</dd>
    </dl>
    {msg && <p className="small" role="status">{msg}</p>}
  </section>
  return <form className="card" onSubmit={save} noValidate aria-labelledby="acct-me"><h2 id="acct-me">Your details</h2>
    <label className="f">Name<input type="text" autoComplete="name" value={p.fullName} onChange={e => setP({ ...p, fullName: e.target.value })} /></label>
    <label className="f">Email<input type="email" value={p.email} disabled /></label>
    <label className="f">Mobile<span className="h">Optional, for a text when your order is ready.</span><input type="tel" autoComplete="tel" value={p.phone} onChange={e => setP({ ...p, phone: e.target.value })} /></label>
    <label className="f">Allergies we should know about<span className="h">Only the kitchen sees this, at pickup. Every ingredient is listed on each item; our kitchen handles wheat and sesame.</span>
      <textarea maxLength={500} value={p.allergyNote} onChange={e => setP({ ...p, allergyNote: e.target.value })} /></label>
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
      <button className="btn">Save</button><button type="button" className="btn quiet" onClick={() => setEdit(false)}>Cancel</button>
      {msg && <span className="small" role="status">{msg}</span>}</div>
  </form>
}

/** The release email (the newsletter) and the order-ready text. Each switch saves as soon as it is flipped. */
function Prefs({ me, issues }: { me: Profile; issues: Newsletter[] }) {
  const [msg, setMsg] = useState('')
  const flip = async (k: 'emailOptIn' | 'smsOptIn', v: boolean) => {
    setMsg(''); try { await store.saveProfile({ ...me, [k]: v }); setMsg(v ? 'Turned on.' : 'Turned off.') } catch (x: any) { setMsg(x.message) }
  }
  const rows = useMemo(() => [
    { k: 'emailOptIn' as const, t: 'Newsletter', h: 'One email when a release opens, with what’s in it and the pickup times. Nothing else.' },
    { k: 'smsOptIn' as const, t: 'Order ready text', h: me.phone ? `A text to ${me.phone} when your order is ready.` : 'Add a mobile number in your details first.' },
  ], [me.phone])
  return <section className="card" aria-labelledby="acct-prefs"><h2 id="acct-prefs">Emails and texts</h2>
    {rows.map(r => <label key={r.k} className="acct-switch">
      <span><b>{r.t}</b><span className="small muted">{r.h}</span></span>
      <input type="checkbox" role="switch" checked={me[r.k]} disabled={r.k === 'smsOptIn' && !me.phone && !me.smsOptIn} onChange={e => flip(r.k, e.target.checked)} />
    </label>)}
    {issues.length > 0 && <details className="acct-issues"><summary>Read past newsletters ({issues.length})</summary>
      {issues.slice(0, 12).map(n => <details key={n.id} className="acct-note"><summary><span className="k">{fmtDay(n.sentAt ?? n.createdAt, { month: 'short', day: 'numeric', year: 'numeric' })}</span><b>{n.subject}</b></summary>
        <Letter body={n.body} /></details>)}</details>}
    <p className="small muted" style={{ margin: '10px 0 0' }}>Notes from the kitchen always show on this page.</p>
    {msg && <p className="small" role="status" style={{ margin: '6px 0 0' }}>{msg}</p>}
  </section>
}

/** A sent newsletter, read on the site: the same blocks the email is built from. */
function Letter({ body }: { body: string }) {
  return <div className="small acct-letter">{blocks(body).map((b, i) => b.k === 'h' ? <h3 key={i}>{b.t}</h3> : b.k === 'p' ? <p key={i}>{b.t}</p>
    : b.k === 'ul' ? <ul key={i}>{b.items.map((x, j) => <li key={j}>{x}</li>)}</ul> : <p key={i}><a href={b.href.includes('#') ? '#' + b.href.split('#')[1] : b.href}>Open the link</a></p>)}</div>
}

/** The stop link at the foot of every newsletter lands here (#unsubscribe-<token>). One press turns it off. */
export function Unsubscribe({ token }: { token: string }) {
  const [state, setState] = useState<'ask' | 'busy' | 'done' | string>('ask')
  const go = async () => { setState('busy'); try { await store.unsubscribe(token); setState('done') } catch (x: any) { setState(x.message) } }
  return <div className="wrap page acct"><div className="card" style={{ maxWidth: 560 }}>
    <h1 style={{ fontSize: 'clamp(30px,4vw,44px)', marginBottom: 14 }}>{state === 'done' ? 'You’re off the newsletter' : 'Stop the newsletter?'}</h1>
    {state === 'done' ? <p>No more newsletters. Your account and orders stay as they are, and you can turn it back on from <a href="#account">your profile</a>.</p>
      : <><p>You’ll stop getting the newsletter. Order emails still come with each order.</p>
        <button className="btn" disabled={state === 'busy'} onClick={go}>Stop the newsletter</button>
        {state !== 'ask' && state !== 'busy' && <div className="err" role="alert" style={{ marginTop: 12 }}>{state}</div>}</>}
  </div></div>
}
