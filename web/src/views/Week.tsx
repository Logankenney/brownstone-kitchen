import { useEffect, useRef, useState } from 'react'
import { lake, type Film } from '../lib/lake'
import { street, streetFocus } from '../lib/street'
import { allowsDay, dayName, dayOf, dayWords, listWords } from '../lib/days'
import { Garland } from './ui'
import { useApp } from '../App'
import { keeps, keepsBySlug, unitWords } from '../content/seed'
import { media } from '../content/media'
import { fmtDay, fmtTime, money, slotLabel, store } from '../lib/store'
import type { Product, ReleaseItem } from '../lib/types'
import { ProductPic, Qty, Ticks, useLive } from './ui'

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

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
/** "1 day 14 hours", "5 hours 12 minutes", "12 minutes" */
function until(iso: string) {
  const m = Math.max(0, Math.round((Date.parse(iso) - Date.now()) / 60000)), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60)
  return d ? `${plural(d, 'day')} ${plural(h, 'hour')}` : h ? `${plural(h, 'hour')} ${plural(m % 60, 'minute')}` : plural(m, 'minute')
}
const toBake = () => document.getElementById('bake')?.scrollIntoView({ behavior: 'smooth' })

function ProductRow({ p, it, buy, divider, days }: { p: Product; it?: ReleaseItem; buy?: React.ReactNode; divider?: string; days?: number[] }) {
  const soon = it?.stock === 0   // on the page, not yet on the rack
  // the days it can be picked up: this release's pickup days that suit the item, or the product's own days between releases
  const own = (it ?? p).pickupDays, on = days?.length ? days.filter(d => allowsDay(it ?? p, d)) : own ?? []
  const when = on.length ? `Pick up ${dayWords(on)}${own?.length && on.length === 1 ? ' only' : ''}` : null
  return <><article className={'row' + (soon ? ' coming' : '')} id={'p-' + p.slug}>
    <ProductPic p={p} />
    <div>
      <h2>{p.name}</h2>
      {when && <p className="when">{when}</p>}
      <p className="note">{p.description}</p>
      <div className="ingr"><div className="lbl">{p.ingredients.length} ingredients, and that’s all</div><ul>{p.ingredients.map(x => <li key={x}>{x}</li>)}</ul></div>
      <p className="small muted">{unitWords[p.unit]}. {keepsBySlug[p.slug] ?? keeps[p.category]}{p.allergens.length ? ` Contains ${p.allergens.join(', ')}.` : ''}</p>
    </div>
    <div className="buy">
      <div className="price">{money(it?.priceCents ?? p.priceCents)}{it && !soon && <small>up to {it.limitPerCustomer} per person</small>}</div>
      {buy}
    </div>
  </article><Garland theme={divider} /></>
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
        <h1><span>{c.mode === 'waitlist' ? 'Opening soon' : 'Between releases'}</span>Bread, made slowly in Harlem</h1>
        <div className="facts">
          <span>{c.mode === 'waitlist' ? 'Sourdough and crackers in small weekly releases, picked up Friday through Monday. Join the list and we’ll email you when the first release opens.'
            : 'The next release is being planned. Join the list and we’ll email you when it opens.'}</span>
        </div>
        <div className="hero-go">{me?.emailOptIn ? <span className="state">You’re on the list</span> : <a className="btn warm" href="#join">Join the list</a>}
          <button className="btn ghost" onClick={toBake}>See what we bake</button></div>
      </Hero>
      <div className="wrap"><section className="items" id="bake" aria-label="What we bake">
        {ps.map(p => <ProductRow key={p.id} p={p} divider={c.divider} />)}
      </section></div>
    </>
  }

  const open = r.status === 'open' && Date.now() >= Date.parse(r.opensAt) && Date.now() < Date.parse(r.closesAt)
  const days = [...new Set(r.slots.map(s => dayOf(s.start)))]
  const shown = r.items.filter(it => day == null || allowsDay(it, day))
  const mine = r.items.filter(it => bag[it.id]), count = mine.reduce((n, it) => n + bag[it.id], 0), total = mine.reduce((n, it) => n + bag[it.id] * it.priceCents, 0)
  // the day's sourdough: any sourdough loaf that can be picked up that day
  const bread = (d: number) => r.items.some(it => it.stock > 0 && allowsDay(it, d) && ps.find(p => p.id === it.productId)?.category === 'sourdough')
  const only = (d: number) => r.items.filter(it => it.pickupDays?.includes(d)).map(it => ps.find(p => p.id === it.productId)).filter((p): p is Product => !!p).sort((a, b) => a.sort - b.sort).map(p => p.name)
  return <>
    <Hero>
      <h1><span>Release {r.number}, week of {fmtDay(r.weekOf + 'T12:00:00Z', { month: 'long', day: 'numeric' })}</span>{r.title}</h1>
      <div className="facts">
        <span className={'state' + (open ? '' : ' off')}>{open ? `Ordering open until ${fmtTime(r.closesAt)}` : r.status === 'scheduled' || Date.now() < Date.parse(r.opensAt) ? `Ordering opens ${fmtTime(r.opensAt)}` : 'Ordering closed'}
          {open && <small>{until(r.closesAt)} left</small>}</span>
        {days.length > 0 && <span>Pickup {listWords(days.map(dayName))} in Harlem</span>}
        {r.story && <span className="muted">{r.story}</span>}
      </div>
      <div className="hero-go"><button className="btn warm" onClick={toBake}>See this week’s bake</button><a className="btn ghost" href="#story">Our kitchen</a></div>
    </Hero>
    <div className="wrap">
      {days.length > 1 && <div className="days" id="bake" role="group" aria-label="Show what you can pick up on">
        <span>Picking up on</span>
        {days.map(d => <button key={d} type="button" aria-pressed={day === d} onClick={() => setDay(day === d ? null : d)}>{dayName(d)}{bread(d) && <small>Sourdough</small>}{only(d).map(n => <small key={n}>{n}</small>)}</button>)}
      </div>}
      <section className="items" id={days.length > 1 ? undefined : 'bake'} aria-label="In this release">
        {shown.map(it => { const p = ps.find(x => x.id === it.productId); if (!p) return null
          const left = it.stock - it.sold, q = bag[it.id] ?? 0
          // nothing made for it yet: listed so people know it is coming, with no rack and nothing to add to the bag
          if (!it.stock) return <ProductRow key={it.id} p={p} it={it} days={days} divider={c.divider} buy={<div className="soon"><b>Not on the rack yet</b>
            <span>{me?.emailOptIn ? 'You’re on the list, so you’ll hear the day it comes out of the oven.' : <><a href="#join">Join the list</a> and we’ll tell you the day it comes out of the oven.</>}</span></div>} />
          return <ProductRow key={it.id} p={p} it={it} days={days} divider={c.divider} buy={<>
            <Ticks stock={it.stock} sold={it.sold} p={p} open={open} />
            {open && left > 0 && <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <Qty value={q} max={Math.min(it.limitPerCustomer, left)} label={p.name} onChange={n => setQty(it.id, n)} />
              {q > 0 && <button className="btn ghost" onClick={openBag}>View bag</button>}
            </div>}
          </>} /> })}
      </section>
      <section className="band" aria-labelledby="how">
        <h2 id="how">How pickup works</h2>
        <ol className="steps">
          <li><b>Reserve</b>Choose what you want and a pickup time before ordering closes. Up to {r.perOrderLimit} items an order.</li>
          <li><b>We bake</b>Everything is made for the orders we have, so nothing is wasted.</li>
          <li><b>Pick up</b>{r.slots.length ? `Come by in your window: ${r.slots.map(slotLabel).join('; ')}.` : 'Come by in your window.'} {c.pickup} Pay when you pick up.</li>
        </ol>
      </section>
      {c.story[0] && <section className="band hearth" aria-labelledby="slow">
        <h2 id="slow">Made the slow way</h2>
        <p className="prose">{c.story[0]}</p>
        <a className="btn ghost" href="#story">Read about our kitchen</a>
      </section>}
    </div>
    {count > 0 && <div className="bagbar" role="status">
      <span><b>{plural(count, 'item')}</b> in your bag, {money(total)}</span>
      <button className="btn warm" onClick={openBag}>Review and choose pickup</button>
    </div>}
  </>
}
