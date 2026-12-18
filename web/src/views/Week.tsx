import { ListCard } from './Account'
import { useEffect, useRef, useState } from 'react'
import { lake, type Film } from '../lib/lake'
import { showcase } from '../lib/showcase'
import { street, streetFocus } from '../lib/street'
import { dayName, dayOf } from '../lib/days'
import { Garland } from './ui'
import { BakeLine } from './BakeLine'
import { KitchenStrip } from './Story'
import { useApp } from '../App'
import { menuSections } from '../content/seed'
import { media } from '../content/media'
import { clock, fmtDay, money, store } from '../lib/store'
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
  </section>
}

/** Under the picture: this week's bake, whether ordering is open and until when, and the three things people ask first. */
function Welcome({ r, open }: { r: Release; open: boolean }) {
  const when = (iso: string) => `${fmtDay(iso, { weekday: 'long' })} at ${clock(iso)}`
  const state = showcase ? 'Ordering opens with the first release' : open ? `Ordering open until ${when(r.closesAt)}` : Date.now() < Date.parse(r.opensAt) ? `Ordering opens ${when(r.opensAt)}` : 'Ordering has closed for this bake'
  return <section className="welcome" aria-labelledby="this-week">
    {/* Logan 2026-12-18: "change this to What we have baking" */}
    <h2 id="this-week">What we have baking</h2>
    {r.story && <p className="lede">{r.story}</p>}
    {/* Logan 2026-12-18: "remove this" on the three chips that sat here (ordering state, pickup, paid ahead). The ordering
        state stays as one plain line once a release exists, since it is the only place the closing time is said. */}
    {!showcase && <p className={'state-line' + (open ? '' : ' off')}>{state}</p>}
  </section>
}

