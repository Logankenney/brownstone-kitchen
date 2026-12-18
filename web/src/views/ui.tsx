import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { media } from '../content/media'
import type { Product } from '../lib/types'
import { cropFor, mediaUrl, store } from '../lib/store'
import { defaultDivider, dividerRenamed, dividerThemes, Mini } from '../content/dividers'
import { RackBoard, RackCrumbs, RackDefs, RackItem, rackKindFor } from '../content/rack'

const ASPECT = 1280 / 542   // the flat-lay photo
const BOX = 4 / 5           // product frame

type ShapeKey = 'boule' | 'batard' | 'slab' | 'crackers' | 'pasta' | 'jar' | 'pizza' | 'pinwheel' | 'bag'
const shapeFor = (p: Product): ShapeKey => p.unit === 'jar' ? 'jar' : /pizza/.test(p.slug) ? 'pizza' : /pinwheel/.test(p.slug) ? 'pinwheel' : p.category === 'pantry' ? 'bag' : p.category === 'crackers' ? 'crackers' : p.category === 'pasta' ? 'pasta' : p.category === 'pickles' ? 'jar'
  : p.category === 'artisan' ? 'slab' : /rye|seed|grain/.test(p.slug) ? 'batard' : 'boule'
const SWIRL = Array.from({ length: 71 }, (_, i) => { const a = i / 20 * 2 * Math.PI, q = 58 * i / 70; return `${i ? 'L' : 'M'}${(100 + q * Math.cos(a)).toFixed(1)} ${(125 + q * Math.sin(a)).toFixed(1)}` }).join('')

/** The product's own photo if the kitchen uploaded one, else its rendered picture (scripts/product-render.py), else its crop
 *  of the generated flat lay, else a line drawing. Logan 2026-12-16: each picture shows the one product alone. */
export function ProductPic({ p }: { p: Product }) {
  const [failed, setFailed] = useState(false)
  const own = mediaUrl(p), crop = cropFor(p)
  // No real photo, no picture: the menu reads better without a stand-in (Logan 2026-12-16 turned down both the 3D renders
  // and the flat-lay crops and drawings). A photo uploaded in the Kitchen page's Products tab shows here straight away.
  if (failed || (!own && crop == null)) return null
  if (own) return <div className="pic"><img src={own} alt={p.name} loading="lazy" onError={() => setFailed(true)} /></div>
  const x = Math.min(1, Math.max(0, (crop! * ASPECT - BOX / 2) / (ASPECT - BOX)))
  return <div className="pic"><img src={media.table.src} alt={p.name} loading="lazy" onError={() => setFailed(true)}
    style={{ objectPosition: `${(x * 100).toFixed(1)}% 50%` }} /></div>
}
export function Shape({ shape }: { shape: ShapeKey }) {
  const s = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const }
  const body: Record<ShapeKey, ReactNode> = {
    boule: <><circle cx="100" cy="125" r="62" {...s} /><path d="M80 82c18 20 22 62 10 92" {...s} /></>,
    batard: <><ellipse cx="100" cy="125" rx="40" ry="80" {...s} /><path d="M95 60c14 30 14 100 0 130" {...s} /></>,
    slab: <><rect x="45" y="70" width="110" height="110" rx="16" {...s} />{[[75, 100], [110, 95], [90, 130], [125, 140], [70, 155], [105, 165]].map(([x, y]) => <circle key={x + '' + y} cx={x} cy={y} r="4" {...s} />)}</>,
    crackers: <>{[0, 10, 20].map(d => <rect key={d} x={58 + d} y={70 + d} width="80" height="110" rx="3" {...s} />)}</>,
    pasta: <>{[[80, 95], [125, 110], [95, 155]].map(([x, y]) => <g key={x}><circle cx={x} cy={y} r="24" {...s} /><circle cx={x} cy={y} r="13" {...s} /></g>)}</>,
    pizza: <><circle cx="100" cy="125" r="70" {...s} /><circle cx="100" cy="125" r="58" {...s} />{[[78, 100], [120, 98], [100, 130], [72, 145], [128, 142], [102, 162]].map(([x, y]) => <circle key={x + '' + y} cx={x} cy={y} r="9" {...s} />)}</>,
    jar: <><rect x="62" y="62" width="76" height="130" rx="14" {...s} /><rect x="70" y="48" width="60" height="16" rx="3" {...s} />
      <path d="M85 90v80M100 86v88M115 92v76" {...s} /></>,
    pinwheel: <><circle cx="100" cy="125" r="70" {...s} /><path d={SWIRL} {...s} /></>,
    bag: <><path d="M62 190l-6-104 14-26h60l14 26-6 104z" {...s} /><path d="M70 60h60M58 86h84" {...s} /><rect x="78" y="112" width="44" height="34" rx="4" {...s} /></>,
  }
  return <svg viewBox="0 0 200 250" role="img" aria-label="" style={{ color: 'var(--ink2)' }}>{body[shape]}</svg>
}
const NOUNS: Record<Product['unit'], [string, string] | null> = { loaf: ['loaf', 'loaves'], bag: ['bag', 'bags'], jar: ['jar', 'jars'], box: ['box', 'boxes'], lb: ['pound', 'pounds'], half_lb: ['half pound', 'half pounds'], each: null }

