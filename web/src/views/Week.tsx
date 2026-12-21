import { useEffect, useRef, useState } from 'react'
import { lake, type Film } from '../lib/lake'
import { showcase } from '../lib/showcase'
import { street, streetFocus } from '../lib/street'
import { allowsDay, dayName, dayOf, dayWords } from '../lib/days'
import { Garland } from './ui'
import { BakeLine } from './BakeLine'
import { KitchenStrip } from './Story'
import { useApp } from '../App'
import { menuSections, previewReleases, seedProducts } from '../content/seed'
import jarvis from '../content/jarvis-products.json'
import { media } from '../content/media'
import { clock, fmtDay, money, store } from '../lib/store'
import { isStaff } from '../lib/types'
import type { Product, Release, ReleaseItem } from '../lib/types'
import { ProductPic, Qty, Ticks, useLive } from './ui'
import { track } from '../lib/track'

/** The front of the page: Logan's own photo when there is one (media.front), otherwise the rendered Upper West Side
 *  street with its live layer (media.street), otherwise the painted lake film. Text sits over it. */
function Hero({ children, quiet }: { children: React.ReactNode, quiet?: boolean }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const mode = media.front.src ? 'photo' : media.street.src ? 'street' : 'lake'
  useEffect(() => {
    if (!cv.current) return
    if (mode === 'street') { const phone = matchMedia('(max-width: 860px)'), f = street(cv.current, () => phone.matches ? streetFocus.phone : streetFocus.desktop); return () => f.stop() }
    if (mode === 'lake') { const f: Film = lake(cv.current); return () => f.stop() }
  }, [mode])
  return <section className={'hero' + (quiet ? ' quiet' : '')} aria-label="This week">
    <div className={'film' + (mode === 'street' ? ' street' : '')}>
      {mode === 'photo' ? <img src={media.front.src} alt={media.front.alt} fetchPriority="high" />
        : mode === 'street' ? <div className="push">
          <img src={media.street.src} srcSet={media.street.small ? `${media.street.small} 1280w, ${media.street.src} 2560w` : undefined} sizes="100vw" alt={media.street.alt} fetchPriority="high" />
          <canvas ref={cv} aria-hidden="true" />
        </div>
        : <><canvas ref={cv} role="img" aria-label="A cabin bakery on a dock over a still lake in the pine woods. Its windows are lit, the baker is at the oven, loaves cool on the sill and smoke rises from the chimney." />
          {media.lakeVideo.src && <video src={media.lakeVideo.src} autoPlay muted loop playsInline aria-hidden="true" onError={e => (e.currentTarget.style.display = 'none')} />}</>}
    </div>
    <div className="wrap hero-in"><div className="release-head">{children}</div></div>
    {/* Logan 2026-12-20: a small, mostly see-through arrow at the bottom middle that says there is more below */}
    <button type="button" className="scroll-cue" aria-label="Scroll down"
      onClick={e => (e.currentTarget.closest('section')?.nextElementSibling as HTMLElement | null)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}>
      <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M5 9l7 7 7-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </button>
  </section>
}

