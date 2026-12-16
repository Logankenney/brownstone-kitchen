import { useState } from 'react'
import { media } from '../content/media'
import { store } from '../lib/store'
import { useLive } from './ui'

export function Story() {
  const [src, setSrc] = useState(media.crumb.src)
  const [c] = useLive(() => store.content())
  return <div className="wrap page">
    <div className="story">
      <div className="ph"><img src={src} alt={src === media.crumb.src ? media.crumb.alt : media.table.alt} onError={() => setSrc(media.table.src)} style={src === media.table.src ? { objectPosition: '4% 50%' } : undefined} /></div>
      <div>
        <h1>Our kitchen</h1>
        <div className="prose">{c?.story.map((t, i) => <p key={i}>{t}</p>)}</div>
        <p style={{ marginTop: 28, display: 'flex', gap: 10, flexWrap: 'wrap' }}><a className="btn" href="#week">See this week’s bake</a><a className="btn ghost" href="#archive">Past bakes</a></p>
      </div>
    </div>
  </div>
}