/** The rack: one little loaf, jar or bag for each one still to be had, crumbs where one has been taken, and a line that
 *  says there is still one for you and that it will not wait. `open` is false when ordering is not open, so nothing nudges. */
export function Ticks({ stock, sold, p, open = true, look = 'drawn' }: { stock: number; sold: number; p?: Product; open?: boolean; look?: 'drawn' | '3d' }) {
  const left = Math.max(0, stock - sold), shown = Math.min(stock, 36), on = Math.ceil(left / Math.max(1, stock) * shown)
  const words = p && NOUNS[p.unit], n = (k: number) => words ? `${k} ${words[k === 1 ? 0 : 1]}` : `${k}`
  const low = left > 0 && (left <= 3 || left * 4 <= stock)
  const cols = shown <= 7 ? Math.max(shown, 5) : Math.ceil(shown / Math.min(3, Math.ceil(shown / 7)))   // about seven a shelf, so each is big enough to see; never more than three shelves
  const cells = Math.ceil(shown / cols) * cols, kind = p ? rackKindFor(p) : 'boule'
  // the line under the rack changes from item to item, so a page of racks doesn't repeat itself
  const say = (lines: string[]) => lines[(p?.sort ?? 0) % lines.length]
  const [head, nudge] = left === 0 ? ['All spoken for this week', say(['The oven is on again in a few days.', 'Another bake is a few days away.'])]
    : left === 1 ? ['The very last one', 'Still warm, and yours if you’re quick.']
    : low ? [`${n(left)} left`, say(['One is still yours. Don’t let it cool.', 'Nearly gone. There’s still one with your name on it.'])]
    : left < stock ? [`${n(left)} left of ${stock}`, say(['Neighbors are calling theirs. One is still yours.', 'Going steadily. Plenty of warmth left on the shelf.', 'Finding homes all week. Save yours.'])]
    : [`All ${n(left)} on the rack`, say(['Baked to order. Early birds do best.', 'A full shelf, waiting for its people.', 'Fresh for pickup day. Save yours early.', 'Made in small numbers, so the first ones go first.'])]
  return <div className={'rackbox' + (low ? ' low' : '') + (left ? '' : ' gone')}>
    <RackDefs />
    <div className="rack" aria-hidden="true" style={{ '--cols': cols, '--w': Math.min(44, Math.floor(286 / cols)) + 'px' } as CSSProperties}>{Array.from({ length: cells }, (_, i) => {
      const c = { key: i, seed: i + 1, l: i % cols === 0, r: i % cols === cols - 1 }
      return i >= shown ? <RackBoard {...c} /> : i < on ? <RackItem {...c} kind={kind} look={look} /> : <RackCrumbs {...c} />
    })}</div>
    <div className="left">{head}</div>
    {(open || left === 0) && <div className="nudge">{nudge}</div>}
  </div>
}

/** The divider between two items: a slow garland of little drawings from the divider repository (content/dividers.tsx). */
export function Garland({ theme }: { theme?: string }) {
  const seq = (dividerThemes[dividerRenamed[theme ?? ''] ?? theme ?? ''] ?? dividerThemes[defaultDivider]).minis, n = Math.ceil(28 / seq.length) * seq.length
  const half = Array.from({ length: n }, (_, i) => <Mini key={i} kind={seq[i % seq.length]} className={seq[i % seq.length] === 'pinwheel' ? 'spin' : undefined} />)
  return <div className="garland" aria-hidden="true"><div className="run"><div>{half}</div><div>{half}</div></div></div>
}

export function Qty({ value, max, onChange, label }: { value: number; max: number; onChange: (n: number) => void; label: string }) {
  return <span className="qty" role="group" aria-label={`Quantity of ${label}`}>
    <button type="button" aria-label={`One fewer ${label}`} disabled={value <= 0} onClick={() => onChange(value - 1)}>−</button>
    <output aria-live="polite">{value}</output>
    <button type="button" aria-label={`One more ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
  </span>
}

/** Loads with the store and reloads whenever the store changes (live stock, order status). */
export function useLive<T>(load: () => Promise<T>, deps: unknown[] = []): [T | undefined, string, () => void] {
  const [v, setV] = useState<T>(); const [err, setErr] = useState('')
  const run = () => { load().then(x => { setV(x); setErr('') }, e => setErr(String(e.message ?? e))) }
  useEffect(() => { run(); return store.subscribe(run) }, deps) // eslint-disable-line react-hooks/exhaustive-deps
  return [v, err, run]
}
