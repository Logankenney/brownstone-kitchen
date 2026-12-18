import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useApp } from '../App'
import { allLessons, ancient, courseOf, courses, education, lessons, quiz, series, type Block, type Course, type Lesson } from '../content/starter'
import { store } from '../lib/store'
import { useLive } from './ui'

// Baker’s Education (Logan 2026-12-18; was "Let’s Bake", first "Create your own baby"), after King Bee Ai's Bee-Better Education:
// a page listing the four courses, a page per course, one page per lesson (marked read when its end is reached), and for the
// first course a check-in quiz at 80% and a certificate drawn in the browser, plus the baby journal, a feed log that flags
// trouble early. Routes: #starter (all courses), #starter-<course>, #starter-<lesson>, #starter-journal, #starter-checkin,
// #starter-certificate. Everything is kept in this browser only.

// Lesson films (web/docs/LESSON-VIDEOS.md): drop src/assets/lessons/<lesson id>.mp4 (and an optional <lesson id>.jpg
// poster, and an optional <lesson id>.vtt captions file, on by default) and that lesson page shows it under its heading.
// A lesson with no film shows no player.
const films = import.meta.glob('../assets/lessons/*.{mp4,jpg,webp}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
// captions are kept as files (never inlined as data: URLs, which the site's media-src does not allow)
const captions = import.meta.glob('../assets/lessons/*.vtt', { eager: true, query: '?url&no-inline', import: 'default' }) as Record<string, string>
const film = (id: string, ext: string[]) => ext.map(e => (e === 'vtt' ? captions : films)[`../assets/lessons/${id}.${e}`]).find(Boolean)

const PK = 'bk.starter.progress', CK = 'bk.starter.cert', JK = 'bk.starter.journal'
const get = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? '') ?? d } catch { return d } }
const put = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* private mode */ } }
interface Progress { read: string[]; last: string | null }
interface Cert { baby: string; parent: string; score: number; total: number; date: string; id: string }
const useStored = <T,>(k: string, d: T): [T, (v: T) => void] => {
  const [v, setV] = useState<T>(() => get(k, d))
  useEffect(() => { const f = (e: StorageEvent) => { if (e.key === k) setV(get(k, d)) }; addEventListener('storage', f); return () => removeEventListener('storage', f) }, [k]) // eslint-disable-line react-hooks/exhaustive-deps
  return [v, (x: T) => { put(k, x); setV(x) }]
}
const href = (id: string) => '#starter-' + id
// Recipe cards: public/cards/<lesson id>.pdf, made by scripts/recipe-cards.py from this copy (re-run it when a lesson changes).
const longDate = (d = new Date()) => d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })

export function Starter({ path }: { path: string }) {
  const [p, setP] = useStored<Progress>(PK, { read: [], last: null })
  const lesson = allLessons.find(l => l.id === path), course = courses.find(c => c.id === path)
  if (lesson) return <LessonPage l={lesson} c={courseOf(lesson.id)} p={p} setP={setP} />
  if (course) return <CourseHome c={course} p={p} />
  if (path === 'journal') return <Journal />
  if (path === 'checkin') return <CheckIn p={p} />
  if (path === 'certificate') return <Certificate />
  return <Hub p={p} />
}

