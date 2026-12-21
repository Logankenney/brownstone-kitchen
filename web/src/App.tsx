import { Suspense, createContext, lazy, useContext, useEffect, useState } from 'react'
import { store } from './lib/store'
import { showcase } from './lib/showcase'
import { isStaff } from './lib/types'
import type { Profile } from './lib/types'
import { Week } from './views/Week'
import { Bag, BagDrawer } from './views/Bag'
import { Account, Join, Unsubscribe, Verified } from './views/Account'
import { OrderView } from './views/Order'
import { Archive } from './views/Archive'
import { Story } from './views/Story'
import { Starter } from './views/Starter'
import { Allergies, Privacy, Terms } from './views/Fine'
import { useLive } from './views/ui'
import { WaitlistPop } from './views/WaitlistPop'
import { Logo } from './views/Logo'
import { track } from './lib/track'
import { applyMeta, metaFor } from './lib/seo'

// Staff pages load only when staff open them, so customers never download them.
// Behind the two-step sign-in gate: the code from an authenticator app is asked for before the Kitchen loads.
// The kitchen's waiting list (names, emails, orders) loads the same way, behind the same gate.
const Waitinglist = lazy(() => Promise.all([import('./views/Waitinglist'), import('./views/StaffGate')])
  .then(([w, g]) => ({ default: () => <g.StaffGate><w.Waitinglist /></g.StaffGate> })))
const Kitchen = lazy(() => Promise.all([import('./views/Kitchen'), import('./views/StaffGate')])
  .then(([k, g]) => ({ default: () => <g.StaffGate><k.Kitchen /></g.StaffGate> })))

// an address with an unknown '#page' (an old or mistyped link) shows the home page instead of an empty one
const pages = new Set(['week', 'waitinglist', 'bag', 'account', 'join', 'verified', 'archive', 'story', 'allergies', 'privacy', 'terms', 'kitchen'])

export type BagLines = Record<string, number>
interface Ctx { bag: BagLines; setQty: (id: string, n: number) => void; clear: () => void; me: Profile | null | undefined; go: (h: string) => void; openBag: () => void; openWaitlist: () => void }
export const App$ = createContext<Ctx>(null!)
export const useApp = () => useContext(App$)

const readBag = (): BagLines => { try { return JSON.parse(localStorage.getItem('bk.bag2') || '{}') } catch { return {} } }

