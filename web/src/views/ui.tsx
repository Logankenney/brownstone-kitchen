import { useEffect, useState, type ReactNode } from 'react'
import { media } from '../content/media'
import type { Product } from '../lib/types'
import { cropFor, mediaUrl, store } from '../lib/store'

const ASPECT = 1280 / 542   // the flat-lay photo
const BOX = 4 / 5           // product frame

type ShapeKey = 'boule' | 'batard' | 'slab' | 'crackers' | 'pasta' | 'jar' | 'pizza'
const shapeFor = (p: Product): ShapeKey => p.unit === 'jar' ? 'jar' : /pizza/.test(p.slug) ? 'pizza' : p.category === 'crackers' ? 'crackers' : p.category === 'pasta' ? 'pasta' : p.category === 'pickles' ? 'jar'
  : p.category === 'artisan' ? 'slab' : /rye|seed|grain/.test(p.slug) ? 'batard' : 'boule'

/** The product's own photo if the kitchen uploaded one, else its crop of the generated flat lay, else a line drawing. */
export function ProductPic({ p }: { p: Product }) {
  const [failed, setFailed] = useState(false)
  const own = mediaUrl(p), crop = cropFor(p)
  if (failed || (!own && crop == null)) return <div className="pic"><Shape shape={shapeFor(p)} /></div>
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
  }
  return <svg viewBox="0 0 200 250" role="img" aria-label="" style={{ color: 'var(--ink2)' }}>{body[shape]}</svg>
}
export function Ticks({ stock, sold }: { stock: number; sold: number }) {
  const left = Math.max(0, stock - sold)
  return <div>
    <div className="ticks" aria-hidden="true">{Array.from({ length: stock }, (_, i) => <i key={i} className={i < left ? '' : 's'} />)}</div>
    <div className={'left' + (left > 0 && left <= 4 ? ' low' : '')}>{left === 0 ? 'Gone for this week' : `${left} of ${stock} left`}</div>
  </div>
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