/** A jar with the baby in it. `level` 0..1 is how far it has risen; the band marks where it started. */
export function Jar({ level = .5, mood = 'happy', size = 120 }: { level?: number; mood?: 'sleepy' | 'happy'; size?: number }) {
  const top = 112 - 70 * Math.min(1, Math.max(0, level)), bubbles = [[38, 100, 3], [60, 92, 2.4], [78, 104, 3.4], [50, 84, 2], [70, 78, 2.6], [44, 70, 1.8], [64, 64, 2.2]]
  return <svg className="jar" viewBox="0 0 120 130" width={size} height={size * 130 / 120} aria-hidden="true">
    <rect x="30" y="6" width="60" height="14" rx="4" fill="var(--plank)" />
    <path d="M26 22h68c4 0 6 3 6 7v86c0 7-5 11-12 11H32c-7 0-12-4-12-11V29c0-4 2-7 6-7z" fill="var(--paper)" stroke="var(--ink2)" strokeWidth="2" />
    <path className="dough" d={`M22 ${top + 4}c8-8 18-8 24-2s14 6 20 0 16-6 30 2V114c0 6-4 9-10 9H32c-6 0-10-3-10-9z`} fill="var(--icing)" stroke="var(--loaf)" strokeWidth="1.5" />
    {bubbles.filter(([, y]) => y > top + 8).map(([x, y, r], i) => <circle key={i} className="bub" style={{ animationDelay: `${i * .7}s` }} cx={x} cy={y} r={r} fill="none" stroke="var(--loaf)" strokeWidth="1.2" />)}
    <rect x="20" y="96" width="80" height="4" rx="2" fill="var(--sauce)" opacity=".75" />
    {mood === 'sleepy' ? <path d={`M48 ${top + 18}q4 3 8 0M64 ${top + 18}q4 3 8 0`} stroke="var(--ink)" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      : <><circle cx="52" cy={top + 17} r="2.4" fill="var(--ink)" /><circle cx="68" cy={top + 17} r="2.4" fill="var(--ink)" /><path d={`M55 ${top + 23}q5 4 10 0`} stroke="var(--ink)" strokeWidth="1.8" fill="none" strokeLinecap="round" /></>}
    {mood === 'happy' && <><circle cx="45" cy={top + 22} r="3" fill="var(--sauce)" opacity=".25" /><circle cx="75" cy={top + 22} r="3" fill="var(--sauce)" opacity=".25" /></>}
  </svg>
}

const minutes = (c: Course) => c.lessons.reduce((m, l) => m + l.minutes, 0)
const readIn = (c: Course, p: Progress) => c.lessons.filter(l => p.read.includes(l.id)).length

function Bar({ c, p }: { c: Course; p: Progress }) {
  const cert = c.checkin ? get<Cert | null>(CK, null) : null, n = readIn(c, p), steps = c.lessons.length + (c.checkin ? 1 : 0)
  const pct = Math.round(100 * (n + (cert ? 1 : 0)) / steps)
  return <div className="sb-prog">
    <div className="sb-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Your progress"><i style={{ width: pct + '%' }} /></div>
    <span className="small muted">{n} of {c.lessons.length} lessons read{c.checkin && ` · ${cert ? `check-in passed (${cert.score} of ${cert.total})` : 'check-in not taken yet'}`}</span>
  </div>
}
function resume(c: Course, p: Progress) {
  const ls = c.lessons, unread = ls.find(l => !p.read.includes(l.id)), last = ls.find(l => l.id === p.last && !p.read.includes(l.id))
  if (!ls.some(l => p.read.includes(l.id) || l.id === p.last)) return { t: 'Start the first lesson', h: href(ls[0].id) }
  const s = last ?? unread
  if (s) return { t: `Pick up where you left off: ${ls.indexOf(s) + 1}. ${s.title}`, h: href(s.id) }
  if (!c.checkin) { const nx = courses[courses.indexOf(c) + 1]; return nx ? { t: `Next course: ${nx.title}`, h: href(nx.id) } : { t: 'All courses', h: '#starter' } }
  return get<Cert | null>(CK, null) ? { t: 'See your baby’s birth certificate', h: href('certificate') } : { t: 'Take the check-in', h: href('checkin') }
}

/** A loaf on a board, for the Bread Storage course. */
function Loaf({ size = 120 }: { size?: number }) {
  return <svg viewBox="0 0 120 100" width={size} height={size * 100 / 120} aria-hidden="true">
    <rect x="10" y="74" width="100" height="10" rx="4" fill="var(--plank)" />
    <path d="M18 74c0-26 20-42 42-42s42 16 42 42z" fill="var(--loaf)" stroke="var(--crust)" strokeWidth="2" />
    <path d="M38 52q10-8 20 0M58 46q10-8 20 0M46 62q10-8 20 0" stroke="var(--icing)" strokeWidth="3" fill="none" strokeLinecap="round" />
  </svg>
}
const Pic = ({ c, level, size }: { c: Course; level: number; size: number }) => c.id === 'bread-storage' ? <Loaf size={size} />
  : <Jar level={level} mood={c.id === 'our-ancient-starter' && level < .3 ? 'sleepy' : 'happy'} size={size} />

