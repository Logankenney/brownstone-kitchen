import { useEffect, useState } from 'react'
import { useApp } from '../App'
import { fmtTime, money, payWords, statusWords, store } from '../lib/store'
import type { Profile } from '../lib/types'
import { useLive } from './ui'

export function AuthForm({ start = 'in', join = false }: { start?: 'in' | 'up'; join?: boolean }) {
  const [mode, setMode] = useState<'in' | 'up'>(join ? 'up' : start)
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [name, setName] = useState(''); const [optIn, setOptIn] = useState(false); const [zip, setZip] = useState('')
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try { mode === 'in' ? await store.signIn(email, pw) : await store.signUp(email, pw, name, optIn, zip) } catch (x: any) { setErr(x.message) } finally { setBusy(false) }
  }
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
    {mode === 'up' && <label className="check"><input type="checkbox" checked={optIn} onChange={e => setOptIn(e.target.checked)} />Email me when a release opens</label>}
    {err && <div className="err" role="alert">{err}</div>}
    <button className="btn" style={{ marginTop: 8 }} disabled={busy || !email || !pw || (mode === 'up' && !name) || (join && !optIn)}>
      {mode === 'in' ? 'Sign in' : join ? 'Join the list' : 'Create account'}</button>
    {join && <p className="small muted" style={{ marginTop: 10 }}>Already have an account? <a href="#account">Sign in</a> and tick the email box on your profile.</p>}
  </form>
}

export function Join() {
  const { me } = useApp()
  return <div className="wrap page"><div className="cols">
    <div><h1>Join the list</h1>
      <p className="prose">One email when a release opens, with what’s in it and the pickup times. Nothing else, and you can stop it from your profile.</p></div>
    <div className="card">{me ? <p>{me.emailOptIn ? 'You’re on the list.' : <>You’re signed in. Tick “Email me when a release opens” on <a href="#account">your profile</a>.</>}</p> : <AuthForm join />}</div>
  </div></div>
}

export function Account() {
  const { me, setQty, openBag } = useApp()
  const [orders] = useLive(() => me ? store.myOrders() : Promise.resolve([]), [me?.id])
  const [cur] = useLive(() => store.currentRelease())
  const [p, setP] = useState<Profile | null>(null); const [saved, setSaved] = useState('')
  useEffect(() => { setP(me ?? null) }, [me])
  if (me === undefined) return <div className="wrap page muted">Loading…</div>
  if (!me || !p) return <div className="wrap page"><h1>Sign in</h1><div className="cols"><div className="card"><AuthForm /></div>
    <div><p className="prose">An account keeps your pickup orders together, lets you follow an order on pickup day, and can email you when a release opens.</p></div></div></div>
  const reorder = (lines: { productId: string; qty: number }[]) => {
    lines.forEach(l => { const it = cur?.items.find(i => i.productId === l.productId); if (it) setQty(it.id, Math.min(l.qty, it.limitPerCustomer, it.stock - it.sold)) })
    openBag()
  }
  const save = async (e: React.FormEvent) => { e.preventDefault(); setSaved(''); try { await store.saveProfile(p); setSaved('Profile saved.') } catch (x: any) { setSaved(x.message) } }
  return <div className="wrap page">
    <h1>{me.fullName ? `Hello, ${me.fullName.split(' ')[0]}` : 'Your account'}</h1>
    <div className="cols">
      <div className="card"><h2>Your orders</h2>
        {!orders?.length ? <p className="muted">No orders yet.{cur?.status === 'open' && <> This week’s release is open. <a href="#week">See what’s in it</a>.</>}</p> :
          <ul className="hist">{orders.map(o => <li key={o.id}>
            <div><a href={'#order-' + o.code}>{o.code}</a>
              <div className="small muted">{o.lines.map(l => `${l.qty} × ${l.name}`).join(', ')}. Placed {fmtTime(o.createdAt)}.</div></div>
            <div style={{ textAlign: 'right' }}><span className={'chip' + (o.status === 'ready' ? ' g' : '')}>{statusWords[o.status]}</span>
              <div>{money(o.totalCents)} <span className="small muted">{payWords[o.paymentStatus]}</span></div>
              {cur?.status === 'open' && cur.id !== o.releaseId && <button className="btn quiet" onClick={() => reorder(o.lines)}>Order again</button>}</div>
          </li>)}</ul>}
      </div>
      <form className="card" onSubmit={save} noValidate><h2>Profile</h2>
        <label className="f">Name<input type="text" autoComplete="name" value={p.fullName} onChange={e => setP({ ...p, fullName: e.target.value })} /></label>
        <label className="f">Email<input type="email" value={p.email} disabled /></label>
        <label className="f">Mobile<span className="h">Optional, for a text when your order is ready.</span><input type="tel" autoComplete="tel" value={p.phone} onChange={e => setP({ ...p, phone: e.target.value })} /></label>
        <label className="check"><input type="checkbox" checked={p.emailOptIn} onChange={e => setP({ ...p, emailOptIn: e.target.checked })} />Email me when a release opens</label>
        <label className="check"><input type="checkbox" checked={p.smsOptIn} onChange={e => setP({ ...p, smsOptIn: e.target.checked })} />Text me when my order is ready</label>
        <label className="f" style={{ marginTop: 12 }}>Allergies we should know about<span className="h">Only the kitchen sees this, at pickup. Every ingredient is listed on each item; our kitchen handles wheat and sesame.</span>
          <textarea maxLength={500} value={p.allergyNote} onChange={e => setP({ ...p, allergyNote: e.target.value })} /></label>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <button className="btn">Save profile</button><button type="button" className="btn quiet" onClick={() => store.signOut()}>Sign out</button>
          {saved && <span className="small" role="status">{saved}</span>}</div>
      </form>
    </div>
  </div>
}
