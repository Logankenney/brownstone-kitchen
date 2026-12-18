import type { ReactNode } from 'react'
import type { Product } from '../lib/types'

// The rack under each item: one little picture for each one left, sitting on a wooden shelf.
// Logan 2026-12-18: "make the image more life like", "make all of them better for every product". Each product has its own
// drawing here, shaded with light from the upper left, a soft shadow where it sits, and the details that tell one apart
// (flour and an ear on the country loaf, dimples and salt on the focaccia, the spice on each cracker, brine in the jars).
// Every drawing is made in this file on a 48 by 44 grid, standing on the line y = 42: nothing is downloaded.
// The garland between items still uses the small flat drawings in content/dividers.tsx.

/** a repeatable scatter, so every copy of a product is drawn the same and nothing changes between renders */
const scatter = (seed: number, n: number, x0: number, y0: number, w: number, h: number) => {
  let s = seed
  const r = () => (s = (s * 9301 + 49297) % 233280) / 233280
  return Array.from({ length: n }, () => [x0 + r() * w, y0 + r() * h, r()] as const)
}
const round = { fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
const shadow = (rx = 19, cx = 24) => <ellipse cx={cx} cy="42" rx={rx} ry="2.4" fill="url(#rk-shadow)" />

/** The gradients the drawings share. One copy per rack; identical copies in other racks are harmless. */
export function RackDefs() {
  return <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false"><defs>
    <radialGradient id="rk-shadow"><stop offset="0" stopColor="#2a160a" stopOpacity=".42" /><stop offset="1" stopColor="#2a160a" stopOpacity="0" /></radialGradient>
    <radialGradient id="rk-crust" cx=".38" cy=".3" r=".85"><stop offset="0" stopColor="#e9b06a" /><stop offset=".45" stopColor="#c47a34" /><stop offset=".85" stopColor="#8e4b1c" /><stop offset="1" stopColor="#6b3512" /></radialGradient>
    <radialGradient id="rk-flour" cx=".45" cy=".4" r=".6"><stop offset="0" stopColor="#fbf6ea" stopOpacity=".85" /><stop offset=".6" stopColor="#f5ecda" stopOpacity=".45" /><stop offset="1" stopColor="#f5ecda" stopOpacity="0" /></radialGradient>
    <linearGradient id="rk-ear" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f3d7a2" /><stop offset="1" stopColor="#c98b44" /></linearGradient>
    <linearGradient id="rk-stick" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e6a95a" /><stop offset=".5" stopColor="#c27a34" /><stop offset="1" stopColor="#7f4317" /></linearGradient>
    <linearGradient id="rk-golden" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f2c46c" /><stop offset="1" stopColor="#cf8b37" /></linearGradient>
    <linearGradient id="rk-side" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#b8722c" /><stop offset="1" stopColor="#7c4219" /></linearGradient>
    <linearGradient id="rk-cracker" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ecc68a" /><stop offset=".6" stopColor="#d9a55e" /><stop offset="1" stopColor="#b97f3c" /></linearGradient>
    <linearGradient id="rk-pasta" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f8dc8a" /><stop offset="1" stopColor="#d9a443" /></linearGradient>
    <linearGradient id="rk-saffron" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fbc85a" /><stop offset="1" stopColor="#d98a1c" /></linearGradient>
    <linearGradient id="rk-glass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#fff" stopOpacity=".05" /><stop offset=".18" stopColor="#fff" stopOpacity=".55" /><stop offset=".3" stopColor="#fff" stopOpacity=".08" /><stop offset=".85" stopColor="#fff" stopOpacity="0" /><stop offset=".95" stopColor="#fff" stopOpacity=".25" /></linearGradient>
    <linearGradient id="rk-brine" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#dcd88a" stopOpacity=".55" /><stop offset="1" stopColor="#9aa349" stopOpacity=".85" /></linearGradient>
    <linearGradient id="rk-pickle" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#7d9a3c" /><stop offset=".5" stopColor="#5b7a28" /><stop offset="1" stopColor="#3e5719" /></linearGradient>
    <linearGradient id="rk-sauce" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#d2523a" /><stop offset=".55" stopColor="#a52d1c" /><stop offset="1" stopColor="#6f170d" /></linearGradient>
    <linearGradient id="rk-lid" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#8f867a" /><stop offset=".3" stopColor="#e6dfd2" /><stop offset=".6" stopColor="#b4ab9c" /><stop offset="1" stopColor="#7a7266" /></linearGradient>
    <linearGradient id="rk-kraft" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#d2ad7d" /><stop offset=".7" stopColor="#b98f5d" /><stop offset="1" stopColor="#97703f" /></linearGradient>
    <linearGradient id="rk-kraft-dark" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#a47b49" /><stop offset="1" stopColor="#7d5a31" /></linearGradient>
    <radialGradient id="rk-moz" cx=".4" cy=".35" r=".7"><stop offset="0" stopColor="#fffdf6" /><stop offset="1" stopColor="#efe2c2" /></radialGradient>
    <radialGradient id="rk-swirl" cx=".4" cy=".35" r=".75"><stop offset="0" stopColor="#f6cd82" /><stop offset=".7" stopColor="#d4914a" /><stop offset="1" stopColor="#a1601f" /></radialGradient>
    <linearGradient id="rk-loafside" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#3a1a06" stopOpacity=".18" /><stop offset=".35" stopColor="#3a1a06" stopOpacity="0" /><stop offset=".75" stopColor="#3a1a06" stopOpacity="0" /><stop offset="1" stopColor="#3a1a06" stopOpacity=".3" /></linearGradient>
    <linearGradient id="rk-wood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#a8774c" /><stop offset=".55" stopColor="#8a5c37" /><stop offset="1" stopColor="#6a4226" /></linearGradient>
    <linearGradient id="rk-woodtop" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e0b582" /><stop offset="1" stopColor="#c08c5a" /></linearGradient>
    <linearGradient id="rk-wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2a160a" stopOpacity=".3" /><stop offset="1" stopColor="#2a160a" stopOpacity="0" /></linearGradient>
    <pattern id="rk-check" width="3" height="3" patternUnits="userSpaceOnUse"><rect width="3" height="3" fill="#fbf4e6" /><rect width="1.5" height="3" fill="#c0392b" fillOpacity=".75" /><rect width="3" height="1.5" fill="#c0392b" fillOpacity=".55" /></pattern>
  </defs></svg>
}

// ---- breads
// Logan 2026-12-18: "make the sourdough better". A country boule as it comes out of the pot: a low wide dome, a dark
// caramelised base, rice-flour dusting on top, and one long curved score that has burst open into a raised ear over a
// pale bloom of crumb, with two short wheat cuts beside it.
const loafBody = 'M3 40.6C2.6 28 11 16.5 24 16.5S45.4 28 45 40.6c-6.5 1.5-35.5 1.5-42 0z'
const boule = (flecks?: [string, string]) => <>
  {shadow(21)}
  <path d={loafBody} fill="url(#rk-crust)" />
  <path d={loafBody} fill="url(#rk-loafside)" />
  <path d="M3.4 36c7 2.6 34 2.6 41.2 0l.4 4.6c-6.5 1.5-35.5 1.5-42 0z" fill="#4e240a" opacity=".6" />
  <ellipse cx="22" cy="24" rx="17" ry="7.6" fill="url(#rk-flour)" />
  {scatter(41, 34, 7, 18.5, 32, 12).map(([x, y, k], i) => ((x - 22) / 17) ** 2 + ((y - 24) / 7.6) ** 2 < 1 &&
    <circle key={'f' + i} cx={x} cy={y} r={.25 + k * .35} fill="#fffaf0" opacity={.45 + k * .4} />)}
  {/* Logan 2026-12-18: "make the scoring upside down so it looks like a smiley face". The long score is turned over into a
     smile (drawn as before, mirrored), and the two wheat cuts sit above it as eyes. */}
  <g transform="matrix(1 0 0 -1 0 52)">
  {/* the bloom: crumb showing where the score opened */}
  <path d="M10.5 26.5C16 19.6 28 18.6 37.5 27.5C31 25 19 24.5 10.5 26.5z" fill="url(#rk-ear)" />
  <path d="M12 26.2C18 22.6 28 22.4 35.8 26.6" stroke="#fff3d6" strokeWidth=".6" opacity=".55" {...round} />
  {/* the ear: the crust lip lifted along the top of the cut, dark at the edge where it caught the heat */}
  <path d="M10.2 26.4C15.5 18.6 28.5 17.4 37.8 27.6C29.5 20.6 18 20.2 10.2 26.4z" fill="#7a3a13" />
  <path d="M10.6 25.8C16 19.2 28.4 18.2 37 26.6" stroke="#3f1a06" strokeWidth=".9" {...round} />
  <path d="M12.5 23.9C18 19.6 27 19.2 33.5 23" stroke="#e8a85c" strokeWidth=".6" opacity=".7" {...round} />
  </g>
  {[[16.5, 22.5, -12], [29.5, 22.5, 12]].map(([x, y, r]) => <g key={x} transform={`rotate(${r} ${x} ${y})`}>
    <ellipse cx={x} cy={y} rx="2.2" ry="1" fill="url(#rk-ear)" /><path d={`M${x - 2} ${y - .5}c1.3-.9 2.7-.9 4 0`} stroke="#4a2008" strokeWidth=".6" {...round} />
  </g>)}
  {/* blisters on the lower crust, and a warm rim of light on the right */}
  {scatter(17, 14, 6, 32, 36, 6).map(([x, y, k], i) => <circle key={'c' + i} cx={x} cy={y} r={.25 + k * .3} fill={k > .6 ? '#5a280b' : '#f3cf92'} opacity=".35" />)}
  <path d="M36 19.5c5 4 8 11 8.3 20" stroke="#ffd79a" strokeWidth="1" opacity=".3" {...round} />
  {flecks && scatter(7, 16, 8, 28, 32, 10).map(([x, y, k], i) => <ellipse key={i} cx={x} cy={y} rx={k > .5 ? 1.5 : .9} ry=".6"
    transform={`rotate(${k * 180} ${x} ${y})`} fill={i % 3 ? flecks[0] : flecks[1]} />)}
</>
const batard = <>
  {shadow(21)}
  <path d="M3 40.5C3 28 11 18 24 18s21 10 21 22.5c-6 1.4-36 1.4-42 0z" fill="url(#rk-crust)" />
  <ellipse cx="22" cy="25" rx="15" ry="5" fill="url(#rk-flour)" />
  {[13, 21, 29].map(x => <path key={x} d={`M${x} 23.5c2 1 4 3.5 5 7c-2.5-2-4.5-4-5-7z`} fill="url(#rk-ear)" stroke="#5a2a0c" strokeWidth=".5" strokeOpacity=".5" />)}
</>
const baguette = <>
  {shadow(22)}
  <g transform="rotate(-14 24 30)">
    <path d="M1.5 31.5C2 27 6 25 12 25h24c6 0 10 2 10.5 6.5c-.5 4.5-4.5 5.8-10.5 5.8H12c-6 0-10-1.3-10.5-5.8z" fill="url(#rk-stick)" />
    <path d="M6 27c3-.8 6-1 10-1h18c3.5 0 6.5.3 8.5 1" stroke="#fff" strokeWidth="1.4" opacity=".18" {...round} />
    {scatter(29, 16, 4, 27, 40, 8).map(([x, y, k], i) => <ellipse key={'c' + i} cx={x} cy={y} rx={.4 + k * .6} ry=".3" fill={k > .5 ? '#5e2a0b' : '#f6d6a0'} opacity=".4" />)}
    {[8, 16, 24, 32].map(x => <g key={x}>
      <path d={`M${x} 31.5c2-3.2 5.5-4.2 8-4c-2 3-5 4.2-8 4z`} fill="url(#rk-ear)" />
      <path d={`M${x} 31.5c2.5-.3 5.5-1.5 8-4`} stroke="#6b3512" strokeWidth=".6" opacity=".6" {...round} />
    </g>)}
    <rect x="1.5" y="34" width="45" height="3" rx="1.5" fill="#5e2d0e" opacity=".35" />
  </g>
</>
const focaccia = (rosemary: boolean) => <>
  {shadow(22)}
  <path d="M3 30c0-3 2-5 5-5h32c3 0 5 2 5 5v6.5c0 2.5-2 4-5 4H8c-3 0-5-1.5-5-4z" fill="url(#rk-side)" />
  <path d="M3 29.5c0-3 2-5.5 5-5.5h32c3 0 5 2.5 5 5.5c0 2.6-2 4.5-5 4.5H8c-3 0-5-1.9-5-4.5z" fill="url(#rk-golden)" />
  {scatter(3, 11, 7, 25.5, 34, 6.5).map(([x, y], i) => <g key={i}>
    <ellipse cx={x} cy={y + .4} rx="1.6" ry=".9" fill="#fff4d6" opacity=".55" />
    <ellipse cx={x} cy={y} rx="1.5" ry=".8" fill="#a8621f" />
  </g>)}
  <path d="M9 26.5c8-1.2 22-1.2 29 0" stroke="#fff" strokeWidth="1.1" opacity=".35" {...round} />
  {rosemary
    ? [[13, 28, -15], [24, 27, 10], [34, 29, -5]].map(([x, y, a]) => <g key={x} transform={`rotate(${a} ${x} ${y})`}>
        <path d={`M${x - 4} ${y}h8`} stroke="#4a5e2a" strokeWidth=".6" {...round} />
        {[-3, -1.5, 0, 1.5, 3].map(d => <path key={d} d={`M${x + d} ${y}l-1 -1.6M${x + d} ${y}l-1 1.6`} stroke="#3f6a2c" strokeWidth=".9" {...round} />)}
      </g>)
    : scatter(11, 14, 7, 25, 34, 7).map(([x, y, k], i) => <rect key={i} x={x} y={y} width={k > .5 ? 1.1 : .8} height=".8" fill="#fffdf7" transform={`rotate(${k * 90} ${x} ${y})`} />)}
</>
const pizza = <>
  {shadow(22)}
  <ellipse cx="24" cy="35" rx="21.5" ry="7" fill="#7c4219" />
  <ellipse cx="24" cy="33.5" rx="21.5" ry="7.5" fill="url(#rk-golden)" />
  {scatter(5, 9, 4, 28, 40, 11).filter(([x, y]) => ((x - 24) / 21) ** 2 + ((y - 33.5) / 7.5) ** 2 > .7).map(([x, y], i) =>
    <ellipse key={i} cx={x} cy={y} rx="1.4" ry=".8" fill="#3b1d0a" opacity=".7" />)}
  <ellipse cx="24" cy="33.5" rx="17" ry="5.6" fill="url(#rk-sauce)" />
  {[[17, 32.5, 3.4], [29, 32, 3], [23, 35.5, 3.2], [33, 35, 2.4], [14, 35.5, 2.2]].map(([x, y, r]) =>
    <ellipse key={x} cx={x} cy={y} rx={r} ry={r * .55} fill="url(#rk-moz)" />)}
  {[[21, 31.5, 30], [27, 35, -20], [12.5, 33, 60]].map(([x, y, a]) => <g key={x} transform={`rotate(${a} ${x} ${y})`}>
    <ellipse cx={x} cy={y} rx="2.4" ry="1.2" fill="#3f7a2c" /><path d={`M${x - 2} ${y}h4`} stroke="#9cc47a" strokeWidth=".4" />
  </g>)}
  <ellipse cx="17" cy="29" rx="6" ry="1.2" fill="#fff" opacity=".22" />
</>
// Logan 2026-12-18: "make the pinwheels stand up". Each one stands on its edge facing you: the laminated dough's swirl
// on the face, the filling running through it, the baked edge showing on the right, sugar (or the Special's icing) on top.
const swirl = (cx: number, cy: number, r: number, turns: number, off = 0) => Array.from({ length: turns * 24 + 1 }, (_, i) => {
  const a = i / 24 * 2 * Math.PI + off, q = 1.2 + (r - 1.2) * i / (turns * 24)
  return `${i ? 'L' : 'M'}${(cx + q * Math.cos(a)).toFixed(2)} ${(cy + q * Math.sin(a)).toFixed(2)}`
}).join('')
const pinwheel = (special: boolean) => <>
  {shadow(15)}
  {/* the baked edge, seen past the face on the right */}
  <circle cx="26.2" cy="26.4" r="14.6" fill="url(#rk-side)" />
  {[0, 1, 2].map(k => <path key={k} d={`M${28 + k * 2.2} 12.6a14.6 14.6 0 0 1 0 27.6`} stroke="#5e2d0e" strokeWidth=".45" opacity=".45" fill="none" />)}
  {/* the face */}
  <circle cx="23" cy="26.6" r="14.4" fill="url(#rk-swirl)" />
  <path d={swirl(23, 26.6, 13.6, 3, .4)} stroke={special ? '#9a2a3a' : '#7a3a14'} strokeWidth="1.9" {...round} />
  <path d={swirl(23, 26.6, 13.6, 3, .4)} stroke={special ? '#d0485e' : '#b0622a'} strokeWidth=".7" opacity=".7" {...round} transform="translate(-.4 -.4)" />
  <path d={swirl(23, 26.6, 13, 3, 2.2)} stroke="#ffe2a8" strokeWidth=".7" opacity=".6" {...round} />
  <path d="M12 19c2.5-4 6.5-6 11-6" stroke="#fff" strokeWidth="1.2" opacity=".28" {...round} />
  <circle cx="23" cy="26.6" r="14.4" fill="none" stroke="#8a4a1a" strokeWidth=".6" opacity=".6" />
  {special
    ? <path d="M11 22.5l4 2.5 3-4 3.5 4.5 3.5-5 3.5 5 3.5-4.5 3 3.5" stroke="#fffaf0" strokeWidth="1.5" {...round} />
    : scatter(9, 16, 12, 14, 22, 12).filter(([x, y]) => (x - 23) ** 2 + (y - 26.6) ** 2 < 170).map(([x, y], i) => <rect key={i} x={x} y={y} width=".9" height=".9" fill="#fffaf0" opacity=".9" />)}
</>

// ---- crackers: a few thin rolled sheets leaning on each other, blistered, docked, and topped with their own spice
type Topping = { colors: string[]; size: number; n: number }
const toppings: Record<string, Topping> = {
  salt: { colors: ['#fffefa', '#f1ece2'], size: 1, n: 12 },
  pepper: { colors: ['#2a1d14', '#4a3527'], size: .9, n: 16 },
  seed: { colors: ['#2b2622', '#f1e6cc', '#8a6a3a', '#3e5a2a'], size: 1.1, n: 18 },
  zaatar: { colors: ['#6b7a35', '#8a8f45', '#f1e6cc', '#7a2a1c'], size: .9, n: 20 },
  seasonal: { colors: ['#e57a1e', '#f39a2e', '#2a1d14', '#c9b06a'], size: .95, n: 16 },
  rosemary: { colors: ['#3f6a2c', '#58833b'], size: 1.3, n: 12 },
}
const crackers = (t: Topping) => {
  const sheet = (x: number, y: number, w: number, h: number, a: number, seed: number) => <g transform={`rotate(${a} ${x + w / 2} ${y + h})`}>
    <path d={`M${x + 1} ${y}l${w - 2} .6c1 .1 1.3 .9 1.2 2l-.5 ${h - 4}c0 1-.6 1.4-1.6 1.4l-${w - 2} -.4c-1 0-1.4-.6-1.3-1.6l.2-${h - 4.5}c0-1.1.9-1.9 2-1.9z`}
      fill="url(#rk-cracker)" stroke="#9a6328" strokeWidth=".5" />
    {scatter(seed, 5, x + 2, y + 2, w - 4, h - 4).map(([cx, cy, k], i) => <ellipse key={'b' + i} cx={cx} cy={cy} rx={1.2 + k} ry={.8 + k * .6} fill="#a86424" opacity=".45" />)}
    {[0, 1, 2].flatMap(r => [0, 1].map(c => <circle key={r + '' + c} cx={x + w * (c ? .67 : .33)} cy={y + h * (.25 + r * .25)} r=".45" fill="#6e3f15" opacity=".7" />))}
    {scatter(seed + 13, t.n, x + 1.5, y + 1.5, w - 3, h - 3).map(([cx, cy, k], i) => <ellipse key={'t' + i} cx={cx} cy={cy} rx={t.size * (.6 + k * .5)} ry={t.size * .5}
      transform={`rotate(${k * 180} ${cx} ${cy})`} fill={t.colors[i % t.colors.length]} />)}
  </g>
  return <>
    {shadow(18)}
    {sheet(8, 9, 18, 31, -9, 1)}
    {sheet(21, 11, 18, 29, 7, 2)}
    <path d="M6 40.6l35-.2c1.2 0 1.6-.6 1.4-1.4l-.6-1.6c-.3-.7-1-1-1.8-1l-32.6.2c-.8 0-1.4.4-1.6 1.1l-.4 1.6c-.2.8.4 1.3 1.6 1.3z" fill="url(#rk-cracker)" stroke="#9a6328" strokeWidth=".5" />
  </>
}

// ---- pasta
const nest = (fill: string, wide: boolean, flecks?: string[]) => <>
  {shadow(19)}
  <ellipse cx="24" cy="36" rx="18" ry="5.5" fill="#b78328" />
  {[[0, 33.5, 17, 7], [1, 32, 14, 6.5], [2, 30.5, 11, 6], [3, 31.5, 15.5, 5], [4, 29.5, 8, 4.5]].map(([i, cy, rx, ry]) => <g key={i}>
    <ellipse cx={24 + (i % 2 ? 1.5 : -1)} cy={cy + .7} rx={rx} ry={ry} stroke="#a7731f" strokeWidth={wide ? 4.6 : 2.8} fill="none" opacity=".6" />
    <ellipse cx={24 + (i % 2 ? 1.5 : -1)} cy={cy} rx={rx} ry={ry} stroke={fill} strokeWidth={wide ? 4 : 2.3} fill="none" />
  </g>)}
  <path d="M10 30c4-4.5 10-6 15-5.5" stroke="#fff6dc" strokeWidth=".8" opacity=".6" {...round} />
  {scatter(4, 14, 8, 26, 32, 13).map(([x, y], i) => <circle key={i} cx={x} cy={y} r=".45" fill="#fffaf0" opacity=".8" />)}
  {flecks && scatter(21, 14, 9, 27, 30, 11).map(([x, y], i) => <circle key={'f' + i} cx={x} cy={y} r=".6" fill={flecks[i % flecks.length]} />)}
</>
const ravioli = (squash: boolean) => {
  const pillow = (x: number, y: number, s: number) => <g>
    <rect x={x} y={y} width={s} height={s * .8} rx="1.2" fill="#e9c36f" />
    <rect x={x} y={y} width={s} height={s * .8} rx="1.2" fill="none" stroke="#c9963c" strokeWidth="1.4" strokeDasharray=".9 .7" />
    <ellipse cx={x + s / 2} cy={y + s * .38} rx={s * .32} ry={s * .25} fill={squash ? '#f6c66e' : 'url(#rk-pasta)'} />
    <ellipse cx={x + s * .42} cy={y + s * .3} rx={s * .14} ry={s * .08} fill="#fff" opacity=".45" />
  </g>
  return <>
    {shadow(20)}
    {pillow(5, 29, 14)}{pillow(29, 29, 14)}{pillow(17, 25, 14)}
    {squash ? <g transform="rotate(-25 27 24)"><ellipse cx="27" cy="24" rx="5" ry="2.2" fill="#7f9a6a" /><path d="M22.5 24h9" stroke="#c8d8b4" strokeWidth=".5" /></g>
      : <g transform="rotate(20 30 25)"><ellipse cx="30" cy="25" rx="4.5" ry="2" fill="#7f9a6a" /><path d="M26 25h8" stroke="#c8d8b4" strokeWidth=".5" /></g>}
    {scatter(6, 10, 5, 24, 38, 16).map(([x, y], i) => <circle key={i} cx={x} cy={y} r=".45" fill="#fffaf0" opacity=".8" />)}
  </>
}

// ---- jars
const jar = (inside: ReactNode, fill: string, label?: string) => <>
  {shadow(14)}
  <path d="M12 12h24c2.5 0 3.5 1.6 3.5 3.5v21c0 3-2 5-5 5H13.5c-3 0-5-2-5-5v-21c0-1.9 1-3.5 3.5-3.5z" fill={fill} />
  {inside}
  <path d="M12 12h24c2.5 0 3.5 1.6 3.5 3.5v21c0 3-2 5-5 5H13.5c-3 0-5-2-5-5v-21c0-1.9 1-3.5 3.5-3.5z" fill="url(#rk-glass)" stroke="#8f9a82" strokeOpacity=".55" strokeWidth=".6" />
  {label && <><rect x="13" y="25" width="22" height="9" rx="1" fill={label} /><rect x="13" y="25" width="22" height="9" rx="1" fill="url(#rk-glass)" opacity=".3" />
    <path d="M17 28.5h14M19 31h10" stroke="#6b4a2a" strokeWidth=".8" opacity=".6" {...round} /></>}
</>
const lid = <><rect x="12" y="5" width="24" height="7.5" rx="1.6" fill="url(#rk-lid)" />{[7, 9, 11].map(y => <path key={y} d={`M12.5 ${y}h23`} stroke="#6b6458" strokeWidth=".35" opacity=".6" />)}</>
const cloth = <><path d="M9 11.5c2-3 4-6.5 15-6.5s13 3.5 15 6.5l-2 2.5c-4-1-22-1-26 0z" fill="url(#rk-check)" stroke="#a7352a" strokeWidth=".3" />
  <path d="M10.5 12.8c6-1.3 21-1.3 27 0" stroke="#b08a52" strokeWidth="1.1" {...round} /><path d="M33 13c1.5 1.5 1.8 3 1 4.5M34 13c2 .8 3 2 3 3.5" stroke="#b08a52" strokeWidth=".7" {...round} /></>
const pickles = jar(<>
  {[[14, 16, 6], [20.5, 14.5, 6.5], [27.5, 15.5, 6], [33, 17, 4.5]].map(([x, y, w]) => <g key={x}>
    <rect x={x} y={y} width={w} height={41 - y - 1} rx={w / 2} fill="url(#rk-pickle)" />
    {scatter(x, 5, x + 1, y + 3, w - 2, 20).map(([cx, cy], i) => <circle key={i} cx={cx} cy={cy} r=".55" fill="#a9c26a" opacity=".7" />)}
  </g>)}
  <path d="M18 38c2-6 1-14 4-21M30 39c-1-7 1-13-1-19" stroke="#2f4a1a" strokeWidth=".7" {...round} />
  {[18, 22, 30, 29].map((x, i) => <path key={i} d={`M${x} ${20 + i * 4}l-2-1.5M${x} ${20 + i * 4}l2-1.5M${x} ${20 + i * 4}v-2`} stroke="#4a6a2a" strokeWidth=".6" {...round} />)}
  <ellipse cx="25" cy="36.5" rx="2.2" ry="1.6" fill="#f7f0de" /><ellipse cx="17" cy="33" rx="1.6" ry="1.2" fill="#f7f0de" />
  {[[16, 24], [31, 30], [24, 20]].map(([x, y]) => <circle key={x} cx={x} cy={y} r=".7" fill="#e2c46a" />)}
</>, 'url(#rk-brine)')
const giardiniera = jar(<>
  {[[14, 34, '#f3ede0', 3], [22, 37, '#f3ede0', 3.4], [31, 33, '#f3ede0', 2.8], [26, 22, '#f3ede0', 2.6]].map(([x, y, c, r]) => <g key={x + '' + y}>
    {[-1.2, 0, 1.2].map(d => <circle key={d} cx={(x as number) + d} cy={(y as number) - Math.abs(d)} r={(r as number) * .6} fill={c as string} />)}
  </g>)}
  {[[18, 28], [30, 38], [33, 22], [15, 19], [24, 31]].map(([x, y]) => <g key={x + '' + y}><ellipse cx={x} cy={y} rx="2.6" ry="1.4" fill="#e7782a" /><ellipse cx={x} cy={y} rx="1.3" ry=".6" fill="#f29a4a" /></g>)}
  {[[20, 19, 30], [28, 28, -40], [16, 38, 70], [34, 30, 10]].map(([x, y, a]) => <rect key={x + '' + y} x={x - 3} y={y - .9} width="6" height="1.8" rx=".9" fill="#c0392b" transform={`rotate(${a} ${x} ${y})`} />)}
  {[[29, 17, -20], [21, 24, 50], [13, 27, 0]].map(([x, y, a]) => <rect key={x + '' + y} x={x - 2.5} y={y - 1} width="5" height="2" rx=".6" fill="#8fb050" transform={`rotate(${a} ${x} ${y})`} />)}
</>, 'url(#rk-brine)')
const sauce = jar(<ellipse cx="24" cy="15" rx="12" ry="1.2" fill="#e06a50" opacity=".5" />, 'url(#rk-sauce)', '#f1e3c4')

// ---- pantry: kraft packs
const kit = <>
  {shadow(20)}
  <path d="M5 22l25-3.5 14 4-25 3.5z" fill="#d9b88a" />
  <path d="M5 22l14 4v15.5l-14-4z" fill="url(#rk-kraft-dark)" />
  <path d="M19 26l25-3.5V38l-25 3.5z" fill="url(#rk-kraft)" />
  <path d="M12 20.5l14 4.2M31.5 24.2v15.5M12.2 24l0 15.4" stroke="#f3ead7" strokeWidth="1" {...round} />
  <path d="M12 20.5l-1.5-3c2 .2 3 1.2 1.5 3zM12 20.5l3.5-2c-.2 1.8-1.6 2.6-3.5 2z" stroke="#f3ead7" strokeWidth=".8" {...round} />
  <path d="M22.5 29.5l7-1v7l-7 1z" fill="#fbf6ea" /><path d="M23.8 31.2l4.5-.6M23.8 33.2l3.5-.5" stroke="#8a6a44" strokeWidth=".5" />
  <path d="M35 28.5l6.5-1" stroke="#f1d78a" strokeWidth="1.6" {...round} /><path d="M35 31l6-.9" stroke="#c0392b" strokeWidth="1" opacity=".7" {...round} />
</>
const pouch = (window: ReactNode, tall = 1) => <>
  {shadow(14)}
  <path d={`M13 ${42 - 30 * tall}h22l1.8 4c.7 1.5 1.2 3 1.2 5V39c0 1.6-1 2.6-2.6 2.6H12.6C11 41.6 10 40.6 10 39V${51 - 30 * tall}c0-2 .5-3.5 1.2-5z`} fill="url(#rk-kraft)" />
  <path d={`M13 ${42 - 30 * tall}h22v2.5H13z`} fill="#9c7444" />
  <path d={`M13 ${43 - 30 * tall}h22`} stroke="#ecd7b2" strokeWidth=".5" strokeDasharray="1 .8" />
  <path d={`M11 ${49 - 30 * tall}c-.7 1.6-1 3-1 4.8V39`} stroke="#ecd7b2" strokeWidth=".8" opacity=".6" {...round} />
  {window}
</>
const brining = pouch(<>
  <rect x="16" y="21" width="16" height="12" rx="6" fill="#efe3c6" />
  <rect x="16" y="21" width="16" height="12" rx="6" fill="#d3b36a" fillOpacity=".25" />
  {scatter(8, 26, 17, 22, 14, 10).map(([x, y, k], i) => <ellipse key={i} cx={x} cy={y} rx={k > .6 ? .9 : .7} ry=".5" transform={`rotate(${k * 180} ${x} ${y})`}
    fill={['#c9a03a', '#6b4a22', '#7a8a3a', '#e8d6a0'][i % 4]} />)}
  <rect x="16" y="21" width="16" height="12" rx="6" fill="url(#rk-glass)" />
  <path d="M18 36h12" stroke="#5a3d22" strokeWidth=".8" opacity=".6" {...round} />
</>)
const starter = pouch(<>
  <rect x="14.5" y="25" width="19" height="11" rx="1" fill="#fbf6ea" />
  <path d="M16.5 28h11M16.5 30.5h15M16.5 33h8" stroke="#8a6a44" strokeWidth=".6" {...round} />
  <circle cx="31" cy="21" r="3" fill="#8e2a22" /><circle cx="31" cy="21" r="1.8" fill="#a83a2f" /><path d="M30 20.5c.6-.6 1.4-.6 2 0" stroke="#d86a5a" strokeWidth=".5" {...round} />
  <path d="M31 24c-.5 2 .3 3 1.5 4" stroke="#b08a52" strokeWidth=".6" {...round} />
</>, .82)

/** the picture for one product on the rack */
export type RackKind = 'scallion' | 'sourdough' | 'baguette' | 'focaccia' | 'rosemary-focaccia' | 'pizza' | 'pinwheel' | 'special-pinwheel'
  | 'crackers-salt' | 'crackers-pepper' | 'crackers-seed' | 'crackers-zaatar' | 'crackers-seasonal' | 'crackers-rosemary'
  | 'tagliatelle' | 'lemon-tagliatelle' | 'pappardelle' | 'ravioli' | 'squash-ravioli' | 'pickles' | 'giardiniera' | 'sauce'
  | 'kit' | 'brining' | 'starter'
const art: Record<RackKind, ReactNode> = {
  scallion: boule(['#4f8a35', '#c0392b']), sourdough: batard, baguette,
  focaccia: focaccia(false), 'rosemary-focaccia': focaccia(true), pizza, pinwheel: pinwheel(false), 'special-pinwheel': pinwheel(true),
  'crackers-salt': crackers(toppings.salt), 'crackers-pepper': crackers(toppings.pepper), 'crackers-seed': crackers(toppings.seed),
  'crackers-zaatar': crackers(toppings.zaatar), 'crackers-seasonal': crackers(toppings.seasonal), 'crackers-rosemary': crackers(toppings.rosemary),
  tagliatelle: nest('url(#rk-pasta)', false), 'lemon-tagliatelle': nest('url(#rk-pasta)', false, ['#2a1d14', '#f2d23a', '#f2d23a']),
  pappardelle: nest('url(#rk-saffron)', true, ['#c0391b']), ravioli: ravioli(false), 'squash-ravioli': ravioli(true),
  pickles, giardiniera, sauce: <>{sauce}{cloth}</>, kit, brining, starter,
}
// lids go on after the jar so they sit on top of the glass
art.pickles = <>{pickles}{lid}</>
art.giardiniera = <>{giardiniera}{lid}</>

export function rackKindFor(p: Product): RackKind {
  const s = p.slug
  if (s.includes('sauce')) return 'sauce'
  if (s.includes('giardiniera')) return 'giardiniera'
  if (p.category === 'pickles' || p.unit === 'jar') return 'pickles'
  if (s.includes('pizza')) return 'pizza'
  if (s.includes('pinwheel')) return s.includes('special') ? 'special-pinwheel' : 'pinwheel'
  if (s.includes('baguette')) return 'baguette'
  if (p.category === 'crackers') return s.includes('pepper') ? 'crackers-pepper' : s.includes('seed') ? 'crackers-seed' : s.includes('zaatar') ? 'crackers-zaatar'
    : s.includes('seasonal') ? 'crackers-seasonal' : s.includes('rosemary') ? 'crackers-rosemary' : 'crackers-salt'
  if (p.category === 'pasta') return s.includes('ravioli') ? (s.includes('squash') ? 'squash-ravioli' : 'ravioli')
    : s.includes('pappardelle') || s.includes('saffron') ? 'pappardelle' : s.includes('lemon') ? 'lemon-tagliatelle' : 'tagliatelle'
  if (p.category === 'pantry') return s.includes('starter') ? 'starter' : p.unit === 'box' || s.includes('kit') ? 'kit' : 'brining'
  if (p.category === 'artisan') return s.includes('focaccia') ? (s.includes('rosemary') ? 'rosemary-focaccia' : 'focaccia') : 'sourdough'
  if (s.includes('scallion') || s.includes('chili')) return 'scallion'
  // Logan 2026-12-18: the long loaf (once called batard) is the sourdough's picture ("use this as the sourdough"); the round smiling boule was
  // taken off ("delete this one"). The scallion chili loaf still uses the round loaf with its flecks.
  return 'sourdough'
}

/** one board of the oak shelf under each cell: lit top edge, grained face, a darker lip, and the shadow it throws on the wall.
 *  The cells sit edge to edge, so the boards join into one shelf; `l` and `r` round off its ends. */
function Plank({ seed, l, r }: { seed: number; l?: boolean; r?: boolean }) {
  const x0 = l ? 1 : 0, x1 = r ? 47 : 48, rr = (v: boolean | undefined) => v ? 1.2 : 0
  const grain = [44.6, 45.9, 47.2].map((y, i) => { const p = scatter(seed * 5 + i, 3, 0, -.4, 1, .8).map(([, d]) => d)
    return `M${x0} ${y + p[0]}C${x0 + 14} ${y + p[1]} ${x1 - 16} ${y - p[2]} ${x1} ${y + p[0] * .6}` })
  const knot = scatter(seed * 3 + 1, 1, 8, 45, 32, 2)[0]
  return <g>
    <rect x={x0} y="48.6" width={x1 - x0} height="3.4" fill="url(#rk-wall)" />
    <path d={`M${x0 + rr(l)} 42h${x1 - x0 - rr(l) - rr(r)}${r ? 'q1.2 0 1.2 1.2v4.6q0 1.2-1.2 1.2' : 'v7'}H${x0 + rr(l)}${l ? 'q-1.2 0-1.2-1.2v-4.6q0-1.2 1.2-1.2' : 'z'}`} fill="url(#rk-wood)" />
    <rect x={x0 + rr(l) * .6} y="42" width={x1 - x0 - (rr(l) + rr(r)) * .6} height="1.7" fill="url(#rk-woodtop)" />
    {grain.map((d, i) => <path key={i} d={d} stroke="#4f3019" strokeWidth=".35" opacity=".35" fill="none" />)}
    {knot[2] > .72 && <ellipse cx={knot[0]} cy={knot[1] + 1} rx="1.3" ry=".55" fill="none" stroke="#4f3019" strokeWidth=".35" opacity=".5" />}
    <rect x={x0 + rr(l)} y="48.4" width={x1 - x0 - rr(l) - rr(r)} height=".6" fill="#3f2512" opacity=".6" />
  </g>
}
type Cell = { seed: number; l?: boolean; r?: boolean }
export function RackItem({ kind, seed, l, r }: { kind: RackKind } & Cell) {
  return <svg viewBox="0 0 48 52" aria-hidden="true"><Plank seed={seed} l={l} r={r} /><g className="mini">{art[kind]}</g></svg>
}
/** where one has been taken: a few crumbs and a dusting of flour left on the shelf */
export function RackCrumbs({ seed, l, r }: Cell) {
  return <svg className="crumbs" viewBox="0 0 48 52" aria-hidden="true"><Plank seed={seed} l={l} r={r} />
    <ellipse cx="24" cy="42.3" rx="12" ry="1" fill="#fbf3e2" opacity=".55" />
    {scatter(seed * 7 + 3, 7, 12, 40.6, 24, 2).map(([x, y, k], i) => <ellipse key={i} cx={x} cy={y} rx={.7 + k * .9} ry={.5 + k * .5}
      fill={i % 3 ? '#a8692c' : '#e5c08a'} />)}
  </svg>
}
/** an empty stretch of shelf that finishes a row */
export function RackBoard(c: Cell) {
  return <svg viewBox="0 0 48 52" aria-hidden="true"><Plank {...c} /></svg>
}
