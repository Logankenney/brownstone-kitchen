// The home page film: a cabin bakery on a dock over a lake in the pine woods, painted live on a canvas.
// Nothing is downloaded. The light follows the hour (New York time unless one is chosen), the water mirrors the shore
// row by row, and the still layers (woods, cabin, foreground) are repainted only when the light changes.
type RGB = [number, number, number]
interface Pal { top: RGB; low: RGB; far: RGB; near: RGB; stars: number; lamp: number }
interface Layers { pal: Pal; far: HTMLCanvasElement; hut: HTMLCanvasElement; fg: HTMLCanvasElement }
export interface Film { setHour(h: number | null): void; stop(): void }

const W = 1600, H = 900, HY = 540           // the scene's own units; HY is the far shoreline
const WY = 648                              // waterline under the dock
const HX = 600, HT = 380, HW = 680, HH = 270 // the box the cabin and dock are painted in
const TAU = Math.PI * 2

const NIGHT: Pal = { top: [9, 14, 32], low: [30, 44, 72], far: [26, 38, 58], near: [7, 12, 16], stars: 1, lamp: 1 }
const DAWN: Pal = { top: [52, 70, 112], low: [246, 182, 134], far: [118, 112, 136], near: [24, 34, 36], stars: .12, lamp: .95 }
const DAY: Pal = { top: [86, 146, 194], low: [212, 230, 234], far: [122, 150, 158], near: [34, 60, 46], stars: 0, lamp: .4 }
const DUSK: Pal = { top: [48, 46, 96], low: [242, 138, 92], far: [98, 78, 112], near: [18, 24, 30], stars: .3, lamp: 1 }
const KEYS: [number, Pal][] = [[0, NIGHT], [5.6, NIGHT], [7.2, DAWN], [9.6, DAY], [15, DAY], [16.6, DUSK], [18.2, NIGHT], [24, NIGHT]]

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const css = (c: RGB, a = 1) => `rgb(${c[0] | 0} ${c[1] | 0} ${c[2] | 0} / ${a})`
const lerpPal = (a: Pal, b: Pal, t: number): Pal => ({ top: mix(a.top, b.top, t), low: mix(a.low, b.low, t), far: mix(a.far, b.far, t), near: mix(a.near, b.near, t),
  stars: a.stars + (b.stars - a.stars) * t, lamp: a.lamp + (b.lamp - a.lamp) * t })