/** Baker’s Education: every course, in order. */
function Hub({ p }: { p: Progress }) {
  return <div className="wrap page sb">
    <section className="sb-hero">
      <div>
        <p className="kicker">{education.kicker}</p>
        <h1>{education.name}</h1>
        <p className="lede">{education.lede}</p>
        <ul className="facts-row"><li>{courses.length} courses</li><li>{allLessons.length} short lessons</li><li>Free, and kept in your browser</li></ul>
      </div>
      <div className="sb-hero-jar"><Jar level={.25 + .6 * allLessons.filter(l => p.read.includes(l.id)).length / allLessons.length} mood="happy" size={200} /></div>
    </section>
    <section className="be-courses" aria-label="The courses">
      <ol>{courses.map((c, i) => { const n = readIn(c, p)
        return <li key={c.id}><a href={href(c.id)}>
          <span className="be-pic"><Pic c={c} level={.2 + .2 * i} size={84} /></span>
          <span className="be-n">Course {i + 1}</span>
          <b>{c.title}</b>
          <span>{c.short}</span>
          <small>{c.lessons.length} lessons · about {minutes(c)} minutes{n ? ` · ${n === c.lessons.length ? 'all read' : `${n} read`}` : ''}</small>
        </a></li> })}</ol>
    </section>
  </div>
}

function CourseHome({ c, p }: { c: Course; p: Progress }) {
  const r = resume(c, p), j = get<Entry[]>(JK, []), i = courses.indexOf(c), free = c.checkin && ancient.offered
  return <div className="wrap page sb">
    <p className="kicker"><a href="#starter">{education.name}</a></p>
    <section className="sb-hero">
      <div>
        <p className="kicker">{c.kicker}</p>
        <h1>{c.title}</h1>
        <p className="lede">{c.lede}</p>
        <ul className="facts-row"><li>About {minutes(c)} minutes to read</li><li>{c.lessons.length} short lessons</li>
          {c.checkin && <><li>A baby journal that spots trouble early</li><li>{quiz.length}-question check-in</li></>}</ul>
        <Bar c={c} p={p} />
        <p className="sb-go"><a className="btn" href={r.h}>{r.t}</a>{(c.checkin || c.id === 'starter-maintenance') && <a className="btn ghost" href={href('journal')}>{j.length ? 'Open the baby journal' : 'Start a baby journal'}</a>}</p>
      </div>
      <div className="sb-hero-jar"><Pic c={c} level={.25 + .6 * readIn(c, p) / c.lessons.length} size={200} /></div>
    </section>

    <div className="sb-cols" style={free ? undefined : { gridTemplateColumns: '1fr' }}>
      <div>
        <section className="card"><h2>About this course</h2><div className="prose small-prose">{c.about.map((t, k) => <p key={k}>{t}</p>)}</div>
          {c.note && <p className="sb-note">{c.note}</p>}</section>
        <section className="card"><h2>What you will learn</h2><ul className="sb-ticks">{c.learn.map(t => <li key={t}>{t}</li>)}</ul></section>
      </div>
      {free && <FreeStarter />}
    </div>

    <section className="sb-toc" aria-labelledby="toc">
      <h2 id="toc">The lessons</h2>
      <ol>{c.lessons.map((l, k) => <li key={l.id} className={p.read.includes(l.id) ? 'read' : ''}>
        <a href={href(l.id)}><span className="n">{p.read.includes(l.id) ? '✓' : k + 1}</span>
          <span><b>{l.title}</b><small>{l.short}</small></span><em>{l.minutes} min</em></a></li>)}
        {c.checkin && <li className={get<Cert | null>(CK, null) ? 'read' : ''}><a href={href('checkin')}><span className="n">★</span>
          <span><b>The check-in</b><small>{quiz.length} questions on what you read. Pass, name your baby and print its birth certificate.</small></span><em>{get<Cert | null>(CK, null) ? 'Passed' : 'Not taken yet'}</em></a></li>}
      </ol>
    </section>

    <section className="sb-more" aria-labelledby="more">
      <h2 id="more">The other courses</h2>
      <ul>{courses.filter(x => x.id !== c.id).map(x => <li key={x.id}><a href={href(x.id)}><b>{x.title}</b></a><span>{x.short}</span><small>Course {courses.indexOf(x) + 1}</small></li>)}</ul>
      {i < courses.length - 1 && <p className="sb-go"><a className="btn ghost" href={href(courses[i + 1].id)}>Next course: {courses[i + 1].title} →</a></p>}
    </section>
  </div>
}

