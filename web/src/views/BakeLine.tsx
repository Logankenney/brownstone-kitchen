/** The bake, drawn: three wood-fired brick ovens, a fire crackling at the back of each, and on each oven floor a cast
 *  iron pot. One after another the lids lift in a burst of steam, the scored loaf inside turns from pale to deep and
 *  dark, and the lid goes back on (Logan 2026-12-16: "show more ovens and steam and lid reveals on the bake process";
 *  2026-12-17: "make this way better"). Everything is drawn here; styles.css (.bakeline) runs the motion, and reduced
 *  motion gets the lids off and the loaves baked. */
const OVENS = [0, 1, 2]
const W = 280                        // one oven's width; the ovens stand 320 apart
const CX = 140, CY = 150, R = 74     // the mouth: a round arch on two jambs, its floor at y 228
const FLOOR = 228

// a fixed little hash so every brick keeps its colour from render to render
const h = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
const TONES = ['#b8643a', '#c2703f', '#a9552f', '#c97a46', '#b05d36', '#9c4c2a', '#cf8550']

// running-bond brick courses across the oven's face (clipped to the dome later)
const COURSES = (() => {
  const out: { x: number; y: number; w: number; c: string }[] = []
  let k = 0
  for (let y = 22, row = 0; y < FLOOR; y += 13, row++) {
    for (let x = row % 2 ? -15 : 0; x < W; x += 30) out.push({ x: x + 1, y: y + 1, w: 28, c: TONES[Math.floor(h(++k) * TONES.length)] })
  }
  return out
})()

// the wedge bricks round the arch (a voussoir ring), with a keystone at the top
const RING = (() => {
  const out: { d: string; c: string; key: boolean }[] = []
  const n = 15, r1 = R + 2, r2 = R + 24
  for (let i = 0; i < n; i++) {
    const a0 = Math.PI - (i / n) * Math.PI + 0.012, a1 = Math.PI - ((i + 1) / n) * Math.PI - 0.012
    const p = (r: number, a: number) => `${(CX + r * Math.cos(a)).toFixed(1)} ${(CY - r * Math.sin(a)).toFixed(1)}`
    const key = i === Math.floor(n / 2)
    const r3 = key ? r2 + 6 : r2
    out.push({ d: `M${p(r1, a0)}L${p(r3, a0)}A${r3} ${r3} 0 0 1 ${p(r3, a1)}L${p(r1, a1)}A${r1} ${r1} 0 0 0 ${p(r1, a0)}Z`, c: key ? '#d9a06a' : TONES[Math.floor(h(i + 90) * TONES.length)], key })
  }
  return out
})()

// the jambs either side of the mouth, in stacked header bricks
const JAMBS = (() => {
  const out: { x: number; y: number; c: string }[] = []
  for (let y = CY, k = 0; y < FLOOR; y += 13, k++) for (const x of [CX - R - 24, CX + R + 2]) out.push({ x, y: y + 1, c: TONES[Math.floor(h(k * 7 + x) * TONES.length)] })
  return out
})()

const MOUTH = `M${CX - R} ${FLOOR}V${CY}A${R} ${R} 0 0 1 ${CX + R} ${CY}V${FLOOR}Z`
const DOME = `M0 ${FLOOR}V118C0 52 62 18 ${CX} 18S${W} 52 ${W} 118V${FLOOR}Z`

function Fire() {
  // a bed of coals and split logs at the back of the oven, flames licking up either side of the pot
  return <g className="fire">
    <ellipse cx={CX} cy={FLOOR - 6} rx={R - 6} ry={10} fill="url(#bk-coals)" />
    {[[CX - 50, -10], [CX + 48, 12]].map(([x, tilt], i) => <g key={i} transform={`translate(${x} ${FLOOR - 14}) rotate(${tilt})`}>
      <rect x={-22} y={-5} width={44} height={10} rx={5} fill="#3b2416" /><ellipse cx={22} cy={0} rx={4} ry={5} fill="#7a4a2c" />
    </g>)}
    {[[CX - 58, 1.5], [CX - 44, 1.15], [CX + 46, 1.3], [CX + 60, 1.05], [CX - 20, .9], [CX + 22, .95]].map(([x, s], i) =>
      <g key={i} transform={`translate(${x} ${FLOOR - 12}) scale(${s})`}>   {/* the outer g places it; CSS moves the path */}
        <path className={'fl f' + i} d="M0 0C-14 -8 -12 -26 -4 -40C-2 -30 4 -28 4 -36C12 -26 16 -10 0 0Z" fill="url(#bk-flame)" /></g>)}
    {[0, 1, 2, 3, 4, 5].map(i => <circle key={i} className={'em e' + i} cx={CX - 50 + i * 20} cy={FLOOR - 26} r={1.6} fill="#ffcf73" />)}
  </g>
}

