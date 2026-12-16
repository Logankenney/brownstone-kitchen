import type { ReactNode } from 'react'

// The divider repository. A divider is the moving garland between two items on the release page.
// Each theme is a name and the row of little drawings it repeats. To add a theme, add an entry to dividerThemes
// (and a drawing to minis if it needs a new one); it then shows in the Kitchen page's Site text tab, where Logan picks
// the one the site uses (bk_content 'site.divider'). Every drawing is made here, on a 24 by 22 grid: nothing is downloaded.

const cream = 'var(--icing)', line = { fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
const spiral = (cx: number, cy: number, r: number, turns: number) => Array.from({ length: turns * 20 + 1 }, (_, i) => {
  const a = i / 20 * 2 * Math.PI, q = r * i / (turns * 20)
  return `${i ? 'L' : 'M'}${(cx + q * Math.cos(a)).toFixed(1)} ${(cy + q * Math.sin(a)).toFixed(1)}`
}).join('')
const pine = <><rect x="11" y="17" width="2" height="4" fill="var(--plank)" /><path d="M12 2l5 7H7zM12 6l6.5 8h-13zM12 10l8 9H4z" fill="var(--dill)" /></>
const spark = 'M12 3l2 6.8 6.8 2.2-6.8 2.2L12 21l-2-6.8L3.2 12 10 9.8z'
const lid = <rect x="7" y="1.5" width="10" height="4.5" rx="1.3" fill="var(--plank)" />

export const minis = {
  // the pantry
  boule: <><path d="M2 20.5c0-9 4-14.5 10-14.5s10 5.5 10 14.5z" fill="var(--loaf)" /><path d="M8 11.5c2-2 6-2 8 0M6.5 16c3-2 8-2 11 0" stroke={cream} strokeWidth="1.3" {...line} /></>,
  batard: <><path d="M1 20.5c0-7 5-11.5 11-11.5s11 4.5 11 11.5z" fill="var(--loaf)" /><path d="M7 13l1.8 4M11.2 12l1.8 4M15.4 13l1.8 4" stroke={cream} strokeWidth="1.3" {...line} /></>,
  slab: <><rect x="1.5" y="10.5" width="21" height="10" rx="4" fill="var(--loaf)" />{[[6, 14], [11, 17], [15, 13.5], [19, 17]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.1" fill={cream} />)}</>,
  crackers: <><rect x="3" y="16" width="18" height="4.5" rx="1" fill="var(--kraft)" /><rect x="4.5" y="10.5" width="16" height="4.5" rx="1" fill="var(--loaf)" transform="rotate(-4 12 13)" /><rect x="3.5" y="5" width="17" height="4.5" rx="1" fill="var(--kraft)" transform="rotate(3 12 7)" /></>,
  pasta: <><ellipse cx="12" cy="14.5" rx="10.5" ry="6.5" fill="var(--pasta)" /><path d="M4.5 14c2-4.5 13-4.5 15 0M6.5 17c2-3.5 9-3.5 11 0M9 11.5c2-2 4.5-2 6 0" stroke="var(--plank)" strokeOpacity=".55" strokeWidth="1.1" {...line} /></>,
  pizza: <><circle cx="12" cy="11.5" r="9.5" fill="var(--loaf)" /><circle cx="12" cy="11.5" r="7.3" fill="var(--sauce)" />{[[9, 9], [15, 10], [11.5, 14.5]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.7" fill={cream} />)}<circle cx="15" cy="14.5" r="1" fill="var(--dill)" /></>,
  jar: <>{lid}<rect x="5" y="5.5" width="14" height="15.5" rx="3.5" fill="var(--dill)" fillOpacity=".3" stroke="var(--dill)" strokeWidth="1.2" /><rect x="8" y="8.5" width="3.2" height="10" rx="1.6" fill="var(--dill)" /><rect x="12.8" y="9.5" width="3.2" height="9" rx="1.6" fill="var(--dill)" /></>,
  sauce: <>{lid}<rect x="5" y="5.5" width="14" height="15.5" rx="3.5" fill="var(--sauce)" /><rect x="7.5" y="10.5" width="9" height="6" rx="1.2" fill={cream} /></>,
  pinwheel: <><circle cx="12" cy="11.5" r="9.8" fill="var(--loaf)" /><path d={spiral(12, 11.5, 7.6, 2.5)} stroke="var(--plank)" strokeWidth="1.5" {...line} /></>,
  box: <><rect x="3" y="8" width="18" height="12.5" rx="1.5" fill="var(--kraft)" /><path d="M12 8v12.5M3 13.5h18" stroke="var(--plank)" strokeWidth="1.2" {...line} /><path d="M12 8c-3-4.5-6-2-3 0M12 8c3-4.5 6-2 3 0" stroke="var(--plank)" strokeWidth="1.2" {...line} /></>,
  bag: <><path d="M6.5 20.5l-1.5-11.5 3-3.5h8l3 3.5-1.5 11.5z" fill="var(--kraft)" /><path d="M8 5.5h8" stroke="var(--plank)" strokeWidth="1.6" {...line} /><rect x="9" y="11" width="6" height="5" rx="1" fill={cream} /></>,
  // bake day
  wheat: <><path d="M12 21V6" stroke="var(--plank)" strokeWidth="1.2" {...line} />{[8, 11.5, 15].map(y => <g key={y} fill="var(--pasta)"><ellipse cx="9.3" cy={y} rx="1.7" ry="3" transform={`rotate(-32 9.3 ${y})`} /><ellipse cx="14.7" cy={y} rx="1.7" ry="3" transform={`rotate(32 14.7 ${y})`} /></g>)}<ellipse cx="12" cy="4" rx="1.7" ry="3" fill="var(--pasta)" /></>,
  pin: <g transform="rotate(-22 12 11)"><rect x="0.5" y="10" width="23" height="2.4" rx="1.2" fill="var(--plank)" /><rect x="5" y="7.5" width="14" height="7.4" rx="3.5" fill="var(--kraft)" /></g>,
  // by the lake
  pine,
  cabin: <><rect x="15" y="3.5" width="2.6" height="6" fill="var(--plank)" /><path d="M2.5 12.5l9.5-8.5 9.5 8.5z" fill="var(--sauce)" /><rect x="5" y="12" width="14" height="8.5" fill="var(--plank)" /><rect x="10" y="13.8" width="4" height="4.2" rx=".5" fill="var(--ember)" /></>,
  canoe: <><path d="M1.5 10.5h21c-2 5.5-5.5 7.5-10.5 7.5s-8.5-2-10.5-7.5z" fill="var(--loaf)" /><path d="M3 21h6M13 21h8" stroke="var(--dill)" strokeWidth="1.3" {...line} /></>,
  spark: <path d={spark} fill="var(--ember)" />,
  // a day in the city
  brownstone: <><rect x="4" y="3" width="16" height="16.5" fill="var(--plank)" /><rect x="3" y="1.5" width="18" height="2.6" rx=".6" fill="var(--sauce)" />
    {[[6, 5.5], [11, 5.5], [16, 5.5], [6, 10.5]].map(([x, y]) => <rect key={x + '' + y} x={x - .3} y={y - .3} width="3.6" height="4" rx="1.4" fill={cream} />)}
    {[[6, 5.5], [11, 5.5], [16, 5.5], [6, 10.5]].map(([x, y]) => <rect key={'w' + x + y} x={x + .3} y={y + .4} width="2.4" height="3" rx=".9" fill="var(--ember)" />)}
    <rect x="14.5" y="9.5" width="4" height="6" rx="2" fill="var(--sauce)" /><path d="M9.5 21h11v-5.5h-5z" fill="var(--kraft)" /><path d="M9 18.5l5.5-5.5" stroke={cream} strokeWidth="1.1" {...line} /><path d="M10.8 19.2h9.7M13.2 17.5h7.3" stroke="var(--plank)" strokeWidth=".8" {...line} /></>,
  taxi: <><path d="M3 15.5c0-2 1-3 2.5-3.3l2-3.7h9l2 3.7c1.5.3 2.5 1.3 2.5 3.3v2H3z" fill="var(--pasta)" /><rect x="10" y="6" width="4" height="2" rx=".5" fill="var(--plank)" />
    <path d="M8.3 9.5h3.3v2.7H7zM12.4 9.5h3.3l1.3 2.7h-4.6z" fill={cream} /><path d="M3 14.5h18" stroke="var(--plank)" strokeWidth=".9" strokeDasharray="1.4 1.4" fill="none" />
    <circle cx="7" cy="18" r="2.2" fill="var(--plank)" /><circle cx="17" cy="18" r="2.2" fill="var(--plank)" /></>,
  lamp: <><path d="M9 21.5V6.5a3.5 3.5 0 0 1 7 0" stroke="var(--plank)" strokeWidth="1.6" {...line} /><path d="M6.5 21.5h5" stroke="var(--plank)" strokeWidth="1.8" {...line} />
    <path d="M13.5 7.5h5l-1 4.5h-3z" fill="var(--plank)" /><circle cx="16" cy="11.5" r="1.8" fill="var(--ember)" /></>,
  coffee: <><path d="M6 7.5h12l-1.6 13h-8.8z" fill={cream} stroke="var(--kraft)" strokeWidth="1" strokeLinejoin="round" /><rect x="5" y="5.5" width="14" height="2.4" rx=".8" fill="var(--plank)" />
    <rect x="7.2" y="11.5" width="9.6" height="4.5" fill="var(--dill)" /><path d="M10 2.5c-1 1 1 1.6 0 2.6M13.5 2.5c-1 1 1 1.6 0 2.6" stroke="var(--kraft)" strokeWidth=".9" {...line} /></>,
  pretzel: <><path d="M12 15.5c-3 2.5-8 2-8-2.5 0-5 6.5-7.5 8-2 1.5-5.5 8-3 8 2 0 4.5-5 5-8 2.5zM8.5 19.5l3.5-4 3.5 4" stroke="var(--loaf)" strokeWidth="2.6" {...line} />
    {[[6.5, 11.5], [16.5, 11], [12, 12.5], [9.5, 15.5]].map(([x, y]) => <circle key={x + '' + y} cx={x} cy={y} r=".6" fill={cream} />)}</>,
  hydrant: <><path d="M8 9.5a4 4 0 0 1 8 0z" fill="var(--sauce)" /><rect x="11" y="3.5" width="2" height="2.5" rx=".5" fill="var(--sauce)" /><rect x="7.5" y="9.5" width="9" height="10" rx="1" fill="var(--sauce)" />
    <rect x="5" y="12" width="3" height="3" rx=".6" fill="var(--sauce)" /><rect x="16" y="12" width="3" height="3" rx=".6" fill="var(--sauce)" /><rect x="6.5" y="19.5" width="11" height="2" rx=".5" fill="var(--plank)" /></>,
  // kitchen garden
  tomato: <><circle cx="12" cy="13" r="8" fill="var(--sauce)" /><path d="M12 6.5c-1.5-2-3.5-2.5-5.5-1.5 1.5 1.5 3 2.3 5.5 1.5zM12 6.5c1.5-2 3.5-2.5 5.5-1.5-1.5 1.5-3 2.3-5.5 1.5zM12 6.5V2.5" stroke="var(--dill)" strokeWidth="1.3" fill="var(--dill)" strokeLinecap="round" strokeLinejoin="round" /></>,
  garlic: <><path d="M12 2.5c0 3.5-7.5 5.5-7.5 12 0 4 3.2 6 7.5 6s7.5-2 7.5-6c0-6.5-7.5-8.5-7.5-12z" fill={cream} stroke="var(--kraft)" strokeWidth="1.2" /><path d="M12 9v11M8.5 12.5c-1 2.5-1 5 0 7M15.5 12.5c1 2.5 1 5 0 7" stroke="var(--kraft)" strokeWidth="1" {...line} /></>,
  rosemary: <path d={'M12 21V3' + [6, 9, 12, 15, 18].map(y => `M12 ${y}l-4.2-3.2M12 ${y}l4.2-3.2`).join('')} stroke="var(--dill)" strokeWidth="1.5" {...line} />,
  chili: <><path d="M7 6.5c-1.5 6 1.5 12 11 14-5.5-4-5.5-8.5-5.5-14z" fill="var(--sauce)" /><path d="M9.8 6.5c0-2 1-3.5 3.2-3.5" stroke="var(--dill)" strokeWidth="1.6" {...line} /></>,
  // holiday
  holly: <><path d="M2 14.5c1-1.5.5-3 2-3.5s2-2 3.5-1.5 2.5-1 4.5 1c-.5 2.5-2 2.5-2.5 4s-2 1-3 2.5-3-1-4.5-2.5zM22 14.5c-1-1.5-.5-3-2-3.5s-2-2-3.5-1.5-2.5-1-4.5 1c.5 2.5 2 2.5 2.5 4s2 1 3 2.5 3-1 4.5-2.5z" fill="var(--dill)" />{[[12, 6], [10, 9], [14, 9]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="2" fill="var(--sauce)" />)}</>,
  ginger: <><circle cx="12" cy="5.5" r="3.6" fill="var(--loaf)" /><path d="M5 10.5h14v3h-4.3l2.8 6.5h-3.3L12 16l-2.2 4h-3.3l2.8-6.5H5z" fill="var(--loaf)" stroke="var(--loaf)" strokeWidth="1.6" strokeLinejoin="round" /><circle cx="12" cy="11.5" r=".9" fill={cream} /><circle cx="12" cy="14" r=".9" fill={cream} /><path d="M10.8 6.3c.7.7 1.7.7 2.4 0" stroke={cream} strokeWidth=".8" {...line} /></>,
  cane: <><path d="M9 20V8.5a4 4 0 0 1 8 0V10" stroke={cream} strokeWidth="3.6" {...line} /><path d="M9 20V8.5a4 4 0 0 1 8 0V10" stroke="var(--sauce)" strokeWidth="3.6" strokeDasharray="2.4 3" fill="none" /></>,
  tree: <>{pine}<path d={spark} fill="var(--ember)" transform="translate(8.4 -1.2) scale(.3)" />{[[10, 8, 'var(--sauce)'], [14, 12, 'var(--ember)'], [9, 15.5, cream], [15, 16.5, 'var(--sauce)']].map(([x, y, c]) => <circle key={x} cx={x} cy={y} r="1.1" fill={c as string} />)}</>,
} satisfies Record<string, ReactNode>
export type MiniKind = keyof typeof minis

export interface DividerTheme { name: string; about: string; minis: MiniKind[] }
export const dividerThemes: Record<string, DividerTheme> = {
  pantry: { name: 'From the pantry', about: 'Bread, pasta, sauce and pickles.', minis: ['boule', 'pasta', 'sauce', 'jar'] },
  bakeday: { name: 'Bake day', about: 'Loaves, wheat, pinwheels and the rolling pin.', minis: ['batard', 'wheat', 'pinwheel', 'pin', 'boule', 'wheat'] },
  city: { name: 'Day in the city', about: 'A brownstone stoop, a yellow cab, a street lamp, coffee, a pretzel and a hydrant.', minis: ['brownstone', 'taxi', 'lamp', 'coffee', 'pretzel', 'hydrant'] },
  garden: { name: 'Kitchen garden', about: 'Tomatoes, garlic, rosemary and chilies.', minis: ['tomato', 'rosemary', 'garlic', 'chili', 'rosemary'] },
  holiday: { name: 'Holiday', about: 'Holly, gingerbread, candy canes and a little tree.', minis: ['holly', 'ginger', 'cane', 'tree', 'spark'] },
}
export const defaultDivider = 'pantry'
/** themes that were renamed: a saved choice of the old name shows the new one */
export const dividerRenamed: Record<string, string> = { lakeside: 'city' }   // Logan 2026-12-15: "change day on the lake to day in the city"

export function Mini({ kind, className }: { kind: MiniKind; className?: string }) {
  return <svg className={'mini' + (className ? ' ' + className : '')} viewBox="0 0 24 22" width="24" height="22" aria-hidden="true">{minis[kind]}</svg>
}