/** The free dried starter: a $0 item in this week's bake, one per order, and orders need an account. */
function FreeStarter() {
  const { me, bag, setQty, openBag } = useApp()
  const [d] = useLive(async () => ({ r: await store.currentRelease(), ps: await store.products() }))
  const prod = d?.ps.find(x => x.slug === ancient.slug), it = d?.r && prod ? d.r.items.find(x => x.productId === prod.id) : undefined
  const open = d?.r?.status === 'open' && it && it.stock - it.sold > 0, inBag = it ? (bag[it.id] ?? 0) > 0 : false
  return <aside className="card sb-free">
    <Jar level={.12} mood="sleepy" size={84} />
    <p className="kicker">Free for members</p>
    <h2>Adopt our ancient starter</h2>
    <p>{ancient.line} It comes with a card for waking it, and the Making our Ancient Starter course walks you through it.</p>
    {me === undefined ? null : !me ? <p className="sb-go"><a className="btn" href="#join">Join to get yours free</a><a className="btn quiet" href="#account">I have an account</a></p>
      : inBag ? <p className="sb-go"><span className="state">In your bag</span><button className="btn ghost" onClick={openBag}>View bag</button></p>
      : open ? <p className="sb-go"><button className="btn" onClick={() => setQty(it!.id, 1)}>Add my free packet</button></p>
      : <p className="small muted">Packets go out with the bake. When ordering opens, add one to your bag and pick it up with your order.</p>}
    <p className="small muted">One packet per order, picked up with your bake.</p>
  </aside>
}

function BlockView({ b }: { b: Block }) {
  return <section className="sb-block">
    <h2>{b.h}</h2>
    {b.p?.map((t, i) => <p key={i}>{t}</p>)}
    {b.list && <ul className="sb-ticks">{b.list.map(t => <li key={t}>{t}</li>)}</ul>}
    {b.steps && <ol className="sb-steps">{b.steps.map(([k, t]) => <li key={k}><b>{k}</b><span>{t}</span></li>)}</ol>}
    {b.table && <table className="sb-table"><tbody>{b.table.map(([k, t]) => <tr key={k}><th scope="row">{k}</th><td>{t}</td></tr>)}</tbody></table>}
  </section>
}

function LessonPage({ l, c, p, setP }: { l: Lesson; c: Course; p: Progress; setP: (p: Progress) => void }) {
  const ls = c.lessons, i = ls.indexOf(l), prev = ls[i - 1], next = ls[i + 1], after = courses[courses.indexOf(c) + 1], end = useRef<HTMLDivElement>(null)
  useEffect(() => { const cur = get<Progress>(PK, { read: [], last: null }); setP({ ...cur, last: l.id }) }, [l.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = end.current; if (!el || !('IntersectionObserver' in window)) return
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { const cur = get<Progress>(PK, { read: [], last: null }); if (!cur.read.includes(l.id)) setP({ ...cur, read: [...cur.read, l.id] }); io.disconnect() } }))
    io.observe(el); return () => io.disconnect()
  }, [l.id]) // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="wrap page sb">
    <nav className="sb-dots" aria-label="Lessons"><a href={href(c.id)}>{c.title}</a>
      {ls.map((x, k) => <a key={x.id} href={href(x.id)} aria-current={x.id === l.id ? 'page' : undefined} className={p.read.includes(x.id) ? 'read' : ''} title={x.title}>{k + 1}</a>)}
      {c.checkin && <a href={href('checkin')} title="The check-in">★</a>}</nav>
    <header className="sb-head">
      <div><p className="kicker"><a href={href(c.id)}>{c.title}</a> · Lesson {i + 1} of {ls.length} · about {l.minutes} minutes</p><h1>{l.title}</h1><p className="lede">{l.lead}</p></div>
      <Pic c={c} level={.15 + .75 * i / Math.max(1, ls.length - 1)} size={150} />
    </header>
    {film(l.id, ['mp4']) && <figure className="sb-film card">
      <video src={film(l.id, ['mp4'])} poster={film(l.id, ['jpg', 'webp'])} controls playsInline preload="metadata" aria-label={`Lesson film: ${l.title}`}>
        {film(l.id, ['vtt']) && <track kind="captions" src={film(l.id, ['vtt'])} srcLang="en" label="English" default />}
      </video>
    </figure>}
    <div className="sb-body">
      <div className="sb-main">{l.blocks.map(b => <BlockView key={b.h} b={b} />)}</div>
      <aside className="sb-facts"><h2>Worth knowing</h2><ul>{l.facts.map(f => <li key={f}>{f}</li>)}</ul>
        <a className="btn ghost" href={`${import.meta.env.BASE_URL}cards/${l.id}.pdf`} target="_blank" rel="noopener">Recipe card (PDF)</a>
        {(l.id === 'checking-and-monitoring' || l.id === 'weekly-care') && <a className="btn" href={href('journal')}>Open the baby journal</a>}
        {ancient.offered && (l.id === 'two-ways-to-begin' || l.id === 'first-grow') && <a className="btn ghost" href={href(series.id)}>Get the free ancient starter</a>}</aside>
    </div>
    <div ref={end} />
    <nav className="sb-pager" aria-label="Next and previous">
      {prev ? <a className="btn ghost" href={href(prev.id)}>← {i}. {prev.title}</a> : <a className="btn ghost" href={href(c.id)}>← {c.title}</a>}
      {next ? <a className="btn" href={href(next.id)}>Next: {i + 2}. {next.title} →</a> : c.checkin ? <a className="btn" href={href('checkin')}>Take the check-in →</a>
        : after ? <a className="btn" href={href(after.id)}>Next course: {after.title} →</a> : <a className="btn" href="#starter">All courses →</a>}
    </nav>
  </div>
}