function Pot() {
  // enamelled cast iron, a brass knob on the lid; the loaf sits proud of the rim, scored with one curved slash
  return <g className="pot" transform={`translate(${CX} ${FLOOR}) scale(.84)`}>
    <ellipse cx={0} cy={2} rx={66} ry={6} fill="rgb(0 0 0/.35)" />
    <path d="M-70 -30h14v8h-14a4 4 0 0 1 0-8zM70 -30h-14v8h14a4 4 0 0 0 0-8z" fill="#1d1715" />
    <path d="M-58 -34H58V-8C58 -2 53 0 47 0H-47C-53 0 -58 -2 -58 -8Z" fill="url(#bk-iron)" />
    <path d="M-58 -34H58" stroke="#5c4f48" strokeWidth="2.5" />
    <path d="M-50 -24C-50 -14 -46 -8 -38 -6" stroke="rgb(255 255 255/.14)" strokeWidth="3" fill="none" strokeLinecap="round" />
    <g className="loaf">
      <path d="M-50 -33C-50 -62 -26 -76 0 -76S50 -62 50 -33Z" fill="url(#bk-pale)" />
      <path className="dark" d="M-50 -33C-50 -62 -26 -76 0 -76S50 -62 50 -33Z" fill="url(#bk-crust)" />
      <path d="M-30 -48C-18 -66 14 -70 32 -54C14 -62 -12 -60 -30 -48Z" fill="#f3dfb8" />
      <path className="dark" d="M-30 -48C-18 -66 14 -70 32 -54C14 -62 -12 -60 -30 -48Z" fill="#dcae6e" />
      <path d="M-30 -48C-12 -62 14 -64 32 -54" stroke="#6b3a18" strokeWidth="2" fill="none" strokeLinecap="round" opacity=".55" />
      <g className="flour" fill="#fffaf0" opacity=".75">{Array.from({ length: 34 }, (_, i) => { const a = h(i + 3) * Math.PI, r = 18 + h(i + 40) * 28
        return <circle key={i} cx={(Math.cos(a) * r * 1.05).toFixed(1)} cy={(-34 - Math.sin(a) * r * .8).toFixed(1)} r={(.5 + h(i + 77) * .8).toFixed(2)} /> })}</g>
    </g>
    <g className="seep">{[-40, -12, 18, 44].map((x, i) => <path key={i} className={'sp s' + i} d={`M${x} -36c-5-6 5-10 0-17`} />)}</g>
    <g className="puff">{[-30, -10, 10, 30, 0].map((x, i) => <path key={i} className={'p p' + i} d={`M${x} -60c-12-14 12-22 0-38s12-24 0-40`} />)}</g>
    <g className="lid">
      <path d="M-62 -33C-62 -66 -32 -82 0 -82S62 -66 62 -33Z" fill="url(#bk-iron)" />
      <path d="M-64 -36H64v4H-64z" fill="#2a2220" />
      <path d="M-46 -48C-40 -64 -24 -74 -4 -76" stroke="rgb(255 255 255/.22)" strokeWidth="3.5" fill="none" strokeLinecap="round" />
      <path d="M-11 -82v-6a5 5 0 0 1 5-5h12a5 5 0 0 1 5 5v6z" fill="url(#bk-brass)" />
    </g>
  </g>
}

