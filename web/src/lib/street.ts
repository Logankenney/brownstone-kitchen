// The live layer over the Upper West Side street render (src/assets/street.webp).
// The render is a still made in Blender Cycles (scripts/street-render.py). This canvas adds what a still can't:
// snow falling at three depths, the lamps and string lights breathing and twinkling, the bulbs round the bakery's sign
// chasing, candles flickering and coloured Christmas lights twinkling in its windows, the bakery window's warm
// glow, a soft plume from the bakery chimney, and now and then a car's lights passing down the wet street.
// Points come from the same 3D scene (street-points.json), so the glows sit exactly on the lamps and bulbs.
// It pauses off screen and in a hidden tab, and draws nothing at all when reduced motion is asked for.
import pts from '../content/street-points.json'

type P = number[]
export interface StreetPoints { size: number[]; lamps: P[]; bulbs: P[]; sconces: P[]; chimney: P; shop: P[]; lane: P[][]; laneWet: P[]; marquee: P[]; candles: P[]; xmas: P[] }
export interface Street { stop(): void }

const TAU = Math.PI * 2
const seeded = (s: number) => () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5 | 0) >>> 0) / 4294967296
/** Where the image's left/top edge is, as object-position fractions; must match .street img in styles.css. */
export const streetFocus = { desktop: [.5, .62], phone: [.88, .62] }