function CheckIn({ p }: { p: Progress }) {
  const [ans, setAns] = useState<Record<number, number>>({}), [score, setScore] = useState<number | null>(null)
  const [baby, setBaby] = useState(''), { me, go } = useApp(), [parent, setParent] = useState(me?.fullName ?? '')
  const pass = score != null && score >= series.pass, unread = lessons.filter(l => !p.read.includes(l.id)).length
  const check = (e: FormEvent) => { e.preventDefault(); setScore(quiz.reduce((s, q, i) => s + (ans[i] === q.ok ? 1 : 0), 0)) }
  const save = (e: FormEvent) => {
    e.preventDefault(); if (!baby.trim() || !parent.trim()) return
    const d = new Date(), old = get<Cert | null>(CK, null)
    put(CK, { baby: baby.trim(), parent: parent.trim(), score: Math.max(score!, old?.score ?? 0), total: quiz.length, date: longDate(d),
      id: 'BK-SB-' + d.toISOString().slice(0, 10).replace(/-/g, '') + '-' + Math.random().toString(36).slice(2, 6).toUpperCase() } satisfies Cert)
    go('starter-certificate')
  }
  return <div className="wrap page sb narrow">
    <p className="kicker"><a href={href(series.id)}>{series.name}</a> · The check-in</p>
    <h1>The check-in</h1>
    <p className="lede">{quiz.length} questions on what you read. Get {series.pass} right to pass, then name your baby.{unread > 0 && ` You have ${unread} lesson${unread > 1 ? 's' : ''} still to read, but you can try now.`}</p>
    <form onSubmit={check} className="sb-quiz">
      {quiz.map((q, i) => {
        const done = score != null, ok = ans[i] === q.ok
        return <fieldset key={i} className={done ? (ok ? 'ok' : 'no') : ''}>
          <legend><span>{i + 1}</span>{q.q}</legend>
          {q.options.map((o, k) => <label key={k}><input type="radio" name={'q' + i} checked={ans[i] === k} onChange={() => { setAns({ ...ans, [i]: k }); setScore(null) }} required /> {o}</label>)}
          {done && <p className="fb" role="status">{ok ? 'Right. ' : `Not quite. The answer is: ${q.options[q.ok]}. `}{q.why}</p>}
        </fieldset>
      })}
      <p className="sb-go"><button className="btn">Check my answers</button></p>
    </form>
    {score != null && <div className="card sb-result" role="status">
      <h2>{score} out of {quiz.length}</h2>
      {pass ? <form onSubmit={save} className="sb-name">
        <p>You passed. Every baby needs a name: fill these in for its birth certificate.</p>
        <label>Your baby’s name<input value={baby} onChange={e => setBaby(e.target.value)} maxLength={40} placeholder="Clint Yeastwood" required /></label>
        <label>Your name<input value={parent} onChange={e => setParent(e.target.value)} maxLength={60} required /></label>
        <button className="btn warm">Make the birth certificate</button>
      </form> : <p>You need {series.pass} to pass. Have another look at the lessons and try again.</p>}
    </div>}
  </div>
}

