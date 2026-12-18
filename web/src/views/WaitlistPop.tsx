import { useEffect, useRef } from 'react'
import { ListCard } from './Account'

/** Logan 2026-12-18: "create a pop up window that allows people to sign up for the waitlist". A small window over the
 *  home page with the same join form the Join page uses. It opens by itself once a visit (a few seconds after the home
 *  page shows) for anyone not on the list yet, and again from the header's Join the waitlist button or any + button. */
export function WaitlistPop({ word, onClose }: { word: 'list' | 'waitlist'; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    addEventListener('keydown', f)
    const t = setTimeout(() => (box.current?.querySelector('input, button.btn') as HTMLElement | null)?.focus(), 60)
    document.body.style.overflow = 'hidden'
    return () => { removeEventListener('keydown', f); clearTimeout(t); document.body.style.overflow = ''; back?.focus?.() }
  }, [])
  return <>
    <div className="scrim" onClick={onClose} />
    <div className="pop" role="dialog" aria-modal="true" aria-labelledby="pop-h" ref={box}>
      <button className="btn quiet x" onClick={onClose} aria-label="Close">×</button>
      <div className="pop-say">
        <h2 id="pop-h">{word === 'waitlist' ? 'Join the waitlist' : 'Join the list'}</h2>
        <p>{word === 'waitlist'
          ? 'The oven is warming up. Each bake is small, so the waitlist hears first: one email the day the first bake opens, with what’s in it and the pickup times.'
          : 'One email the day the next bake opens, with what’s in it and the pickup times.'}</p>
      </div>
      <ListCard word={word} />
    </div>
  </>
}