/** "Friday to Monday" for a run of three or more pickup days, "Friday and Saturday", "Sunday only". */
function pickupWords(days: number[]) {
  const order = [5, 6, 0, 1, 2, 3, 4], on = order.filter(d => days.includes(d)), at = on.map(d => order.indexOf(d))
  if (!on.length) return ''
  if (on.length === 1) return dayName(on[0]) + ' only'
  const run = at.every((x, i) => i === 0 || x === at[i - 1] + 1)
  return run && on.length > 2 ? `${dayName(on[0])} to ${dayName(on[on.length - 1])}` : on.map(dayName).join(on.length === 2 ? ' and ' : ', ')
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
const toBake = () => document.getElementById('bake')?.scrollIntoView({ behavior: 'smooth' })

function ProductRow({ p, it, buy, days }: { p: Product; it?: ReleaseItem; buy?: React.ReactNode; days?: number[] }) {
  const soon = it?.stock === 0   // on the page, not yet on the rack
  // Logan 2026-12-18: the day picker above the list is gone; each item says its own pickup days beside its name instead.
  // With a release: that release's pickup days that suit the item. Between releases: the product's own days, or Friday to Monday.
  const own = (it ?? p).pickupDays, all = days?.length ? days : [5, 6, 0, 1]
  const when = pickupWords(own?.length ? all.filter(d => own.includes(d)).length ? all.filter(d => own.includes(d)) : own : all)
  return <article className={'row' + (soon ? ' coming' : '')} id={'p-' + p.slug}>
    <ProductPic p={p} />
    <div className="what">
      <div className="name"><h3>{p.name}</h3>{when && <span className="pickup"><span className="vh">Pick up </span>{when}</span>}</div>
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

export function Week() {
  const { bag, setQty, openBag, me } = useApp()
  const [, tick] = useState(0)
  useEffect(() => { const i = setInterval(() => tick(n => n + 1), 30_000); return () => clearInterval(i) }, [])
  const [data, err] = useLive(async () => ({ r: await store.currentRelease(), ps: await store.products(), c: await store.content() }))
  if (!data) return <div className="wrap page muted" role={err ? 'alert' : undefined}>{err ? `This week’s release didn’t load: ${err}. Refresh the page to try again.` : 'Loading this week’s release…'}</div>
  const { r, ps, c } = data

  if (c.mode === 'waitlist' || !r) {
    // Logan 2026-12-18: "allow them to sign up but do not make the add to bag button active", then "add a waitlist header
    // and build out the function". Nothing sits over the picture (his 2026-12-16 call); the waitlist is the first thing
    // under it, with the join form in place, and every item shows its Add to bag button switched off.
    const word = c.mode === 'waitlist' ? 'waitlist' : 'list'
    return <>
      <Hero quiet><h1 className="vh">Brownstone Kitchen</h1></Hero>
      <div className="wrap">
        <section className="waitlist" id="waitlist" aria-labelledby="waitlist-h">
          <div>
            <h2 id="waitlist-h">{c.mode === 'waitlist' ? 'Join the waitlist' : 'Between bakes'}</h2>
            <p className="lede">{c.mode === 'waitlist'
              ? 'The oven is warming up. Sourdough, country breads and crackers, baked in small batches in Harlem and picked up Friday to Monday. Each bake is small, so the waitlist hears first.'
              : 'The next bake is being planned. Join the list and we’ll write the day it opens.'}</p>
            <ol className="next">
              <li><b>Join</b>Your name, an email and a password. That’s your account for ordering later too.</li>
              <li><b>One email</b>The day the {c.mode === 'waitlist' ? 'first' : 'next'} bake opens, with what’s in it and the pickup times.</li>
              <li><b>Fill your bag</b>Order from the bake below while it’s open, then pick up in Harlem.</li>
            </ol>
          </div>
          <ListCard word={word} />
        </section>
        <section className="items" id="bake" aria-labelledby="baking-h">
          <h2 className="baking" id="baking-h">What we have baking</h2>
          <Menu rows={ps} product={p => p} divider={c.divider} render={p => <ProductRow key={p.id} p={p} buy={<div className="closed">
            <button className="btn" disabled aria-describedby={'closed-' + p.slug}>Add to bag</button>
            <span id={'closed-' + p.slug}>Opens with the {c.mode === 'waitlist' ? 'first' : 'next'} bake</span></div>} />} />
        </section>
      </div>
    </>
  }

  const open = r.status === 'open' && Date.now() >= Date.parse(r.opensAt) && Date.now() < Date.parse(r.closesAt)
  const days = [...new Set(r.slots.map(s => dayOf(s.start)))]
  const mine = r.items.filter(it => bag[it.id]), count = mine.reduce((n, it) => n + bag[it.id], 0), total = mine.reduce((n, it) => n + bag[it.id] * it.priceCents, 0)
  return <>
    <Hero quiet>
      {/* Logan 2026-12-16: over the picture, the name only; 2026-12-18 the name moved up into the header, so nothing shows
          over the picture and the page heading is kept for screen readers only */}
      <h1 className="vh">Brownstone Kitchen</h1>
    </Hero>
    <div className="wrap">
      <Welcome r={r} open={open} />
      <section className="items" id="bake" aria-label="In this release">
        <Menu rows={r.items} product={it => ps.find(x => x.id === it.productId)} divider={c.divider} render={(it, p) => {
          const left = it.stock - it.sold, q = bag[it.id] ?? 0
          // nothing made for it yet: listed so people know it is coming, with no rack and nothing to add to the bag
          if (!it.stock) return <ProductRow key={it.id} p={p} it={it} days={days} buy={<div className="soon"><b>Not on the rack yet</b>
            <span>{me?.emailOptIn ? 'You’re on the list, so you’ll hear the day it comes out of the oven.' : <><a href="#join">Join the list</a> to hear the day it comes out of the oven.</>}</span></div>} />
          return <ProductRow key={it.id} p={p} it={it} days={days} buy={<>
            <Ticks stock={it.stock} sold={it.sold} p={p} open={open} />
            {open && left > 0 && <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <Qty value={q} max={it.priceCents === 0 ? Math.min(1, left) : left} label={p.name} onChange={n => setQty(it.id, n)} />
              {q > 0 && <button className="btn ghost" onClick={openBag}>View bag</button>}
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
    {count > 0 && <div className="bagbar" role="status">
      <span><b>{plural(count, 'item')}</b> in your bag, {money(total)}</span>
      <button className="btn warm" onClick={openBag}>Choose a pickup time</button>
    </div>}
  </>
}
