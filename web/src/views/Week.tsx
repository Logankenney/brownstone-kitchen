import { useEffect, useRef } from 'react'
import { useApp } from '../App'
import { keeps, unitWords } from '../content/seed'
import { media } from '../content/media'
import { fmtDay, fmtTime, money, slotLabel, store } from '../lib/store'
import type { Product, ReleaseItem } from '../lib/types'
import { ProductPic, Qty, Ticks, useLive } from './ui'
import { track } from '../lib/track'

function Hero({ children }: { children: React.ReactNode }) {
  const vid = useRef<HTMLVideoElement>(null)
  useEffect(() => { if (matchMedia('(prefers-reduced-motion: reduce)').matches) vid.current?.pause() }, [])
  return <section className="hero" aria-label="This week">
    <div className="wrap hero-grid">
      <div className="frame">
        <img src={media.table.src} alt={media.table.alt} />
        {media.tableVideo.src && <video ref={vid} src={media.tableVideo.src} poster={media.table.src} autoPlay muted loop playsInline aria-hidden="true"
          onError={e => (e.currentTarget.style.display = 'none')} />}
      </div>
      <div className="release-head">{children}</div>
    </div>
  </section>
}

function ProductRow({ p, it, buy }: { p: Product; it?: ReleaseItem; buy?: React.ReactNode }) {
  return <article className="row" id={'p-' + p.slug}>
    <ProductPic p={p} />
    <div>
      <h2>{p.name}</h2>
      <p className="note">{p.description}</p>
      <div className="ingr"><span className="n" aria-hidden="true">{p.ingredients.length}</span>
        <div><div className="lbl">{p.ingredients.length} ingredients, and that’s all</div><ul>{p.ingredients.map(x => <li key={x}>{x}</li>)}</ul></div></div>
      <p className="small muted">{unitWords[p.unit]}. {keeps[p.category]}{p.allergens.length ? ` Contains ${p.allergens.join(', ')}.` : ''}</p>
    </div>
    <div className="buy">
      <div className="price">{money(it?.priceCents ?? p.priceCents)}{it && <small>up to {it.limitPerCustomer} per person</small>}</div>
      {buy}
    </div>
  </article>
}

export function Week() {
  const { bag, setQty, openBag, me } = useApp()
  const [data, err] = useLive(async () => ({ r: await store.currentRelease(), ps: await store.products(), c: await store.content() }))
  if (!data) return <div className="wrap page muted" role={err ? 'alert' : undefined}>{err ? `This week’s release didn’t load: ${err}. Refresh the page to try again.` : 'Loading this week’s release…'}</div>
  const { r, ps, c } = data

  if (c.mode === 'waitlist' || !r) {
    return <>
      <Hero>
        <h1><span>{c.mode === 'waitlist' ? 'Opening soon' : 'Between releases'}</span>Bread, made slowly in Harlem</h1>
        <div className="facts">
          <span>{c.mode === 'waitlist' ? 'Sourdough and crackers in small weekly releases, picked up on Friday or Saturday. Join the list and we’ll email you when the first release opens.'
            : 'The next release is being planned. Join the list and we’ll email you when it opens.'}</span>
          {me?.emailOptIn ? <span className="state">You’re on the list</span> : <a className="btn" href="#join">Join the list</a>}
        </div>
      </Hero>
      <div className="wrap"><section className="items" aria-label="What we bake">
        {ps.map(p => <ProductRow key={p.id} p={p} />)}
      </section></div>
    </>
  }

  const open = r.status === 'open' && Date.now() >= Date.parse(r.opensAt) && Date.now() < Date.parse(r.closesAt)
  const days = [...new Set(r.slots.map(s => fmtDay(s.start, { weekday: 'long' })))]
  return <>
    <Hero>
      <h1><span>Release {r.number}, week of {fmtDay(r.weekOf + 'T12:00:00Z', { month: 'long', day: 'numeric' })}</span>{r.title}</h1>
      <div className="facts">
        <span className={'state' + (open ? '' : ' off')}>{open ? `Ordering open until ${fmtTime(r.closesAt)}` : r.status === 'scheduled' || Date.now() < Date.parse(r.opensAt) ? `Ordering opens ${fmtTime(r.opensAt)}` : 'Ordering closed'}</span>
        {days.length > 0 && <span>Pickup {days.join(' or ')} in Harlem</span>}
        {r.story && <span className="muted">{r.story}</span>}
      </div>
    </Hero>
    <div className="wrap">
      <section className="items" aria-label="In this release">
        {r.items.map(it => { const p = ps.find(x => x.id === it.productId); if (!p) return null
          const left = it.stock - it.sold, q = bag[it.id] ?? 0
          return <ProductRow key={it.id} p={p} it={it} buy={<>
            <Ticks stock={it.stock} sold={it.sold} />
            {open && left > 0 && <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <Qty value={q} max={Math.min(it.limitPerCustomer, left)} label={p.name} onChange={n => setQty(it.id, n)} />
              {q > 0 && <button className="btn ghost" onClick={openBag}>View bag</button>}
            </div>}
            {open && left === 0 && <a className="small" href="#join" onClick={() => track('week', { kind: 'sold_out_tap' })}>Gone this week. Get the next release email</a>}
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
    </div>
  </>
}