function Oven({ i }: { i: number }) {
  return <g className={'oven o' + i} transform={`translate(${20 + i * 320} 0)`}>
    <clipPath id={`bk-dome${i}`}><path d={DOME} /></clipPath>
    {/* the plinth under the oven, with firewood stacked in its alcove */}
    <path d={`M8 ${FLOOR + 18}H${W - 8}V300H8Z`} fill="#6f4a33" />
    <path d={`M${CX - 86} 300V${FLOOR + 50}A30 30 0 0 1 ${CX - 56} ${FLOOR + 32}H${CX + 56}A30 30 0 0 1 ${CX + 86} ${FLOOR + 50}V300Z`} fill="#2a1a12" />
    {[[-58, 290], [-34, 290], [-10, 290], [14, 290], [38, 290], [62, 290], [-46, 272], [-22, 272], [2, 272], [26, 272], [50, 272], [-34, 254], [-10, 256], [14, 255], [38, 256]].map(([x, y], k) =>
      <g key={k}><circle cx={CX + x} cy={y} r={10.5} fill={k % 3 ? '#a8794f' : '#b98a5c'} /><circle cx={CX + x} cy={y} r={6} fill="none" stroke="#8a5f3b" strokeWidth="1.2" /><circle cx={CX + x} cy={y} r={2} fill="#8a5f3b" /></g>)}
    {/* the dome: mortar, then each brick, then a soft shade so it reads round */}
    <path d={DOME} fill="#7c4a2c" />
    <g clipPath={`url(#bk-dome${i})`}>
      {COURSES.map((b, k) => <rect key={k} x={b.x} y={b.y} width={b.w} height={11} rx={1.5} fill={b.c} />)}
      <path d={DOME} fill="url(#bk-round)" />
      <ellipse className="spill" cx={CX} cy={CY + 20} rx={R + 50} ry={R + 46} fill="url(#bk-warm)" />
    </g>
    {JAMBS.map((b, k) => <rect key={k} x={b.x} y={b.y} width={22} height={11} rx={1.5} fill={b.c} />)}
    {/* inside the mouth: soot-dark at the top, the fire at the back, the glow on the floor */}
    <path d={MOUTH} fill="url(#bk-inside)" />
    <Fire />
    <path className="glow" d={MOUTH} fill="url(#bk-glow)" />
    {RING.map((v, k) => <path key={k} d={v.d} fill={v.c} stroke="#6e3d22" strokeWidth="1" />)}
    <path d={`M${CX - R} ${CY}A${R} ${R} 0 0 1 ${CX + R} ${CY}`} fill="none" stroke="#ffb35c" strokeOpacity=".35" strokeWidth="3" className="glow" />
    {/* the hearth: a stone slab, lit by the fire */}
    <path d={`M-6 ${FLOOR}H${W + 6}V${FLOOR + 18}H-6Z`} fill="#8b7a6a" />
    <path d={`M-6 ${FLOOR}H${W + 6}`} stroke="#b7a593" strokeWidth="3" />
    <ellipse className="spill" cx={CX} cy={FLOOR + 6} rx={R + 30} ry={12} fill="url(#bk-warm)" />
    {/* steam leaking from the mouth all the time */}
    <g className="wisp">{[0, 1, 2].map(k => <path key={k} className={'w w' + k} d={`M${CX - 18 + k * 18} ${CY - R + 10}c-8-10 8-16 0-28s8-18 0-30`} />)}</g>
    <Pot />
  </g>
}

export function BakeLine() {
  return <figure className="bakeline">
    <svg viewBox="0 0 960 300" role="img" aria-label="Three wood-fired brick ovens with fires burning at the back. In each, a cast iron pot lifts its lid in a burst of steam, and the scored loaf inside bakes from pale to deep brown.">
      <defs>
        <radialGradient id="bk-inside" cx="50%" cy="100%" r="100%"><stop offset="0" stopColor="#7a3412" /><stop offset=".45" stopColor="#3a170a" /><stop offset="1" stopColor="#120806" /></radialGradient>
        <radialGradient id="bk-glow" cx="50%" cy="92%" r="75%"><stop offset="0" stopColor="#ffc867" stopOpacity=".6" /><stop offset=".55" stopColor="#f08a2c" stopOpacity=".3" /><stop offset="1" stopColor="#f08a2c" stopOpacity="0" /></radialGradient>
        <radialGradient id="bk-warm"><stop offset="0" stopColor="#ffb14d" stopOpacity=".42" /><stop offset="1" stopColor="#ffb14d" stopOpacity="0" /></radialGradient>
        <radialGradient id="bk-round" cx="45%" cy="30%" r="80%"><stop offset="0" stopColor="#fff2df" stopOpacity=".16" /><stop offset=".6" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#1a0b05" stopOpacity=".45" /></radialGradient>
        <radialGradient id="bk-coals"><stop offset="0" stopColor="#ffd27a" /><stop offset=".5" stopColor="#e0661f" /><stop offset="1" stopColor="#5a1f0a" stopOpacity="0" /></radialGradient>
        <linearGradient id="bk-flame" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#fff1b8" /><stop offset=".35" stopColor="#ffb43c" /><stop offset="1" stopColor="#e4521b" stopOpacity=".2" /></linearGradient>
        <linearGradient id="bk-iron" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#4b403b" /><stop offset=".5" stopColor="#2b2321" /><stop offset="1" stopColor="#171211" /></linearGradient>
        <linearGradient id="bk-brass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f1cf86" /><stop offset="1" stopColor="#a8782f" /></linearGradient>
        <radialGradient id="bk-pale" cx="40%" cy="20%" r="90%"><stop offset="0" stopColor="#f3d9a6" /><stop offset=".7" stopColor="#ddb178" /><stop offset="1" stopColor="#c48f52" /></radialGradient>
        <radialGradient id="bk-crust" cx="40%" cy="20%" r="90%"><stop offset="0" stopColor="#b8662a" /><stop offset=".55" stopColor="#7d3a14" /><stop offset="1" stopColor="#4a200b" /></radialGradient>
        <filter id="bk-soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2" /></filter>
      </defs>
      {OVENS.map(i => <Oven key={i} i={i} />)}
    </svg>
    <figcaption>Every loaf bakes in its own covered pot. The lid holds in the steam for a crackling crust, then comes off so the crust can turn deep and dark.</figcaption>
  </figure>
}