function Certificate() {
  const c = get<Cert | null>(CK, null)
  if (!c) return <div className="wrap page sb narrow"><h1>No certificate yet</h1><p className="lede">Pass the check-in and name your baby to get one.</p><a className="btn" href={href('checkin')}>Take the check-in</a></div>
  return <div className="wrap page sb narrow">
    <p className="kicker"><a href={href(series.id)}>{series.name}</a> · Birth certificate</p>
    <div className="sb-cert">
      <Jar level={.8} size={96} />
      <p className="kicker">Brownstone Kitchen · {education.name}</p>
      <h1>Certificate of Birth</h1>
      <p>This is to certify that the sourdough starter</p>
      <p className="big">{c.baby}</p>
      <p>was raised with care by</p>
      <p className="big">{c.parent}</p>
      <p>who completed <i>{series.name}</i> with a check-in score of {c.score} out of {c.total}.</p>
      <dl><div><dt>Born</dt><dd>{c.date}</dd></div><div><dt>Certificate</dt><dd>{c.id}</dd></div><div><dt>Kitchen</dt><dd>Harlem, New York</dd></div></dl>
    </div>
    <p className="sb-go"><button className="btn" onClick={() => certPng(c)}>Download as a picture</button><button className="btn ghost" onClick={() => print()}>Print</button><a className="btn quiet" href={href('journal')}>Keep its journal</a></p>
  </div>
}

function certPng(c: Cert) {
  const W = 2000, H = 1414, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d')!
  const serif = '"Fraunces Variable",Georgia,serif', sans = 'Archivo,system-ui,sans-serif'
  g.fillStyle = '#f9f5ed'; g.fillRect(0, 0, W, H)
  g.strokeStyle = '#8a4f27'; g.lineWidth = 12; g.strokeRect(46, 46, W - 92, H - 92); g.lineWidth = 3; g.strokeRect(76, 76, W - 152, H - 152)
  for (let i = 0; i < 9; i++) { const x = W / 2 - 240 + i * 60; g.fillStyle = i % 2 ? '#e3a55e' : '#c08238'; g.beginPath(); g.ellipse(x, 190, 22, 15, 0, Math.PI, 0); g.fill() }
  const t = (s: string, y: number, font: string, col = '#33221c') => { g.font = font; g.fillStyle = col; g.textAlign = 'center'; g.fillText(s, W / 2, y) }
  t(`BROWNSTONE KITCHEN · ${education.name.toUpperCase()}`, 290, `600 32px ${sans}`, '#8a4f27')
  t('Certificate of Birth', 410, `500 104px ${serif}`)
  t('This is to certify that the sourdough starter', 510, `38px ${sans}`, '#6e5f55')
  t(c.baby, 630, `600 96px ${serif}`, '#40613a')
  t('was raised with care by', 720, `38px ${sans}`, '#6e5f55')
  t(c.parent, 820, `600 72px ${serif}`)
  g.fillStyle = '#33221c'; g.fillRect(W / 2 - 520, 850, 1040, 3)
  t(`who completed “${series.name}” with a check-in score of ${c.score} out of ${c.total}`, 940, `36px ${sans}`, '#6e5f55')
  ;[['Born', c.date], ['Certificate', c.id], ['Kitchen', 'Harlem, New York']].forEach(([h, v], i) => {
    const x = W / 2 + (i - 1) * 560; g.fillStyle = '#33221c'; g.fillRect(x - 220, 1110, 440, 3); g.textAlign = 'center'
    g.font = `30px ${sans}`; g.fillStyle = '#6e5f55'; g.fillText(h, x, 1160); g.font = `600 36px ${sans}`; g.fillStyle = '#33221c'; g.fillText(v, x, 1210)
  })
  const a = document.createElement('a'); a.download = `${c.baby.replace(/[^\w-]+/g, '-').toLowerCase() || 'starter'}-birth-certificate.png`; a.href = cv.toDataURL('image/png'); document.body.appendChild(a); a.click(); a.remove()
}

