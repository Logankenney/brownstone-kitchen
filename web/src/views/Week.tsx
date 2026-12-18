import { useEffect, useRef, useState } from 'react'
import { lake, type Film } from '../lib/lake'
import { street, streetFocus } from '../lib/street'
import { allowsDay, dayName, dayOf, dayWords } from '../lib/days'
import { Garland } from './ui'
import { BakeLine } from './BakeLine'
import { KitchenStrip } from './Story'
import { useApp } from '../App'
import { menuSections, keeps, keepsBySlug, unitWords } from '../content/seed'
import { media } from '../content/media'
import { clock, fmtDay, money, store } from '../lib/store'
import type { Product, Release, ReleaseItem } from '../lib/types'
import { ProductPic, Qty, Ticks, useLive } from './ui'
import { track } from '../lib/track'

/** The front of the page: Logan's own photo when there is one (media.front), otherwise the rendered Upper West Side
 *  street with its live layer (media.street), otherwise the painted lake film. Text sits over it. */
function Hero({ children }: { children: React.ReactNode }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const mode = media.front.src ? 'photo' : media.street.src ? 'street' : 'lake'
  useEffect(() => {
    if (!cv.current) return
    if (mode === 'street') { const phone = matchMedia('(max-width: 860px)'), f = street(cv.current, () => phone.matches ? streetFocus.phone : streetFocus.desktop); return () => f.stop() }
    if (mode === 'lake') { const f: Film = lake(cv.current); return () => f.stop() }
  }, [mode])
  return <section className="hero" aria-label="This week">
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
  const state = open ? `Ordering open until ${when(r.closesAt)}` : Date.now() < Date.parse(r.opensAt) ? `Ordering opens ${when(r.opensAt)}` : 'Ordering has closed for this bake'
  return <section className="welcome" aria-labelledby="this-week">
    <p className="kicker">This week’s bake</p>
    <h2 id="this-week">{r.title}</h2>
    {r.story && <p className="lede">{r.story}</p>}
    <ul className="facts-row">
      <li className={'state' + (open ? '' : ' off')}>{state}</li>
      <li>Pickup in Harlem, Friday to Monday</li>
      <li>Pay when you pick up</li>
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
  const size = p.unit === 'each' ? '' : unitWords[p.unit][0].toUpperCase() + unitWords[p.unit].slice(1) + '. '
  return <article className={'row' + (soon ? ' coming' : '')} id={'p-' + p.slug}>
    <ProductPic p={p} />
    <div className="what">
      <h3>{p.name}</h3>
      {when && <p className="when">{when}</p>}
      <p className="note">{p.description}</p>
      <div className="ingr"><div className="lbl">What goes in</div><ul>{p.ingredients.map(x => <li key={x}>{x}</li>)}</ul></div>
      <p className="small muted">{size}{keepsBySlug[p.slug] ?? keeps[p.category]}{p.allergens.length ? ` Contains ${p.allergens.join(', ')}.` : ''}</p>
    </div>
    <div className="buy">
      <div className="price">{money(it?.priceCents ?? p.priceCents)}{it && !soon && <small>Reserve up to {it.limitPerCustomer}</small>}</div>
      {buy}
    </div>
  </article>
}

/** The bake list as a menu: a heading and a line for each kind of thing, its items under it, a garland between sections. */
function Menu<T>({ rows, product, render, divider }: { rows: T[]; product: (x: T) => Product | undefined; render: (x: T, p: Product) => React.ReactNode; divider?: string }) {
  const groups = menuSections.map(s => ({ s, rows: rows.filter(x => product(x)?.category === s.category) })).filter(g => g.rows.length)
  return <>{groups.map((g, i) => <div className="menu" key={g.s.category}>
    {i > 0 && <Garland theme={divider} />}
    <header><h2>{g.s.title}</h2><p>{g.s.line}</p></header>
    {g.rows.map(x => render(x, product(x)!))}
  </div>)}</>
}