function palAt(h: number): Pal {
  const i = KEYS.findIndex(k => k[0] > h), [h0, a] = KEYS[i - 1], [h1, b] = KEYS[i]
  const t = (h - h0) / (h1 - h0)
  return lerpPal(a, b, t * t * (3 - 2 * t))
}
export const newYorkHour = () => { const [h, m] = new Date().toLocaleTimeString('en-GB', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit' }).split(':').map(Number); return (h % 24) + m / 60 }
/** The same numbers every time, so the woods don't reshuffle between repaints. */
const seeded = (s: number) => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
const WOOD: RGB = [104, 66, 42], AMBER: RGB = [255, 190, 104], EMBER: RGB = [236, 122, 46]

function sheet(w: number, h: number, k: number, ox = 0, oy = 0): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas'); c.width = Math.ceil(w * k); c.height = Math.ceil(h * k)
  const x = c.getContext('2d')!; x.setTransform(k, 0, 0, k, -ox * k, -oy * k); return [c, x]
}
function pine(x: CanvasRenderingContext2D, px: number, base: number, h: number, col: string, r: () => number) {
  const tiers = 6 + (h / 60 | 0), w = h * (.17 + r() * .05)
  x.fillStyle = col; x.fillRect(px - h * .012, base - h * .2, h * .024, h * .2)
  x.beginPath()
  for (let i = 0; i < tiers; i++) {
    const f = i / tiers, y0 = base - h + f * h * .86, y1 = y0 + h * .86 / tiers * 1.9, tw = w * (.16 + f * .84) * (.9 + r() * .2), lean = (r() - .5) * tw * .2
    x.moveTo(px, y0); x.lineTo(px + tw + lean, y1); x.quadraticCurveTo(px, y1 - h * .035, px - tw + lean, y1); x.closePath()
  }
  x.fill()
}
const ridge = (px: number, s: number) => .5 * Math.sin(px * .0041 + s) + .3 * Math.sin(px * .0113 + s * 2.3) + .14 * Math.sin(px * .031 + s * 4.1) + .06 * Math.sin(px * .083 + s)
const ground = (px: number) => px < 600 ? HY - 30 * clamp(1 - px / 560) ** 1.5 : HY - 26 * clamp((px - 1190) / 410) ** 1.2

function paintFar(p: Pal, k: number) {
  const [c, x] = sheet(W, HY, k), r = seeded(7)
  for (const [s, base, amp, tone] of [[1.7, HY - 150, 150, .6], [4.2, HY - 70, 110, .3]] as const) {
    x.fillStyle = css(mix(p.far, p.low, tone)); x.beginPath(); x.moveTo(0, HY)
    for (let px = 0; px <= W; px += 8) x.lineTo(px, base - amp * (ridge(px, s) * .5 + .32))
    x.lineTo(W, HY); x.fill()
  }
  const haze = x.createLinearGradient(0, HY - 150, 0, HY); haze.addColorStop(0, css(p.low, 0)); haze.addColorStop(1, css(p.low, .55))
  x.fillStyle = haze; x.fillRect(0, HY - 150, W, 150)
  const shore = css(mix(p.near, p.far, .62))
  for (let px = -10; px < W + 10; px += 7 + r() * 9) pine(x, px, HY + 1, 16 + r() * 30, shore, r)
  for (const [tone, hMin, hMax, gap] of [[.38, 120, 240, 24], [.14, 170, 330, 38]] as const) {
    const col = css(mix(p.near, p.far, tone))
    x.fillStyle = col; x.beginPath(); x.moveTo(0, HY)
    for (let px = 0; px <= W; px += 10) x.lineTo(px, ground(px))
    x.lineTo(W, HY); x.fill()
    for (let px = -20; px < W + 20; px += gap * (.6 + r() * .9)) {
      if (px > 560 - tone * 200 && px < 1180 + tone * 120) continue
      pine(x, px, ground(px) + 4, hMin + r() * (hMax - hMin), col, r)
    }
  }
  x.fillStyle = css(p.near, .55); x.fillRect(0, HY - 2.5, W, 2.5)
  return c
}

// Where the lit things are, shared by the still cabin and the moving light on it.
const WIN = { x: 968, y: 548, w: 102, h: 58 }, WIN2 = { x: 1128, y: 552, w: 38, h: 44 }, LANTERN = { x: 654, y: 585 }, CHIMNEY = { x: 1135, y: 410 }
const bulbs = Array.from({ length: 11 }, (_, i) => ({ x: 934 + i * 26.2, y: 537 + Math.sin(i / 10 * Math.PI) * 5 }))

function paintHut(p: Pal, k: number) {
  const [c, x] = sheet(HW, HH, k, HX, HT)
  const amb = clamp((p.top[1] - 14) / 132) * .85 + .15
  const wood = mix(p.near, WOOD, .3 + amb * .6), dark = mix(p.near, [52, 36, 28], .15 + amb * .55), roof = mix(p.near, [58, 62, 70], .25 + amb * .5), rim = css(p.low, .35 + amb * .25)
  // stilts, braces, deck and the dock out to the lantern
  x.fillStyle = css(dark)
  for (let px = 650; px <= 1232; px += 48.5) x.fillRect(px, 634, 5, WY - 632)
  x.strokeStyle = css(dark); x.lineWidth = 2.4; x.beginPath()
  for (let px = 941; px < 1180; px += 97) { x.moveTo(px + 2, 637); x.lineTo(px + 50, WY); x.moveTo(px + 99, 637); x.lineTo(px + 50, WY) }
  x.stroke()
  x.fillStyle = css(mix(dark, wood, .5)); x.fillRect(640, 630, 196, 6); x.fillRect(830, 628, 408, 9)
  x.fillStyle = rim; x.fillRect(640, 630, 196, 1.2); x.fillRect(830, 628, 408, 1.2)
  // walls
  x.fillStyle = css(wood); x.fillRect(940, 524, 250, 104)
  x.strokeStyle = css(dark, .55); x.lineWidth = 1; x.beginPath()
  for (let y = 533; y < 628; y += 9.5) { x.moveTo(940, y); x.lineTo(1190, y) }
  x.stroke()
  x.fillStyle = css(dark, .6); x.fillRect(940, 524, 250, 10)
  x.fillStyle = css(dark); x.fillRect(936, 522, 7, 106); x.fillRect(1187, 522, 7, 106)
  // chimney behind the roof edge, then the roof and its shingle courses
  const stone = mix(p.near, [112, 108, 104], amb * .75)
  x.fillStyle = css(stone); x.fillRect(1120, 414, 30, 70); x.fillStyle = css(mix(stone, p.near, .4)); x.fillRect(1116, 410, 38, 7)
  x.strokeStyle = css(p.near, .4); x.beginPath(); for (let y = 426; y < 480; y += 9) { x.moveTo(1120, y); x.lineTo(1150, y) } x.stroke()
  x.fillStyle = css(roof); x.beginPath(); x.moveTo(920, 530); x.lineTo(962, 450); x.lineTo(1168, 450); x.lineTo(1210, 530); x.closePath(); x.fill()
  x.strokeStyle = css(p.near, .35); x.beginPath()
  for (let i = 1; i < 7; i++) { const f = i / 7; x.moveTo(962 - 42 * f, 450 + 80 * f); x.lineTo(1168 + 42 * f, 450 + 80 * f) }
  x.stroke()
  x.strokeStyle = rim; x.lineWidth = 1.6; x.beginPath(); x.moveTo(962, 450); x.lineTo(1168, 450); x.stroke()
  x.fillStyle = css(dark); x.fillRect(916, 528, 298, 5)
  // window and door openings (the light is painted each frame), the bread shelf, the door
  x.fillStyle = css(mix(dark, [0, 0, 0], .4))
  x.fillRect(WIN.x - 5, WIN.y - 5, WIN.w + 10, WIN.h + 10); x.fillRect(WIN2.x - 4, WIN2.y - 4, WIN2.w + 8, WIN2.h + 8)
  x.fillStyle = css(mix(wood, dark, .55)); x.fillRect(1084, 560, 32, 68)
  x.fillStyle = css(dark); x.fillRect(960, 610, 118, 4); x.fillRect(970, 614, 3, 9); x.fillRect(1065, 614, 3, 9)
  // the lantern post at the end of the dock
  x.fillRect(652, 592, 4, 40); x.fillRect(646, 578, 16, 3); x.fillRect(647, 592, 14, 2)
  // someone on the end of the dock with a mug, and the dog
  const fig = css(mix(p.near, [46, 34, 34], amb * .7))
  x.fillStyle = fig; x.strokeStyle = fig; x.lineCap = 'round'
  x.beginPath(); x.arc(694, 601, 5.6, 0, TAU); x.fill()
  x.beginPath(); x.roundRect(688, 607, 12.5, 24, 5); x.fill()
  x.lineWidth = 5; x.beginPath(); x.moveTo(691, 630); x.lineTo(680, 631); x.lineTo(678.5, 645); x.moveTo(695, 630); x.lineTo(685, 631.5); x.lineTo(684, 645.5); x.stroke()
  x.lineWidth = 3.2; x.beginPath(); x.moveTo(691, 613); x.lineTo(683, 620); x.lineTo(678, 616); x.stroke()
  x.fillRect(674.5, 612, 4.5, 5.5)
  x.beginPath(); x.ellipse(717, 623, 8.5, 6.5, -.25, 0, TAU); x.fill()
  x.beginPath(); x.ellipse(711, 612.5, 4.6, 4.2, 0, 0, TAU); x.fill()
  x.beginPath(); x.moveTo(707, 611); x.lineTo(701.5, 613.5); x.lineTo(707, 615.5); x.moveTo(712, 609); x.lineTo(714.5, 603.5); x.lineTo(715.5, 610); x.fill()
  x.fillRect(711, 620, 3.2, 10)
  return c
}

function bough(x: CanvasRenderingContext2D, x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, r: () => number) {
  x.lineWidth = 3; x.beginPath(); x.moveTo(x0, y0); x.quadraticCurveTo(cx, cy, x1, y1); x.stroke()
  x.lineWidth = 1.5; x.beginPath()
  for (let i = 0; i <= 44; i++) {
    const t = i / 44, u = 1 - t, bx = u * u * x0 + 2 * u * t * cx + t * t * x1, by = u * u * y0 + 2 * u * t * cy + t * t * y1
    for (let n = 0; n < 7; n++) { const a = Math.PI / 2 + (r() - .5) * 2.5, len = (18 + r() * 26) * (1 - t * .45); x.moveTo(bx, by); x.lineTo(bx + Math.cos(a) * len, by + Math.sin(a) * len) }
  }
  x.stroke()
}
function paintFg(p: Pal, k: number) {
  const [c, x] = sheet(W, H, k), r = seeded(21), col = css(mix(p.near, [0, 0, 0], .45))
  x.strokeStyle = col; x.fillStyle = col; x.lineCap = 'round'
  bough(x, -30, 20, 190, 40, 430, 170, r); bough(x, -30, 110, 120, 150, 280, 290, r); bough(x, 60, -20, 300, -10, 560, 70, r)
  bough(x, 1640, 10, 1440, 30, 1230, 150, r); bough(x, 1640, 120, 1520, 160, 1400, 280, r)
  x.beginPath(); x.moveTo(-10, H + 10); x.lineTo(-10, 806); x.bezierCurveTo(160, 796, 360, 842, 560, H + 10); x.fill()
  x.beginPath(); x.moveTo(W + 10, H + 10); x.lineTo(W + 10, 838); x.bezierCurveTo(1520, 834, 1440, 870, 1380, H + 10); x.fill()
  for (let i = 0; i < 64; i++) {
    const right = i > 46, bx = right ? 1400 + r() * 200 : r() * 500, by = H - 20 - r() * 40, h = 60 + r() * 130, bend = (r() - .4) * 46
    x.lineWidth = 1.4 + r() * 1.4; x.beginPath(); x.moveTo(bx, by); x.quadraticCurveTo(bx + bend * .3, by - h * .6, bx + bend, by - h); x.stroke()
    if (i % 5 === 0) { x.lineWidth = 6; x.beginPath(); x.moveTo(bx + bend * .86, by - h * .9); x.lineTo(bx + bend * .66, by - h * .7); x.stroke() }
  }
  return c
}

export function lake(cv: HTMLCanvasElement, still = matchMedia('(prefers-reduced-motion: reduce)').matches): Film {
  const ctx = cv.getContext('2d')!
  let k = 1, ox = 0, oy = 0, cur: Layers | undefined, old: Layers | undefined, fade = 1, chosen: number | null = null, shown = -1
  let raf = 0, last = 0, T = 0, boot = still ? 1 : 0, seen = true, mx = 0, my = 0, top = sheet(1, 1, 1), hutF = sheet(1, 1, 1)
  const r = seeded(3)
  const stars = Array.from({ length: 130 }, () => ({ x: r() * W, y: r() * (HY - 90), s: .5 + r() * 1.1, p: r() * TAU, v: .6 + r() * 1.8 }))
  const clouds = Array.from({ length: 5 }, (_, i) => ({ x: r() * W, y: 60 + i * 44 + r() * 30, w: 150 + r() * 170, v: 3 + r() * 4 }))
  const smoke = Array.from({ length: 26 }, (_, i) => ({ age: i / 26 * 9, sway: r() * TAU, drift: 9 + r() * 9 }))
  const glints = Array.from({ length: 46 }, () => ({ x: r() * W, d: r() ** 1.6, p: r() * TAU, v: .7 + r() * 1.6 }))
  const mist = Array.from({ length: 6 }, () => ({ x: r() * W, y: HY - 14 + r() * 46, w: 260 + r() * 300, v: 5 + r() * 8 }))
  const flies = Array.from({ length: 18 }, () => ({ x: r() < .6 ? r() * 520 : 1240 + r() * 340, y: 600 + r() * 250, p: r() * TAU, v: .3 + r() * .5 }))
  const hour = () => chosen ?? newYorkHour()

  function build(h: number) {
    shown = Math.round(h * 10) / 10
    const pal = palAt(clamp(h, 0, 23.99))
    old = cur && fade >= 1 ? cur : old; cur = { pal, far: paintFar(pal, k), hut: paintHut(pal, k), fg: paintFg(pal, k) }
    fade = old && !still ? 0 : 1
  }
  function size() {
    const b = cv.getBoundingClientRect(); if (!b.width || !b.height) return
    const s = Math.max(b.width / W, b.height / H), dpr = Math.min(devicePixelRatio || 1, 2, 1.5 / s)
    cv.width = Math.round(b.width * dpr); cv.height = Math.round(b.height * dpr); k = s * dpr
    ox = clamp(cv.width * .64 - 1010 * k, cv.width - W * k, 0); oy = cv.height - H * k
    top = sheet(W, HY, k / 2); hutF = sheet(HW, HH, k, HX, HT); old = cur = undefined; build(hour()); if (still) frame(0)
  }

  function sky(x: CanvasRenderingContext2D, p: Pal, h: number) {
    const g = x.createLinearGradient(0, 0, 0, HY); g.addColorStop(0, css(p.top)); g.addColorStop(.62, css(mix(p.top, p.low, .55))); g.addColorStop(1, css(p.low))
    x.fillStyle = g; x.fillRect(0, 0, W, HY)
    if (p.stars > .02) for (const s of stars) { x.fillStyle = `rgb(255 250 235 / ${p.stars * (.45 + .4 * Math.sin(T * s.v + s.p))})`; x.fillRect(s.x, s.y, s.s, s.s) }
    if (p.stars > .5) { x.fillStyle = `rgb(255 248 226 / ${p.stars})`; x.beginPath(); x.arc(330, 150, 22, 0, TAU); x.fill(); x.fillStyle = css(mix(p.top, p.low, .12)); x.beginPath(); x.arc(340, 144, 20, 0, TAU); x.fill() }
    const d = (h - 7.1) / 9.7
    if (d > -.08 && d < 1.08) {
      const sx = 760 - d * 400, sy = HY + 14 - Math.sin(clamp(d) * Math.PI) * 720, lowSun = clamp(1 - (HY - sy) / 420)
      const sg = x.createRadialGradient(sx, sy, 0, sx, sy, 460); sg.addColorStop(0, `rgb(255 226 170 / ${.2 + .6 * lowSun})`); sg.addColorStop(.25, `rgb(255 186 120 / ${.34 * lowSun})`); sg.addColorStop(1, 'rgb(255 170 110 / 0)')
      x.fillStyle = sg; x.fillRect(0, 0, W, HY)
      x.fillStyle = 'rgb(255 244 214)'; x.beginPath(); x.arc(sx, sy, 25, 0, TAU); x.fill()
    }
    for (const c of clouds) {
      const cx = (c.x + T * c.v) % (W + 500) - 250
      x.fillStyle = css(mix(mix(p.top, p.low, .75), [255, 255, 255], .3 * (1 - p.stars)), .34)
      for (let i = 0; i < 5; i++) { x.beginPath(); x.ellipse(cx + (i - 2) * c.w * .23, c.y + (i % 2) * 7, c.w * .3, 11 + (i % 3) * 5, 0, 0, TAU); x.fill() }
    }
  }
  /** Mirrors a painted sheet into the water one thin row at a time, each row pushed sideways by the ripples. */
  function mirror(src: HTMLCanvasElement, sk: number, x: number, w: number, line: number, wy: number, depth: number, a: number) {
    // whole device pixels, so the rows neither gap nor overlap
    const y0 = Math.round(oy + wy * k), rows = Math.round(depth * k)
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = a
    for (let y = 0; y < rows; y += 2) {
      const v = y / k, sy = (line - v * 1.08) * sk - 2.2 * sk / k; if (sy < 0) break
      const dx = Math.sin(v * .19 + T * 1.6) * (.6 + v * .03) + Math.sin(v * .043 - T * .9) * (1 + v * .045)
      ctx.drawImage(src, 0, sy, src.width, Math.max(1, 2.2 * sk / k), Math.round(ox + (x + dx) * k), y0 + y, Math.round(w * k), 2)
    }
    ctx.globalAlpha = 1; ctx.setTransform(k, 0, 0, k, ox, oy)
  }
  const glow = (x: CanvasRenderingContext2D, gx: number, gy: number, rad: number, c: RGB, a: number) => {
    const g = x.createRadialGradient(gx, gy, 0, gx, gy, rad); g.addColorStop(0, css(c, a)); g.addColorStop(1, css(c, 0)); x.fillStyle = g; x.fillRect(gx - rad, gy - rad, rad * 2, rad * 2)
  }
  /** The moving parts of the cabin: firelight in the windows, the baker at the oven, loaves on the sill, lantern, bulbs, the rowboat. */
  function hutLive(p: Pal) {
    const [c, x] = hutF, lamp = (.42 + .58 * p.lamp) * clamp(boot * 1.6), flick = .9 + .1 * Math.sin(T * 9.1) * Math.sin(T * 3.7)
    x.clearRect(HX, HT, HW, HH)
    if (old && fade < 1) x.drawImage(old.hut, HX, HT, HW, HH)
    x.globalAlpha = fade; x.drawImage(cur!.hut, HX, HT, HW, HH); x.globalAlpha = 1
    for (const w of [WIN, WIN2]) {
      const g = x.createRadialGradient(w.x + w.w * .7, w.y + w.h * .6, 4, w.x + w.w * .5, w.y + w.h * .5, w.w * .8)
      g.addColorStop(0, css(mix(AMBER, [255, 240, 190], .5), lamp)); g.addColorStop(.5, css(AMBER, lamp * flick)); g.addColorStop(1, css(EMBER, lamp * .92))
      x.fillStyle = g; x.fillRect(w.x, w.y, w.w, w.h)
    }
    // the oven mouth, and the baker working the peel in front of it
    x.fillStyle = css([255, 232, 160], lamp * flick); x.beginPath(); x.arc(WIN.x + 80, WIN.y + 44, 15, Math.PI, 0); x.lineTo(WIN.x + 95, WIN.y + 58); x.lineTo(WIN.x + 65, WIN.y + 58); x.fill()
    const sway = Math.sin(T * .55), bx = WIN.x + 36 + sway * 9, reach = clamp(Math.sin(T * .55 - .9) * 1.4)
    x.save(); x.beginPath(); x.rect(WIN.x, WIN.y, WIN.w, WIN.h); x.clip()
    x.fillStyle = x.strokeStyle = 'rgb(46 26 18 / .92)'; x.lineCap = 'round'
    x.beginPath(); x.arc(bx, WIN.y + 19, 8, 0, TAU); x.fill()
    x.beginPath(); x.roundRect(bx - 8, WIN.y + 10, 16, 5, 3); x.fill()
    x.beginPath(); x.roundRect(bx - 12, WIN.y + 29, 24, 40, 9); x.fill()
    x.lineWidth = 5; x.beginPath(); x.moveTo(bx + 8, WIN.y + 36); x.lineTo(bx + 20 + reach * 6, WIN.y + 42); x.stroke()
    x.lineWidth = 2; x.beginPath(); x.moveTo(bx + 12, WIN.y + 41); x.lineTo(bx + 34 + reach * 16, WIN.y + 44); x.stroke()
    x.beginPath(); x.ellipse(bx + 38 + reach * 16, WIN.y + 44, 8, 3, 0, 0, TAU); x.fill()
    x.restore()
    x.fillStyle = css(mix(cur!.pal.near, [70, 46, 32], .6))
    x.fillRect(WIN.x + WIN.w / 2 - 1.5, WIN.y, 3, WIN.h); x.fillRect(WIN.x, WIN.y + WIN.h / 2 - 1.5, WIN.w, 3); x.fillRect(WIN2.x + WIN2.w / 2 - 1.2, WIN2.y, 2.4, WIN2.h); x.fillRect(WIN2.x, WIN2.y + 20, WIN2.w, 2.4)
    x.fillStyle = css(AMBER, lamp); x.beginPath(); x.arc(1100, 580, 6, 0, TAU); x.fill()
    for (const lx of [988, 1019, 1050]) {   // loaves cooling on the sill
      x.fillStyle = css(mix([150, 92, 46], [222, 160, 92], lamp * .5)); x.beginPath(); x.ellipse(lx, 604, 13, 7.5, 0, 0, TAU); x.fill()
      x.strokeStyle = 'rgb(255 226 176 / .7)'; x.lineWidth = 1.1; x.beginPath(); x.moveTo(lx - 6, 602); x.quadraticCurveTo(lx, 598, lx + 7, 603); x.stroke()
    }
    x.fillStyle = css(mix(AMBER, [255, 244, 200], .4), lamp); x.fillRect(648.5, 581, 11, 11)
    bulbs.forEach((b, i) => { if (boot * 14 > i + 3) { x.fillStyle = css([255, 222, 150], .35 + .65 * p.lamp); x.beginPath(); x.arc(b.x, b.y, 2.1, 0, TAU); x.fill() } })
    const bob = Math.sin(T * .8) * 1.1, tilt = Math.sin(T * .6) * .018   // the rowboat, tied to the dock
    x.save(); x.translate(766, WY - 3 + bob); x.rotate(tilt)
    x.fillStyle = css(mix(cur!.pal.near, [86, 52, 36], .55)); x.beginPath(); x.moveTo(-46, -7); x.quadraticCurveTo(-34, 6, -18, 6); x.lineTo(24, 6); x.quadraticCurveTo(42, 5, 50, -8); x.closePath(); x.fill()
    x.fillStyle = css(cur!.pal.low, .5); x.fillRect(-45, -8, 94, 1.4)
    x.restore()
    x.strokeStyle = css(cur!.pal.near, .8); x.lineWidth = .8; x.beginPath(); x.moveTo(722, WY - 9 + bob); x.quadraticCurveTo(708, 644, 700, 634); x.stroke()
    return c
  }

  function frame(now: number) {
    raf = still ? 0 : requestAnimationFrame(frame)
    const dt = Math.min(.1, (now - last) / 1000 || 0)
    if (!still && (dt < .03 || !seen || document.hidden)) { if (dt >= .03) last = now; return }
    last = now; T += dt; boot = Math.min(1, boot + dt / 2.4)
    const h = hour(); if (!cur || Math.abs(h - shown) >= .1) build(h)
    if (!cur) return
    fade = Math.min(1, fade + dt / 1.4)
    const p = old && fade < 1 ? lerpPal(old.pal, cur.pal, fade) : cur.pal, hh = old && fade < 1 ? shown : h
    const layer = (x: CanvasRenderingContext2D, pick: (l: Layers) => HTMLCanvasElement, dx: number, dy: number, w: number, hgt: number) => {
      if (old && fade < 1) x.drawImage(pick(old), dx, dy, w, hgt)
      x.globalAlpha = fade; x.drawImage(pick(cur!), dx, dy, w, hgt); x.globalAlpha = 1
    }
    ctx.setTransform(k, 0, 0, k, ox, oy)
    sky(ctx, p, hh); layer(ctx, l => l.far, 0, 0, W, HY)
    const tx = top[1]; sky(tx, p, hh); layer(tx, l => l.far, 0, 0, W, HY)
    // water: the mirrored shore, sunk into the lake's own colour, then light on the surface
    const deep = mix(p.top, [6, 16, 22], .62)
    ctx.fillStyle = css(deep); ctx.fillRect(0, HY, W, H - HY)
    mirror(top[0], k / 2, -24, W + 48, HY, HY, H - HY, .92)
    const wg = ctx.createLinearGradient(0, HY, 0, H); wg.addColorStop(0, css(deep, .12)); wg.addColorStop(.5, css(deep, .42)); wg.addColorStop(1, css(deep, .8))
    ctx.fillStyle = wg; ctx.fillRect(0, HY, W, H - HY)
    for (const g of glints) {
      const a = Math.sin(T * g.v + g.p); if (a < .35) continue
      const y = HY + 8 + g.d * (H - HY - 16), len = 10 + g.d * 46
      ctx.fillStyle = css(mix(p.low, [255, 255, 255], .3), (a - .35) * .5 * (1 - g.d * .5)); ctx.fillRect((g.x + T * 4) % W, y, len, .8 + g.d * 1.4)
    }
    const fog = .1 + .22 * clamp(1 - Math.abs(hh - 7.4) / 2.6) + .08 * p.stars
    for (const m of mist) { const x = (m.x + T * m.v) % (W + 800) - 400, g = ctx.createRadialGradient(x, m.y, 0, x, m.y, m.w); g.addColorStop(0, css(mix(p.low, [255, 255, 255], .5), fog)); g.addColorStop(1, css(p.low, 0))
      ctx.save(); ctx.translate(0, m.y); ctx.scale(1, .1); ctx.translate(0, -m.y); ctx.fillStyle = g; ctx.fillRect(x - m.w, m.y - m.w, m.w * 2, m.w * 2); ctx.restore() }
    // the cabin, its reflection, and the firelight it throws
    const hut = hutLive(p), lamp = (.42 + .58 * p.lamp) * clamp(boot * 1.6), dim = .35 + .65 * p.lamp
    mirror(hut, k, HX, HW, WY - HT, WY, 236, .62)
    ctx.globalCompositeOperation = 'lighter'
    for (const [lx, w, a] of [[WIN.x + 51, 46, .3], [WIN2.x + 19, 18, .2], [LANTERN.x, 9, .24]] as const) {
      const g = ctx.createLinearGradient(0, WY, 0, WY + 230); g.addColorStop(0, css(AMBER, a * lamp * dim)); g.addColorStop(1, css(EMBER, 0)); ctx.fillStyle = g
      for (let v = 0; v < 230; v += 3) ctx.fillRect(lx - w + Math.sin(v * .16 + T * 1.9) * (2 + v * .045), WY + v, w * 2, 3.05)
    }
    ctx.globalCompositeOperation = 'source-over'
    ctx.drawImage(hut, HX, HT, HW, HH)
    ctx.globalCompositeOperation = 'lighter'
    glow(ctx, WIN.x + 51, WIN.y + 30, 170, AMBER, .3 * lamp * dim); glow(ctx, WIN2.x + 19, WIN2.y + 22, 80, AMBER, .22 * lamp * dim); glow(ctx, LANTERN.x, LANTERN.y + 2, 74, AMBER, .42 * lamp * dim)
    bulbs.forEach((b, i) => { if (boot * 14 > i + 3) glow(ctx, b.x, b.y, 13, AMBER, .34 * dim) })
    ctx.globalCompositeOperation = 'source-over'
    // chimney smoke, steam off the loaves and the mug
    const puff = mix(mix(p.top, p.low, .6), [236, 236, 240], .45 + .25 * (1 - p.stars))
    for (const s of smoke) {
      s.age = (s.age + dt) % 9; const f = s.age / 9, x = CHIMNEY.x - s.drift * s.age * (1 + f) + Math.sin(s.age * .9 + s.sway) * 7, y = CHIMNEY.y - 6 - 21 * s.age - f * f * 30
      glow(ctx, x, y, 7 + f * 42, puff, .3 * Math.sin(Math.min(1, f * 6) * Math.PI / 2) * (1 - f) ** 1.3)
    }
    ctx.strokeStyle = css([255, 246, 230], .3 * (.5 + .5 * lamp)); ctx.lineWidth = 1.1; ctx.lineCap = 'round'; ctx.beginPath()
    for (const [sx, sy, hgt] of [[988, 594, 22], [1019, 594, 26], [1050, 594, 20], [676.5, 610, 12]] as const)
      for (let i = 0; i <= 8; i++) { const f = i / 8, x = sx + Math.sin(f * 5 + T * 1.4 + sx) * 3 * f, y = sy - f * hgt; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y) }
    ctx.stroke()
    // birds by day, fireflies after dark
    const day = clamp(1 - p.stars * 4)
    if (day > .05) {
      ctx.strokeStyle = css(p.near, .7 * day); ctx.lineWidth = 1.5; ctx.beginPath()
      for (let i = 0; i < 5; i++) { const x = (T * 26 + i * 37) % (W + 300) - 150 + (i % 2) * 14, y = 190 + i * 13 + Math.sin(T * .4 + i) * 16, flap = Math.sin(T * 7 + i * 1.7) * 5
        ctx.moveTo(x - 9, y - flap); ctx.quadraticCurveTo(x - 4, y - 2, x, y + 2); ctx.quadraticCurveTo(x + 4, y - 2, x + 9, y - flap) }
      ctx.stroke()
    }
    const px = mx * 16, py = my * 8
    layer(ctx, l => l.fg, -24 + px, -14 + py, W + 48, H + 28)
    const night = clamp((p.stars - .1) * 2.2)
    if (night > .05) { ctx.globalCompositeOperation = 'lighter'
      for (const f of flies) glow(ctx, f.x + Math.sin(T * f.v + f.p) * 38 + px, f.y + Math.cos(T * f.v * 1.3 + f.p) * 24 + py, 8, [222, 240, 130], night * .8 * clamp(Math.sin(T * 1.6 * f.v + f.p * 3) * 1.6))
      ctx.globalCompositeOperation = 'source-over' }
    if (fade >= 1) old = undefined
  }

  const ro = new ResizeObserver(size); ro.observe(cv)
  const io = new IntersectionObserver(e => { seen = e[0].isIntersecting }); io.observe(cv)
  const move = (e: PointerEvent) => { const b = cv.getBoundingClientRect(); mx = clamp((e.clientX - b.left) / b.width, 0, 1) - .5; my = clamp((e.clientY - b.top) / b.height, 0, 1) - .5 }
  if (!still) { addEventListener('pointermove', move, { passive: true }); raf = requestAnimationFrame(frame) }
  return {
    setHour(h) { chosen = h; if (cur) { build(hour()); if (still) frame(0) } },
    stop() { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); removeEventListener('pointermove', move) },
  }
}