export function street(cv: HTMLCanvasElement, focus: () => number[], p: StreetPoints = pts as StreetPoints): Street {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return { stop() {} }
  const ctx = cv.getContext('2d')!
  const [IW, IH] = p.size
  let raf = 0, last = 0, T = 0, seen = true, w = 1, h = 1, dpr = 1, s = 1, ox = 0, oy = 0, nextCar = 6, car = -1
  const r = seeded(7)
  // three depths of snow: far flakes are small and slow, near ones big and soft
  const flakes = Array.from({ length: 380 }, (_, i) => {
    const d = i < 220 ? 0 : i < 335 ? 1 : 2
    return { x: r(), y: r(), d, sz: [.8, 1.5, 3][d] * (.7 + r() * .6), v: [.028, .055, .11][d] * (.8 + r() * .4), sw: r() * TAU, a: [.5, .7, .55][d] }
  })
  const twinkle = p.bulbs.map(() => ({ ph: r() * TAU, v: .6 + r() * 1.6 }))
  const xtw = p.xmas.map(() => ({ ph: r() * TAU, v: .4 + r() * 1.2 }))
  const XC = ['255 60 40', '70 255 110', '255 180 60', '90 140 255']
  const puffs = Array.from({ length: 16 }, (_, i) => ({ age: i / 16 * 7, sw: r() * TAU }))

  const at = (q: P) => [ox + q[0] * IW * s, oy + q[1] * IH * s]
  function size() {
    const b = cv.getBoundingClientRect(); if (!b.width || !b.height) return
    dpr = Math.min(devicePixelRatio || 1, 2); w = b.width; h = b.height
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr)
    s = Math.max(w / IW, h / IH); const [fx, fy] = focus()
    ox = (w - IW * s) * fx; oy = (h - IH * s) * fy
  }
  function glow(x: number, y: number, rad: number, rgb: string, a: number) {
    if (a <= 0) return
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, `rgb(${rgb} / ${a})`); g.addColorStop(.35, `rgb(${rgb} / ${a * .35})`); g.addColorStop(1, `rgb(${rgb} / 0)`)
    ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2)
  }
  /** a point along a polyline, t from 0 to 1 */
  const along = (line: P[], t: number) => {
    const f = Math.max(0, Math.min(.9999, t)) * (line.length - 1), i = Math.floor(f), k = f - i
    return [line[i][0] + (line[i + 1][0] - line[i][0]) * k, line[i][1] + (line[i + 1][1] - line[i][1]) * k]
  }

  function frame(now: number) {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(.05, (now - (last || now)) / 1000); last = now
    if (!seen || document.hidden) return
    T += dt
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h)
    const u = IH * s / 1440   // one pixel of the 1440-tall render, on screen
    ctx.globalCompositeOperation = 'lighter'

    // street lamps: a slow, gas-light breath and a halo in the cold air
    p.lamps.forEach((q, i) => { const [x, y] = at(q); glow(x, y, 120 * u, '255 170 90', .16 + .025 * Math.sin(T * .9 + i * 1.7)); glow(x, y, 26 * u, '255 214 150', .3) })
    p.sconces.forEach((q, i) => { const [x, y] = at(q); glow(x, y, 40 * u, '255 178 96', .24 + .06 * Math.sin(T * 2.3 + i) * Math.sin(T * 3.1 + i * 2)) })
    // the bakery window: warm, alive, as if someone just walked past the ovens
    const [a, b] = [at(p.shop[0]), at(p.shop[1])], cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2
    glow(cx, cy, Math.abs(b[0] - a[0]) * .9, '255 150 70', .1 + .04 * Math.sin(T * .7) + .02 * Math.sin(T * 2.9))
    // string lights on the stoop, the window boxes and the little trees
    p.bulbs.forEach((q, i) => { const tw = twinkle[i], [x, y] = at(q), v = .5 + .5 * Math.sin(T * tw.v + tw.ph); glow(x, y, 9 * u, '255 205 130', .25 + .5 * v * v) })
    // the sign: a soft halo, and its bulbs chasing round like an old shop marquee
    const n = p.marquee.length
    p.marquee.forEach((q, i) => { const [x, y] = at(q), on = (Math.floor(T * 3) + i) % 4 < 2 ? 1 : 0; glow(x, y, 11 * u, '255 214 150', .18 + .5 * on) })
    if (n) {
      const xs = p.marquee.map(q => at(q)), x0 = Math.min(...xs.map(q => q[0])), x1 = Math.max(...xs.map(q => q[0])), y0 = Math.min(...xs.map(q => q[1])), y1 = Math.max(...xs.map(q => q[1]))
      glow((x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) * .62, '255 190 110', .08 + .015 * Math.sin(T * 1.3))
    }
    // candles in the upstairs windows, and the coloured lights on the swags and the tree
    p.candles.forEach((q, i) => { const [x, y] = at(q), f = .5 + .3 * Math.sin(T * 9 + i * 3) * Math.sin(T * 5.3 + i); glow(x, y, 14 * u, '255 170 80', .25 + .25 * f) })
    p.xmas.forEach((q, i) => { const tw = xtw[i], [x, y] = at(q), v = .5 + .5 * Math.sin(T * tw.v + tw.ph); glow(x, y, 10 * u, XC[q[2]] ?? XC[2], .15 + .45 * v * v) })

    // now and then a car comes up the street from the avenue: two headlights growing nearer, their glow on the wet road
    if (car < 0 && T > nextCar) car = 0
    if (car >= 0) {
      car += dt / 10
      const fade = Math.min(1, car * 5), t = car
      const [lx, ly] = at(along(p.lane.map(l => l[0]), t)), [rx, ry] = at(along(p.lane.map(l => l[1]), t)), [wx, wy] = at(along(p.laneWet, t))
      const span = Math.max(4, Math.hypot(rx - lx, ry - ly))
      for (const [x, y] of [[lx, ly], [rx, ry]]) { glow(x, y, span * 1.3, '255 236 205', .28 * fade); glow(x, y, span * .28, '255 252 240', .95 * fade) }
      glow((lx + rx) / 2, (ly + ry) / 2, span * 2.6, '255 226 180', .06 * fade)
      ctx.save(); ctx.translate(wx, wy); ctx.scale(.6, 2.6); glow(0, 0, span * 1.6, '255 214 160', .3 * fade); ctx.restore()
      if (car >= 1) { car = -1; nextCar = T + 16 + r() * 18 }
    }

    ctx.globalCompositeOperation = 'source-over'
    // the chimney's plume, drifting with the wind
    const [chx, chy] = at(p.chimney)
    if (chy > -40 * u) for (const pf of puffs) {
      pf.age = (pf.age + dt) % 7; const k = pf.age / 7
      const x = chx + (k * 120 + Math.sin(T * .6 + pf.sw) * 10 * k) * u, y = chy - k * 170 * u, rad = (14 + k * 70) * u
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, `rgb(190 196 214 / ${.16 * Math.sin(k * Math.PI)})`); g.addColorStop(1, 'rgb(190 196 214 / 0)')
      ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2)
    }
    // snow
    for (const f of flakes) {
      f.y += f.v * dt; f.sw += dt * .8
      if (f.y > 1.02) { f.y = -.02; f.x = r() }
      const x = (f.x + Math.sin(f.sw) * .006 * (f.d + 1)) * w, y = f.y * h, z = f.sz * Math.max(.8, u * 1.4)
      if (f.d === 2) { const g = ctx.createRadialGradient(x, y, 0, x, y, z * 1.6); g.addColorStop(0, `rgb(240 244 255 / ${f.a})`); g.addColorStop(1, 'rgb(240 244 255 / 0)'); ctx.fillStyle = g; ctx.fillRect(x - z * 2, y - z * 2, z * 4, z * 4) }
      else { ctx.fillStyle = `rgb(236 240 252 / ${f.a})`; ctx.beginPath(); ctx.arc(x, y, z * .5, 0, TAU); ctx.fill() }
    }
  }

  const ro = new ResizeObserver(size); ro.observe(cv)
  const io = new IntersectionObserver(e => { seen = e[0].isIntersecting }); io.observe(cv)
  size(); raf = requestAnimationFrame(frame)
  return { stop() { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect() } }
}
