import { fmtDay, money, store } from '../lib/store'
import { useLive } from './ui'

export function Archive() {
  const [d] = useLive(async () => ({ rs: await store.releases(), ps: await store.products(), c: await store.content() }))
  const past = d?.rs.filter(r => r.status !== 'draft') ?? []
  return <div className="wrap page">
    <h1>Past releases</h1>
    <p className="muted" style={{ maxWidth: '60ch' }}>Every weekly release stays here after it closes: what we made, how many went, and every ingredient.</p>
    {!d ? <p className="muted">Loading…</p> : !past.length && <p className="muted">The first release hasn’t happened yet.</p>}
    {past.map(r => { const made = r.items.reduce((s, i) => s + i.stock, 0), went = r.items.reduce((s, i) => s + Math.min(i.sold, i.stock), 0)
      return <section key={r.id} className="band" style={{ paddingTop: 32 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', alignItems: 'baseline' }}>
          <h2 style={{ marginBottom: 6 }}>Release {r.number}: {r.title}</h2>
          <span className="muted">Week of {fmtDay(r.weekOf + 'T12:00:00Z')}. {r.status === 'open' ? 'Open now' : r.status === 'closed' ? 'Closed' : 'Coming up'}. {went} of {made} reserved.</span></div>
        {r.story && <p className="muted">{r.story}</p>}
        <div style={{ overflowX: 'auto' }}><table className="k"><thead><tr><th>Item</th><th>Ingredients</th><th>Made</th><th>Price</th></tr></thead>
          <tbody>{r.items.map(i => { const p = d!.ps.find(x => x.id === i.productId); if (!p) return null; return <tr key={i.id}>
            <td><b>{p.name}</b></td><td className="muted">{p.ingredients.join(', ')}</td><td>{i.stock}</td><td>{money(i.priceCents)}</td></tr> })}</tbody></table></div>
        {r.status === 'open' && <p style={{ marginTop: 16 }}><a className="btn" href="#week">Order from this release</a></p>}
      </section> })}
    {d && d.c.history.length > 0 && <section className="band" aria-labelledby="hist">
      <h2 id="hist">Kitchen history</h2>
      <ol className="path">{[...d.c.history].sort((a, b) => b.date.localeCompare(a.date)).map(h => <li key={h.date + h.title}>
        <b>{fmtDay(h.date + 'T12:00:00Z', { month: 'short', day: 'numeric', year: 'numeric' })}</b><span><b style={{ fontStretch: '100%' }}>{h.title}.</b> {h.text}</span></li>)}</ol>
    </section>}
  </div>
}
