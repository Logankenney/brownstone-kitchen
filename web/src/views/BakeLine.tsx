/** The bake, drawn: three brick ovens glowing, and in front of each a covered pot whose lid lifts off in a cloud of steam
 *  to show the loaf inside, one after another (Logan 2026-12-16: "show more ovens and steam and lid reveals on the bake
 *  process"). Everything is drawn here; styles.css (.bakeline) runs the motion, and reduced motion gets the lids already off. */
const OVENS = [0, 1, 2]

function Oven({ i }: { i: number }) {
  const x = 30 + i * 310
  return <g className={'oven o' + i} transform={`translate(${x} 0)`}>
    {/* the brick oven: an arched body, a ring of bricks round the mouth, and the fire inside */}
    <path d="M10 196V96C10 44 50 14 125 14S240 44 240 96v100z" fill="var(--crust)" />
    <path d="M10 196V96C10 44 50 14 125 14S240 44 240 96v100z" fill="url(#bk-brick)" opacity=".5" />
    <path d="M52 196v-62c0-40 30-64 73-64s73 24 73 64v62z" fill="#2a160c" />
    <path className="fire" d="M52 196v-62c0-40 30-64 73-64s73 24 73 64v62z" fill="url(#bk-fire)" />
    <path d="M44 196v-62c0-46 34-72 81-72s81 26 81 72v62" fill="none" stroke="var(--plank)" strokeWidth="7" strokeDasharray="10 4" />
    {/* loaves on the oven floor, glowing */}
    {[78, 112, 146].map(lx => <path key={lx} d={`M${lx} 190c0-13 7-20 16-20s16 7 16 20z`} fill="var(--loaf)" opacity=".9" />)}
    {/* steam drifting out of the mouth all the time */}
    <g className="wisp">{[0, 1, 2].map(k => <path key={k} className={'w w' + k} d={`M${105 + k * 18} 74c-8-10 8-16 0-28s8-18 0-30`} />)}</g>
    {/* the covered pot in front, on the hearth */}
    <g className="pot" transform="translate(68 152)">
      <ellipse cx="57" cy="78" rx="66" ry="8" fill="rgb(0 0 0/.18)" />
      <rect x="-6" y="40" width="10" height="9" rx="3" fill="#231c18" /><rect x="110" y="40" width="10" height="9" rx="3" fill="#231c18" />
      <path d="M0 34h114v30c0 9-7 14-16 14H16C7 78 0 73 0 64z" fill="#2d2521" />
      <path d="M6 40h102" stroke="#4a3e37" strokeWidth="2" />
      {/* the loaf inside, seen once the lid is off */}
      <g className="loaf"><path d="M14 36c0-22 19-34 43-34s43 12 43 34z" fill="var(--loaf)" />
        <path d="M30 22c14-12 40-12 54 0" stroke="var(--icing)" strokeWidth="3" fill="none" strokeLinecap="round" />
        <path d="M40 31c10-6 24-6 34 0" stroke="var(--icing)" strokeWidth="2" fill="none" strokeLinecap="round" opacity=".7" /></g>
      <g className="puff">{[0, 1, 2, 3].map(k => <path key={k} className={'p p' + k} d={`M${26 + k * 20} 22c-10-12 10-18 0-32s10-20 0-34`} />)}</g>
      <g className="lid"><path d="M-3 34c0-20 26-30 60-30s60 10 60 30z" fill="#3a302b" /><path d="M8 30c8-14 30-18 49-18" stroke="#5a4c44" strokeWidth="2.5" fill="none" strokeLinecap="round" />
        <rect x="47" y="-4" width="20" height="9" rx="4" fill="#231c18" /></g>
    </g>
  </g>
}

export function BakeLine() {
  return <figure className="bakeline">
    <svg viewBox="0 0 960 240" role="img" aria-label="Three brick ovens glowing. In front of each, a covered pot lifts its lid in a cloud of steam to show a scored loaf inside.">
      <defs>
        <radialGradient id="bk-fire" cx="50%" cy="85%" r="70%"><stop offset="0" stopColor="#ffd27a" /><stop offset=".45" stopColor="#f2a541" /><stop offset="1" stopColor="#8a3a12" stopOpacity=".2" /></radialGradient>
        <pattern id="bk-brick" width="24" height="12" patternUnits="userSpaceOnUse"><path d="M0 12h24M0 6h24M12 0v6M0 6v6M24 6v6" stroke="#3b1d0c" strokeWidth="1" fill="none" /></pattern>
      </defs>
      <rect x="0" y="196" width="960" height="44" fill="var(--plank)" opacity=".9" />
      {OVENS.map(i => <Oven key={i} i={i} />)}
    </svg>
    <figcaption>Every loaf bakes in its own covered pot. The lid holds in the steam for a crackling crust, then comes off so the crust can turn deep and dark.</figcaption>
  </figure>
}