export function Week() {
  const { bag, setQty, openBag, me } = useApp()
  const [day, setDay] = useState<number | null>(null)
  const [, tick] = useState(0)
  useEffect(() => { const i = setInterval(() => tick(n => n + 1), 30_000); return () => clearInterval(i) }, [])
  const [data, err] = useLive(async () => ({ r: await store.currentRelease(), ps: await store.products(), c: await store.content() }))
  if (!data) return <div className="wrap page muted" role={err ? 'alert' : undefined}>{err ? `This week’s release didn’t load: ${err}. Refresh the page to try again.` : 'Loading this week’s release…'}</div>
  const { r, ps, c } = data

  if (c.mode === 'waitlist' || !r) {
    return <>
      <Hero>
        <h1><span>{c.mode === 'waitlist' ? 'The oven is warming up' : 'Between bakes'}</span>Bread, made slowly in Harlem</h1>
        <div className="facts">
          <span>{c.mode === 'waitlist' ? 'Sourdough, country breads and crackers, baked in small batches each week and picked up Friday to Monday. Join the list to hear the moment the first bake opens.'
            : 'The next bake is being planned. Join the list and we’ll write the day it opens.'}</span>
        </div>
        <div className="hero-go">{me?.emailOptIn ? <span className="state">You’re on the list</span> : <a className="btn warm" href="#join">Join the list</a>}
          <button className="btn ghost" onClick={toBake}>See what we bake</button></div>
      </Hero>
      <div className="wrap"><section className="items" id="bake" aria-label="What we bake">
        <Menu rows={ps} product={p => p} divider={c.divider} render={p => <ProductRow key={p.id} p={p} />} />
      </section></div>
    </>
  }

  const open = r.status === 'open' && Date.now() >= Date.parse(r.opensAt) && Date.now() < Date.parse(r.closesAt)
  const days = [...new Set(r.slots.map(s => dayOf(s.start)))]
  const shown = r.items.filter(it => day == null || allowsDay(it, day))
  const mine = r.items.filter(it => bag[it.id]), count = mine.reduce((n, it) => n + bag[it.id], 0), total = mine.reduce((n, it) => n + bag[it.id] * it.priceCents, 0)
  // the day's sourdough: any sourdough loaf that can be picked up that day
  const bread = (d: number) => r.items.some(it => it.stock > 0 && allowsDay(it, d) && ps.find(p => p.id === it.productId)?.category === 'sourdough')
  // a day's specials, under its button; a day-only item with none made is left off
  const only = (d: number) => r.items.filter(it => it.stock > 0 && it.pickupDays?.includes(d)).map(it => ps.find(p => p.id === it.productId)).filter((p): p is Product => !!p).sort((a, b) => a.sort - b.sort).map(p => p.name)
  return <>
    <Hero>
      {/* Logan 2026-12-16: over the picture, the name only (no release line, title, ordering state, pickup line, story or buttons) */}
      <h1>Brownstone Kitchen</h1>
    </Hero>
    <div className="wrap">
      <Welcome r={r} open={open} />
      {days.length > 1 && <div className="days" id="bake" role="group" aria-label="Show what you can pick up on">
        <span>When are you picking up?<small>Tap a day to see what’s baked for it.</small></span>
        {days.map(d => <button key={d} type="button" aria-pressed={day === d} onClick={() => setDay(day === d ? null : d)}>{dayName(d)}{bread(d) && <small>Sourdough</small>}{only(d).map(n => <small key={n}>{n}</small>)}</button>)}
      </div>}
      <section className="items" id={days.length > 1 ? undefined : 'bake'} aria-label="In this release">
        <Menu rows={shown} product={it => ps.find(x => x.id === it.productId)} divider={c.divider} render={(it, p) => {
          const left = it.stock - it.sold, q = bag[it.id] ?? 0
          // nothing made for it yet: listed so people know it is coming, with no rack and nothing to add to the bag
          if (!it.stock) return <ProductRow key={it.id} p={p} it={it} days={days} buy={<div className="soon"><b>Not on the rack yet</b>
            <span>{me?.emailOptIn ? 'You’re on the list, so you’ll hear the day it comes out of the oven.' : <><a href="#join">Join the list</a> to hear the day it comes out of the oven.</>}</span></div>} />
          return <ProductRow key={it.id} p={p} it={it} days={days} buy={<>
            <Ticks stock={it.stock} sold={it.sold} p={p} open={open} />
            {open && left > 0 && <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <Qty value={q} max={Math.min(it.limitPerCustomer, left)} label={p.name} onChange={n => setQty(it.id, n)} />
              {q > 0 && <button className="btn ghost" onClick={openBag}>View bag</button>}
            </div>}
            {open && left === 0 && <a className="small" href="#join" onClick={() => track('week', { kind: 'sold_out_tap' })}>Hear first when the next bake opens</a>}
          </>} /> }} />
      </section>
      <section className="band" aria-labelledby="how">
        <h2 id="how">How pickup works</h2>
        <ol className="steps">
          <li><b>Fill your bag</b>Choose your loaves and a pickup window before ordering closes. Each order holds {r.perOrderLimit} items.</li>
          <li><b>We bake for you</b>Dough is mixed for the orders in hand, so every loaf already has a home when it leaves the oven.</li>
          <li><b>Come say hello</b>Stop by during your window. {c.pickup} Pay at pickup, by card or cash.</li>
        </ol>
        <BakeLine />
        {r.slots.length > 0 && <ul className="sched" aria-label="Pickup windows">{days.map(d => <li key={d}><b>{dayName(d)}</b>
          {r.slots.filter(s => dayOf(s.start) === d).map(s => <span key={s.id}>{clock(s.start)} to {clock(s.end)}</span>)}</li>)}</ul>}
      </section>
      {c.story[0] && <section className="band hearth" aria-labelledby="slow">
        <h2 id="slow">Made the slow way</h2>
        <p className="prose">{c.story[0]}</p>
        <KitchenStrip max={3} />
        <a className="btn ghost" href="#story">Read about our kitchen</a>
      </section>}
    </div>
    {count > 0 && <div className="bagbar" role="status">
      <span><b>{plural(count, 'item')}</b> in your bag, {money(total)}</span>
      <button className="btn warm" onClick={openBag}>Choose a pickup time</button>
    </div>}
  </>
}
