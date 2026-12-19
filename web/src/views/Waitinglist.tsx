import { useEffect, useState } from 'react'
import { useApp } from '../App'
import { store } from '../lib/store'
import { useLive } from './ui'

/** brownstonekitchen.com/waitinglist.html (and #waitinglist): where everyone sits on the waitlist. Logan 2026-12-18:
 *  "build a waitlist viewing page to track and display where people sit on the list, store it in Database and pull it to
 *  a site". The places come from the store (bk_waitlist_board): the order people joined, the day and initials only. */
export function Waitinglist() {
  const { me, openWaitlist } = useApp()
  const [n, tick] = useState(0)
  useEffect(() => { const i = setInterval(() => tick(x => x + 1), 60_000); return () => clearInterval(i) }, [])   // others join while it's open
  const [rows, err] = useLive(() => store.waitlistBoard(), [me?.id, me?.emailOptIn, n])
  const mine = rows?.find(r => r.me), total = rows?.length ?? 0, ahead = mine ? mine.place - 1 : 0
  const day = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return <div className="wrap page waitboard">
    <header className="wb-head">
      <div>
        <h1>The waiting list</h1>
        <p className="lede">Each bake is small, so it goes to the list in the order people joined. Here is everyone waiting for the first one, in line.</p>
      </div>
      <div className="card wb-you" aria-live="polite">
        {!rows ? <p className="muted">{err ? `The list didn’t load: ${err}` : 'Counting the line…'}</p>
          : mine ? <>
            <span className="wb-k">Your place</span>
            <b className="wb-n">#{mine.place}</b>
            <p>{ahead === 0 ? 'You’re first in line.' : `${ahead} ${ahead === 1 ? 'person is' : 'people are'} ahead of you, of ${total} on the list.`} You’ll get the email the day the first bake opens.</p>
          </>
          : <>
            <span className="wb-k">On the list</span>
            <b className="wb-n">{total}</b>
            <p>{me ? 'You’re signed in but not on the list yet.' : 'Join and you’ll take the next place in line.'}</p>
            <button className="btn warm" onClick={openWaitlist}>{me ? 'Add me to the waitlist' : 'Join the waitlist'}</button>
          </>}
      </div>
    </header>
    {rows && rows.length > 0 && <ol className="wb-list" aria-label="Places on the waiting list">
      {rows.map(r => <li key={r.place} className={r.me ? 'me' : undefined}>
        <span className="wb-place">#{r.place}</span>
        <span className="wb-who">{r.me ? 'You' : r.initials}</span>
        <span className="wb-day">Joined {day(r.joined)}</span>
      </li>)}
    </ol>}
    {rows?.some(r => r.sample) && <p className="small muted">Sample places shown in this preview.</p>}
    <p className="small muted wb-note">Only initials and the day someone joined are shown here. Leave the list from your profile and your place goes to the next person.</p>
  </div>
}