// ---- the baby journal: one line per feed, and a check that reads the last few lines for trouble ----
type Rise = 'none' | 'some' | 'double' | 'triple'
type Smell = 'happy' | 'sour' | 'polish' | 'off'
type Top = 'clear' | 'hooch' | 'crust' | 'mold'
export interface Entry { at: string; ratio: string; tempF: number | null; rise: Rise; peakH: number | null; smell: Smell; top: Top; newJar: boolean; note: string }
const RISE: Record<Rise, string> = { none: 'Barely moved', some: 'Up by half', double: 'Doubled', triple: 'Tripled or more' }
const SMELL: Record<Smell, string> = { happy: 'Yogurt, apples or beer', sour: 'Sharp and sour', polish: 'Nail polish', off: 'Cheesy or strange' }
const TOP: Record<Top, string> = { clear: 'Nothing on top', hooch: 'Liquid on top', crust: 'Dry crust', mold: 'Fuzz, or pink or orange' }
type Flag = { level: 'stop' | 'warn' | 'good'; t: string }
const DAY = 864e5

/** Reads the journal (newest first) and says what needs doing, worst first. */
export function readJournal(es: Entry[], now = Date.now()): Flag[] {
  if (!es.length) return []
  const f: Flag[] = [], last = es[0], since = (now - Date.parse(last.at)) / DAY, age = (now - Date.parse(es[es.length - 1].at)) / DAY
  if (last.top === 'mold') f.push({ level: 'stop', t: 'Fuzz or pink or orange streaks: throw it out, wash the jar and start again. Wake your dried spare if you have one.' })
  if (since > 9) f.push({ level: 'warn', t: `Last fed ${Math.floor(since)} days ago. Even in the fridge it wants a feed about once a week.` })
  else if (since > 1.5 && age < 14) f.push({ level: 'warn', t: 'A young starter needs a feed every day. It has been more than a day.' })
  if (last.smell === 'polish' || last.top === 'hooch') f.push({ level: 'warn', t: 'Hungry: liquid on top or a nail polish smell. Feed it, and try a bigger feed (1:2:2 or 1:5:5) or feed more often.' })
  if (last.top === 'crust') f.push({ level: 'warn', t: 'A dry crust: scrape it off, move it to a clean jar and cover it a little better.' })
  if (last.peakH != null && last.peakH < 3) f.push({ level: 'warn', t: `Peaked in ${last.peakH} hours: too warm or too small a feed. Try 1:2:2 or a cooler spot so it lasts until you need it.` })
  const quiet = es.slice(0, 3).filter(e => e.rise === 'none').length
  if (quiet >= 2) f.push(age < 6 ? { level: 'good', t: 'A quiet spell in the first week is normal. Keep feeding once a day and keep it warm.' }
    : { level: 'warn', t: `Barely rising for ${quiet} feeds.${last.tempF != null && last.tempF < 70 ? ` At ${last.tempF}°F it is too cool:` : ''} Move it somewhere warmer (75 to 80°F), feed with lukewarm water, and add a little whole grain flour.` })
  const score = (e: Entry) => ({ none: 0, some: 1, double: 2, triple: 3 })[e.rise]
  if (es.length >= 6) { const a = es.slice(0, 3).reduce((s, e) => s + score(e), 0), b = es.slice(3, 6).reduce((s, e) => s + score(e), 0)
    if (a < b - 1) f.push({ level: 'warn', t: 'Rising less than it did a few feeds ago. Check the warmth, move it to a clean jar, and give it two feeds a day for a couple of days.' }) }
  const moved = es.find(e => e.newJar), sinceJar = (now - Date.parse((moved ?? es[es.length - 1]).at)) / DAY
  if (sinceJar > 14) f.push({ level: 'warn', t: `${moved ? 'Last moved' : 'Not moved'} to a clean jar ${moved ? `${Math.floor(sinceJar)} days ago` : 'yet'}. Move it this week.` })
  const days = new Set(es.filter(e => (e.rise === 'double' || e.rise === 'triple') && (e.peakH == null || e.peakH <= 8)).map(e => e.at.slice(0, 10)))
  if (days.size >= 3 && !f.some(x => x.level === 'stop')) f.push({ level: 'good', t: 'Doubled within 8 hours on three different days: your baby is ready to bake with.' })
  if (!f.length) f.push({ level: 'good', t: 'All looks well. Carry on.' })
  return f.sort((x, y) => ['stop', 'warn', 'good'].indexOf(x.level) - ['stop', 'warn', 'good'].indexOf(y.level))
}