export function App() {
  const [hash, setHash] = useState(location.hash.slice(1))
  const [bag, setBag] = useState<BagLines>(readBag)
  const [drawer, setDrawer] = useState(false)
  const [pop, setPop] = useState(false)
  const [me] = useLive(() => store.me())
  const [site] = useLive(() => store.content())
  const waitlist = site?.mode === 'waitlist'   // nothing can be bagged, so the header offers the waitlist in the bag's place
  useEffect(() => { const f = () => { setHash(location.hash.slice(1)); window.scrollTo(0, 0) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  useEffect(() => { try { localStorage.setItem('bk.bag2', JSON.stringify(bag)) } catch { /* ignore */ } }, [bag])
  // one count per page shown, once we know whether this is a staff account (staff are not counted)
  useEffect(() => { if (me !== undefined) track(hash, { staff: isStaff(me) }) }, [hash, me === undefined])
  const ctx: Ctx = {
    bag, me, openBag: () => setDrawer(true), openWaitlist: () => setPop(true),
    setQty: (id, n) => { if (n > (bag[id] ?? 0)) track('week', { kind: 'bag_add', staff: isStaff(me) }); setBag(b => { const c = { ...b }; if (n > 0) c[id] = n; else delete c[id]; return c }) },
    clear: () => setBag({}),
    go: h => { setDrawer(false); location.hash = h },
  }
  const count = Object.values(bag).reduce((a, b) => a + b, 0)
  const route = hash.startsWith('order-') ? 'order' : hash.startsWith('unsubscribe-') ? 'unsubscribe' : hash.startsWith('starter') ? 'starter' : pages.has(hash) ? hash : (/\/waitinglist(\.html)?$/.test(location.pathname) ? 'waitinglist' : 'week')
  // the waitlist pop-up opens by itself once a visit, a few seconds after the home page shows, for anyone not on the list
  useEffect(() => {
    if (!waitlist || route !== 'week' || me === undefined || me?.emailOptIn || isStaff(me)) return
    try { if (sessionStorage.getItem('bk.pop')) return } catch { /* ignore */ }
    const t = setTimeout(() => setPop(true), 3500)
    return () => clearTimeout(t)
  }, [waitlist, route, me === undefined, me?.emailOptIn])
  const closePop = () => { setPop(false); try { sessionStorage.setItem('bk.pop', '1') } catch { /* ignore */ } }
  // Logan 2026-12-16: no This week link (the name goes home); the header is see-through, its links flush right
  // tab title, description and share-card text for the page being shown (lib/seo.ts)
  useEffect(() => { applyMeta(metaFor(route, hash)) }, [route, hash])
  const nav = [['starter', 'Baker’s Education'], ['story', 'Our kitchen'], ['account', me ? 'Your account' : 'Sign in']]
  return <App$.Provider value={ctx}>
    <header className={'top' + (route === 'week' ? ' over' : '')}><div className="wrap">
      {/* Logan 2026-12-18: the glowing name from over the picture moved up here, a little bigger, and the round mark beside it removed */}
      <a className="mark" href="#week">Brownstone Kitchen</a>
      <nav className="main" aria-label="Main">{nav.map(([h, t]) => <a key={h} href={'#' + h} aria-current={route === h ? 'page' : undefined}>{t}</a>)}
        {isStaff(me) && <a href="#kitchen" aria-current={route === 'kitchen' ? 'page' : undefined}>Kitchen</a>}
        {isStaff(me) && <a href="#waitinglist" aria-current={route === 'waitinglist' ? 'page' : undefined}>Waiting list</a>}</nav>
      {waitlist ? <a className="bagbtn" href={me?.emailOptIn ? '#account' : '#join'}
        onClick={e => { if (!me?.emailOptIn) { e.preventDefault(); setPop(true) } }}>{me?.emailOptIn ? 'On the waitlist' : 'Join the waitlist'}</a>
        : <button className="bagbtn" onClick={() => setDrawer(true)} aria-label={`Bag, ${count} items`}>Bag <b>{count}</b></button>}
    </div></header>
    <main>
      {route === 'week' && <Week />}
      {route === 'waitinglist' && <Suspense fallback={<div className="wrap page muted">Loading the list…</div>}><Waitinglist /></Suspense>}
      {route === 'bag' && <Bag />}
      {route === 'account' && <Account />}
      {route === 'join' && <Join />}
      {route === 'verified' && <Verified />}
      {route === 'unsubscribe' && <Unsubscribe token={hash.slice(12)} />}
      {route === 'order' && <OrderView code={hash.slice(6)} />}
      {route === 'archive' && <Archive />}
      {route === 'story' && <Story />}
      {route === 'starter' && <Starter path={hash.slice(8)} />}
      {route === 'allergies' && <Allergies />}
      {route === 'privacy' && <Privacy />}
      {route === 'terms' && <Terms />}
      {route === 'kitchen' && <Suspense fallback={<div className="wrap page muted">Loading the kitchen…</div>}><Kitchen /></Suspense>}
    </main>
    <footer><div className="wrap">
      {/* Logan 2026-12-18: "make all of this much much smaller" */}
      <div><span className="mark"><Logo size={44} className="foot" />Brownstone Kitchen</span><p>Sourdough, country breads and crackers from a Harlem kitchen. A fresh bake each week, picked up Friday to Monday.</p>
        <p className="small" style={{ opacity: .7 }}>The pickup address arrives with your confirmation.</p>
        <p className="small" style={{ opacity: .7 }}>A <a href="https://mentisveritas.com/" rel="noopener" style={{ display: 'inline', padding: 0, textDecoration: 'underline' }}>Mentis Veritas</a> product.</p></div>
      <div><a href="#week">What we have baking</a><a href="#archive">Past bakes</a><a href="#story">Our kitchen</a><a href="#starter">Baker’s Education</a></div>
      <div><a href="#account">{me ? 'Your orders' : 'Sign in'}</a>{isStaff(me) ? <a href="#kitchen">Kitchen</a> : <a href="#join">{waitlist ? 'Join the waitlist' : 'Join the list'}</a>}{isStaff(me) && <a href="#waitinglist">Waiting list</a>}</div>
    </div>
      {/* the fine print, kept small and out of the way (Logan 2026-12-18) */}
      <p className="wrap fineprint"><a href="#allergies">Allergies</a><a href="#privacy">Privacy</a><a href="#terms">Terms</a></p>
    </footer>
    {store.mode === 'demo' && <div className="demo">{showcase ? 'A first look at the shop. Ordering and accounts open with the first release.' : 'Preview: orders and accounts stay in this browser and nothing is charged. To see the kitchen side, sign in as kitchen@brownstone.test with the password bake-demo.'}</div>}
    {drawer && <BagDrawer onClose={() => setDrawer(false)} />}
    {pop && <WaitlistPop word={waitlist ? 'waitlist' : 'list'} onClose={closePop} />}
  </App$.Provider>
}
