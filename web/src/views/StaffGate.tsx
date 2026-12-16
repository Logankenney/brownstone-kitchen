// Two-step sign-in for the Kitchen pages. The database grants kitchen powers only to a session verified with an
// authenticator app code (bk_is_staff() checks the JWT's aal = aal2; supabase/migrations/20261216120000_brownstone_security.sql),
// so a stolen kitchen password alone opens nothing. This gate asks for the code before the Kitchen pages load:
// the first time it sets up the authenticator (scan a QR code), afterwards it asks for the 6-digit code.
// In the browser preview (no Supabase) there is nothing to protect and it shows the Kitchen straight away.
import { useEffect, useState, type ReactNode } from 'react'
import { liveClient } from '../lib/supa'
import { useApp } from '../App'
import { isStaff } from '../lib/types'

type Step = { k: 'checking' } | { k: 'ok' } | { k: 'enroll'; factorId: string; qr: string; secret: string } | { k: 'verify'; factorId: string } | { k: 'error'; msg: string }

export function StaffGate({ children }: { children: ReactNode }) {
  const { me } = useApp()
  const sb = liveClient
  const [step, setStep] = useState<Step>({ k: 'checking' })
  const [code, setCode] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('')

  useEffect(() => {
    if (!sb || !isStaff(me)) { setStep({ k: 'ok' }); return }
    let live = true
    ;(async () => {
      const need = await sb.rpc('bk_staff_needs_mfa')
      if (need.error) return live && setStep({ k: 'error', msg: need.error.message })
      if (!need.data) return live && setStep({ k: 'ok' })
      const f = await sb.auth.mfa.listFactors()
      if (f.error) return live && setStep({ k: 'error', msg: f.error.message })
      const totp = f.data.totp.find(x => x.status === 'verified')
      if (totp) return live && setStep({ k: 'verify', factorId: totp.id })
      // clear out any half-finished set-up, then start a fresh one
      for (const x of f.data.all.filter(x => x.status === 'unverified')) await sb.auth.mfa.unenroll({ factorId: x.id })
      const e = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Brownstone Kitchen ' + new Date().toISOString().slice(0, 10) })
      if (e.error) return live && setStep({ k: 'error', msg: e.error.message })
      if (live) setStep({ k: 'enroll', factorId: e.data.id, qr: e.data.totp.qr_code, secret: e.data.totp.secret })
    })()
    return () => { live = false }
  }, [sb, me?.id, me?.role])

  if (step.k === 'ok') return <>{children}</>
  if (step.k === 'checking') return <div className="wrap page muted">Checking your sign-in…</div>
  if (step.k === 'error') return <div className="wrap page"><h1>Kitchen</h1><div className="err" role="alert">{step.msg}</div></div>

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); if (!sb) return
    setErr(''); setBusy(true)
    try {
      const r = await sb.auth.mfa.challengeAndVerify({ factorId: step.factorId, code: code.replace(/\s/g, '') })
      if (r.error) throw r.error
      setCode(''); setStep({ k: 'ok' })
    } catch (x: any) { setErr(/invalid|expired/i.test(x?.message ?? '') ? 'That code did not match. Wait for the next one and try again.' : (x?.message ?? 'Something went wrong.')) }
    finally { setBusy(false) }
  }

  return <div className="wrap page"><div className="cols">
    <div><h1>Kitchen</h1>
      {step.k === 'enroll'
        ? <p className="prose">The kitchen pages need a code from an authenticator app as well as your password, so a stolen password alone opens nothing.
            Open an authenticator app (1Password, Google Authenticator, Microsoft Authenticator or similar), add an account by scanning this code, then type the 6 digits it shows.</p>
        : <p className="prose">Type the 6-digit code from your authenticator app to open the kitchen pages.</p>}
    </div>
    <form className="card" onSubmit={submit} noValidate>
      {step.k === 'enroll' && <>
        <img src={step.qr} alt="QR code to add Brownstone Kitchen to your authenticator app" width={180} height={180} style={{ background: '#fff', padding: 8, borderRadius: 8 }} />
        <p className="small muted">Can’t scan? Enter this key by hand: <code style={{ wordBreak: 'break-all', userSelect: 'all' }}>{step.secret}</code></p>
      </>}
      <label className="f">Code from your app
        <input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={8} pattern="[0-9 ]*" value={code} onChange={e => setCode(e.target.value.replace(/[^\d ]/g, ''))} autoFocus required /></label>
      {err && <div className="err" role="alert">{err}</div>}
      <button className="btn" style={{ marginTop: 8 }} disabled={busy || code.replace(/\s/g, '').length < 6}>{step.k === 'enroll' ? 'Turn on and open the kitchen' : 'Open the kitchen'}</button>
    </form>
  </div></div>
}