/** Under the picture: this week's bake, whether ordering is open and until when, and the three things people ask first. */
function Welcome({ r, open, waitlist }: { r: Release; open: boolean; waitlist?: boolean }) {
  const when = (iso: string) => `${fmtDay(iso, { weekday: 'long' })} at ${clock(iso)}`
  const state = showcase || waitlist ? 'Ordering opens with the first release' : open ? `Ordering open until ${when(r.closesAt)}` : Date.now() < Date.parse(r.opensAt) ? `Ordering opens ${when(r.opensAt)}` : 'Ordering has closed for this bake'
  // Logan 2026-12-18 (screen recording): "i like this layout better as the main page". The heading, the three chips and
  // the day picker are back as they were on the look-around site; the waitlist moved into a pop-up (WaitlistPop).
  return <section className="welcome" aria-labelledby="this-week">
    <h2 id="this-week">This week’s bake</h2>
    {r.story && <p className="lede">{r.story}</p>}
    <ul className="facts-row">
      <li className={'state' + (open && !waitlist ? '' : ' off')}>{state}</li>
      <li>Pickup in Harlem, Friday to Monday</li>
      <li>Paid ahead, so pickup is quick</li>
    </ul>
  </section>
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
const toBake = () => document.getElementById('bake')?.scrollIntoView({ behavior: 'smooth' })

function ProductRow({ p, it, buy, days }: { p: Product; it?: ReleaseItem; buy?: React.ReactNode; days?: number[] }) {
  const soon = it?.stock === 0   // on the page, not yet on the rack
  // the days it can be picked up: this release's pickup days that suit the item, or the product's own days between releases
  // Only items made for particular days say so; everything else can be picked up any day, which the day picker already shows.
  const own = (it ?? p).pickupDays, on = own?.length ? (days?.length ? days.filter(d => allowsDay(it ?? p, d)) : own) : []
  const when = on.length ? `Baked for ${dayWords(on)} pickup` : null
  return <article className={'row' + (soon ? ' coming' : '')} id={'p-' + p.slug}>
    <ProductPic p={p} />
    <div className="what">
      <h3>{p.name}</h3>
      {when && <p className="when">{when}</p>}
      <p className="note">{p.description}</p>
    </div>
    <div className="buy">
      <div className="price">{money(it?.priceCents ?? p.priceCents)}</div>
      {buy}
    </div>
  </article>
}

/** The bake list as a menu: a heading and a line for each kind of thing, its items under it, a garland between sections. */
function Menu<T>({ rows, product, render, divider }: { rows: T[]; product: (x: T) => Product | undefined; render: (x: T, p: Product) => React.ReactNode; divider?: string }) {
  const groups = menuSections.map(s => ({ s, rows: rows.filter(x => product(x)?.category === s.category) })).filter(g => g.rows.length)
  return <>{groups.map((g, i) => <div className="menu" key={g.s.category}>
    {i > 0 && <Garland theme={divider} />}
    <header><h2>{g.s.title}</h2>{g.s.line && <p>{g.s.line}</p>}</header>
    {g.rows.map(x => render(x, product(x)!))}
  </div>)}</>
}

/** The bake shown while the site is in waitlist mode and no release exists yet: the sample first bake the look-around
 *  site showed, matched to the store's own products by slug. Logan 2026-12-18: "make sure the product prices and counts
 *  come from the Jarvis Database": each price and each rack count is the Jarvis business plan's price and planned units
 *  per weekly release (content/jarvis-products.json, written by scripts/jarvis-products.mjs). Items the sample lists as
 *  not on the rack yet stay at none made. */
function sampleBake(ps: Product[]): Release | null {
  const r = previewReleases().find(x => x.status === 'open')
  if (!r) return null
  const items = r.items.flatMap(it => {
    const slug = seedProducts.find(x => x.id === it.productId)?.slug, p = ps.find(x => x.slug === slug && x.active !== false)
    const j = slug ? (jarvis.products as Record<string, { priceCents: number; plannedUnits: number }>)[slug] : undefined
    return p ? [{ ...it, productId: p.id, priceCents: j?.priceCents ?? p.priceCents, stock: it.stock > 0 ? j?.plannedUnits ?? it.stock : 0, sold: 0 }] : []
  })
  // the line under the heading names pasta, sauce and pickles only when they are on the page (not in the apartment phase)
  const licensed = items.some(it => ps.find(x => x.id === it.productId)?.needsLicensedKitchen)
  return items.length ? { ...r, items, story: licensed ? r.story : 'Country sourdough and olive oil focaccia from the Brownstone Kitchen.' } : null
}

export function Week() {
  const { bag, setQty, openBag, openWaitlist, me } = useApp()
  const [day, setDay] = useState<number | null>(null)
  const [, tick] = useState(0)
  useEffect(() => { const i = setInterval(() => tick(n => n + 1), 30_000); return () => clearInterval(i) }, [])
  const [data, err] = useLive(async () => ({ r: await store.currentRelease(), ps: await store.products(), c: await store.content() }))
  // Logan 2026-12-18: "add a pre-order function to the waitlist": a signed-in member's + and − set aside items for the
  // first bake (bk_preorders). Nothing is paid or taken off the rack; they confirm it as an order when the bake opens.
  const [pre] = useLive(() => store.myPreorder(), [me?.id])
  const [preErr, setPreErr] = useState('')
  const setPre = async (productId: string, n: number) => { setPreErr(''); try { await store.setPreorder(productId, n) } catch (x: any) { setPreErr(x.message) } }
  if (!data) return <div className="wrap page muted" role={err ? 'alert' : undefined}>{err ? `This week’s release didn’t load: ${err}. Refresh the page to try again.` : 'Loading this week’s release…'}</div>
  const { ps, c } = data
  // waitlist mode: the same page as an open bake, but tapping + (or Join the list) opens the waitlist pop-up instead of
  // filling a bag. Staff can still bag and order, as the store allows them to.
  const waitlist = c.mode === 'waitlist' && !isStaff(me)
  const r = data.r ?? (c.mode === 'waitlist' ? sampleBake(ps) : null)

  if (!r) {
    // between bakes on the real store: the list sign-up in place, then what we bake
    return <>
      <Hero quiet><h1 className="vh">Brownstone Kitchen</h1></Hero>
      <div className="wrap">
        <section className="waitlist" id="waitlist" aria-labelledby="waitlist-h">
          <div>
            <h2 id="waitlist-h">Between bakes</h2>
            <p className="lede">The next bake is being planned. Join the list and we’ll write the day it opens.</p>
          </div>
          <div><button className="btn warm" onClick={openWaitlist}>Join the list</button></div>
        </section>
        <section className="items" id="bake" aria-labelledby="baking-h">
          <h2 className="baking" id="baking-h">What we bake</h2>
          <Menu rows={ps} product={p => p} divider={c.divider} render={p => <ProductRow key={p.id} p={p} />} />
        </section>
      </div>
    </>
  }

  const open = waitlist || (r.status === 'open' && Date.now() >= Date.parse(r.opensAt) && Date.now() < Date.parse(r.closesAt))
  const days = [...new Set(r.slots.map(s => dayOf(s.start)))]
  const shown = r.items.filter(it => day == null || allowsDay(it, day))
  const mine = waitlist ? [] : r.items.filter(it => bag[it.id]), count = mine.reduce((n, it) => n + bag[it.id], 0), total = mine.reduce((n, it) => n + bag[it.id] * it.priceCents, 0)
  // the day's sourdough: any sourdough loaf that can be picked up that day
  const bread = (d: number) => r.items.some(it => it.stock > 0 && allowsDay(it, d) && ps.find(p => p.id === it.productId)?.category === 'sourdough')
  // a day's specials, under its button; a day-only item with none made is left off
  const only = (d: number) => r.items.filter(it => it.stock > 0 && it.pickupDays?.includes(d)).map(it => ps.find(p => p.id === it.productId)).filter((p): p is Product => !!p).sort((a, b) => a.sort - b.sort).map(p => p.name)
  const preLines = waitlist ? r.items.filter(it => pre?.[it.productId]) : []
  const preCount = preLines.reduce((n, it) => n + (pre?.[it.productId] ?? 0), 0), preTotal = preLines.reduce((t, it) => t + (pre?.[it.productId] ?? 0) * it.priceCents, 0)
  const joinLink = (text: string) => <a href="#join" onClick={e => { e.preventDefault(); openWaitlist() }}>{text}</a>
  return <>
    <Hero quiet>
      {/* Logan 2026-12-16: over the picture, the name only; 2026-12-18 the name moved up into the header, so nothing shows
          over the picture and the page heading is kept for screen readers only */}
      <h1 className="vh">Brownstone Kitchen</h1>
    </Hero>
    <div className="wrap">
      <Welcome r={r} open={open} waitlist={waitlist} />
      {days.length > 1 && <div className="days" id="bake" role="group" aria-label="Show what you can pick up on">
        <span>When are you picking up?<small>Tap a day to see what’s baked for it.</small></span>
        {days.map(d => <button key={d} type="button" aria-pressed={day === d} onClick={() => setDay(day === d ? null : d)}>{dayName(d)}{bread(d) && <small>Sourdough</small>}{only(d).map(n => <small key={n}>{n}</small>)}</button>)}
      </div>}
      <section className="items" id={days.length > 1 ? undefined : 'bake'} aria-label="In this release">
        <Menu rows={shown} product={it => ps.find(x => x.id === it.productId)} divider={c.divider} render={(it, p) => {
          const left = it.stock - it.sold, q = waitlist ? pre?.[it.productId] ?? 0 : bag[it.id] ?? 0
          // nothing made for it yet: listed so people know it is coming, with no rack and nothing to add to the bag
          if (!it.stock) return <ProductRow key={it.id} p={p} it={it} days={days} buy={<div className="soon"><b>Not on the rack yet</b>
            <span>{me?.emailOptIn ? 'You’re on the list, so you’ll hear the day it comes out of the oven.' : <>{joinLink('Join the list')} to hear the day it comes out of the oven.</>}</span></div>} />
          return <ProductRow key={it.id} p={p} it={it} days={days} buy={<>
            <Ticks stock={it.stock} sold={it.sold} p={p} open={open} />
            {open && left > 0 && <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <Qty value={q} max={it.priceCents === 0 ? Math.min(1, left) : left} label={p.name} onChange={n => !waitlist ? setQty(it.id, n) : me ? setPre(it.productId, n) : openWaitlist()} />
              {waitlist && q > 0 && <span className="small preon">Pre-ordered</span>}
              {q > 0 && !waitlist && <button className="btn ghost" onClick={openBag}>View bag</button>}
            </div>}
            {open && left === 0 && <a className="small" href="#join" onClick={() => track('week', { kind: 'sold_out_tap' })}>Hear first when the next bake opens</a>}
          </>} /> }} />
      </section>
      <section className="band" aria-labelledby="how">
        <h2 id="how">How pickup works</h2>
        <ol className="steps">
          <li><b>Fill your bag</b>Choose your loaves and a pickup window before ordering closes.</li>
          <li><b>We bake for you</b>Dough is mixed for the orders in hand, so every loaf already has a home when it leaves the oven.</li>
          <li><b>Come say hello</b>Stop by during your window. {c.pickup} Everything is paid ahead, so you just collect your bag.</li>
        </ol>
        <BakeLine />
        {r.slots.length > 0 && <ul className="sched" aria-label="Pickup windows">{days.map(d => <li key={d}><b>{dayName(d)}</b>
          {r.slots.filter(s => dayOf(s.start) === d).map(s => <span key={s.id}>{clock(s.start)} to {clock(s.end)}</span>)}</li>)}</ul>}
      </section>
      {c.story[0] && <section className="band hearth" aria-labelledby="slow">
        <h2 id="slow">Made the slow way</h2>
        <p className="prose">{c.story[0]}</p>
        <KitchenStrip max={6} />   {/* Logan 2026-12-17: "make this at least 6 pictures" */}
        <a className="btn ghost" href="#story">Read about our kitchen</a>
      </section>}
    </div>
    {waitlist && me && (preCount > 0 || preErr) && <div className="bagbar pre" role="status">
      {preErr ? <span className="err">{preErr}</span> : <span><b>Your pre-order: {plural(preCount, 'item')}</b>, {money(preTotal)}. Saved for the first bake. When it opens you confirm it and pay, and it’s yours. Setting a pre-order also adds you to the waitlist email.</span>}
    </div>}
    {count > 0 && <div className="bagbar" role="status">
      <span><b>{plural(count, 'item')}</b> in your bag, {money(total)}</span>
      <button className="btn warm" onClick={openBag}>Choose a pickup time</button>
    </div>}
  </>
}
