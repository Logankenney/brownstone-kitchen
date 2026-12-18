import { useState } from 'react'
import { media } from '../content/media'
import { kitchenPhotos } from '../content/kitchen'
import { store } from '../lib/store'
import { useLive } from './ui'

/** Logan's own kitchen photos in a row, each with its line, in the order the work happens. */
export function KitchenStrip({ from = 0, max }: { from?: number, max?: number }) {
  return <ol className="counter">{kitchenPhotos.slice(from, max === undefined ? undefined : from + max).map(p => <li key={p.id}>
    <img src={p.src} alt={p.alt} loading="lazy" /><span>{p.caption}</span></li>)}</ol>
}

export function Story() {
  // Logan's own photo leads when there is one; the generated crumb photo is the fallback
  const lead = kitchenPhotos[kitchenPhotos.length - 1]   // the finished plate leads; the steps run below it
  const [src, setSrc] = useState(lead?.src ?? media.crumb.src)
  const [c] = useLive(() => store.content())
  return <div className="wrap page">
    <div className="story">
      <div className="ph"><img src={src} alt={src === lead?.src ? lead.alt : src === media.crumb.src ? media.crumb.alt : media.table.alt} onError={() => setSrc(media.table.src)} style={src === media.table.src ? { objectPosition: '4% 50%' } : undefined} /></div>
      <div>
        <h1>Our kitchen</h1>
        <div className="prose">{c?.story.map((t, i) => <p key={i}>{t}</p>)}</div>
        <p style={{ marginTop: 28, display: 'flex', gap: 10, flexWrap: 'wrap' }}><a className="btn" href="#week">See what we have baking</a><a className="btn ghost" href="#archive">Past bakes</a></p>
      </div>
    </div>
    {kitchenPhotos.length > 2 && <section className="band" aria-labelledby="counter">
      <h2 id="counter">From our counter</h2>
      <KitchenStrip max={kitchenPhotos.length - 1} />
    </section>}
  </div>
}