function Journal() {
  const [es, setEs] = useStored<Entry[]>(JK, [])
  const nowLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16) }
  const blank = { at: nowLocal(), ratio: '1:1:1', tempF: '', rise: 'double' as Rise, peakH: '', smell: 'happy' as Smell, top: 'clear' as Top, newJar: false, note: '' }
  const [f, setF] = useState(blank)
  const flags = readJournal(es), cert = get<Cert | null>(CK, null)
  const add = (e: FormEvent) => {
    e.preventDefault()
    const n: Entry = { at: new Date(f.at).toISOString(), ratio: f.ratio, tempF: f.tempF === '' ? null : +f.tempF, rise: f.rise, peakH: f.peakH === '' ? null : +f.peakH, smell: f.smell, top: f.top, newJar: f.newJar, note: f.note.trim().slice(0, 140) }
    setEs([n, ...es].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 200)); setF({ ...blank, at: nowLocal(), ratio: f.ratio })
  }
  const pick = <K extends 'rise' | 'smell' | 'top'>(k: K, opts: Record<string, string>) => <fieldset className="sb-pick"><legend>{{ rise: 'How high did it get since the last feed?', smell: 'How does it smell?', top: 'What is on top?' }[k]}</legend>
    {Object.entries(opts).map(([v, t]) => <label key={v}><input type="radio" name={k} checked={f[k] === v} onChange={() => setF({ ...f, [k]: v })} /><span>{t}</span></label>)}</fieldset>
  return <div className="wrap page sb">
    <p className="kicker"><a href={href(series.id)}>{series.name}</a> · The baby journal</p>
    <h1>{cert ? `${cert.baby}’s journal` : 'The baby journal'}</h1>
    <p className="lede">Ten seconds after each feed. The journal reads the last few lines and tells you what needs doing, before a small problem becomes one. It stays in this browser.</p>
    <div className="sb-journal">
      <form className="card sb-log" onSubmit={add}>
        <h2>Today’s check</h2>
        <div className="sb-row">
          <label>Fed at<input type="datetime-local" value={f.at} onChange={e => setF({ ...f, at: e.target.value })} required /></label>
          <label>Feed<select value={f.ratio} onChange={e => setF({ ...f, ratio: e.target.value })}>{['1:1:1', '1:2:2', '1:5:5', 'Waking powder', 'Other'].map(r => <option key={r}>{r}</option>)}</select></label>
          <label>Room °F<input type="number" inputMode="numeric" min={40} max={100} value={f.tempF} onChange={e => setF({ ...f, tempF: e.target.value })} placeholder="72" /></label>
          <label>Hours to peak<input type="number" inputMode="decimal" min={0} max={48} step={.5} value={f.peakH} onChange={e => setF({ ...f, peakH: e.target.value })} placeholder="6" /></label>
        </div>
        {pick('rise', RISE)}{pick('smell', SMELL)}{pick('top', TOP)}
        <label className="sb-check"><input type="checkbox" checked={f.newJar} onChange={e => setF({ ...f, newJar: e.target.checked })} /> Moved to a clean jar</label>
        <label>Note<input value={f.note} onChange={e => setF({ ...f, note: e.target.value })} maxLength={140} placeholder="Switched to bread flour" /></label>
        <button className="btn">Add to the journal</button>
      </form>
      <div>
        <section className="card sb-flags" aria-live="polite"><h2>How your baby is doing</h2>
          {flags.length ? <ul>{flags.map(x => <li key={x.t} className={x.level}>{x.t}</li>)}</ul> : <p className="muted">Add your first feed and the journal starts watching.</p>}</section>
        {es.length > 0 && <section className="card"><h2>Feeds</h2>
          <table className="sb-table sb-feeds"><thead><tr><th>When</th><th>Feed</th><th>Rise</th><th>Peak</th><th>Smell and top</th><th /></tr></thead>
            <tbody>{es.slice(0, 30).map((e, i) => <tr key={e.at + i}>
              <td>{new Date(e.at).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}{e.newJar && <small> · new jar</small>}</td>
              <td>{e.ratio}{e.tempF != null && <small> · {e.tempF}°F</small>}</td><td>{RISE[e.rise]}</td><td>{e.peakH != null ? `${e.peakH} h` : '·'}</td>
              <td>{SMELL[e.smell]}; {TOP[e.top].toLowerCase()}{e.note && <small><br />{e.note}</small>}</td>
              <td><button className="btn quiet" aria-label="Remove this line" onClick={() => setEs(es.filter((_, k) => k !== i))}>Remove</button></td></tr>)}</tbody></table></section>}
      </div>
    </div>
  </div>
}
