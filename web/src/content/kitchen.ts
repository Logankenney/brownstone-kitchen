// Logan's own photos from the kitchen (the Jarvis media library, BKM ids). Only photos he has approved for public use are
// copied into src/assets/kitchen; the rest stay in the library. Logan 2026-12-16: "use this to make the site 100% better".
// They tell the story of making by hand, so they go on the Our kitchen page and the home page's "Made the slow way" band,
// never on a product listing (each product keeps its own single-item picture). To add one: copy the library's web file
// here as <id>.webp (900 px wide is plenty) and add a line below.
const files = import.meta.glob('../assets/kitchen/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>

const list = [
  { id: 'BKM-0001', alt: 'Hands whisking eggs into a well of flour on a white counter', caption: 'Eggs into a well of flour, whisked in by hand.' },
  { id: 'BKM-0002', alt: 'A hand pressing out a round of rested dough on a floured counter', caption: 'The dough rests, then is pressed out on the counter.' },
  { id: 'BKM-0003', alt: 'Two hands folding and pressing a sheet of dough', caption: 'Folded and pressed, again and again.' },
  { id: 'BKM-0006', alt: 'Hands flat on a thin sheet of dough, smoothing it out across the counter', caption: 'Rolled out thin, by hand, on the kitchen counter.' },
]

export const kitchenPhotos = list.map(p => ({ ...p, src: files[`../assets/kitchen/${p.id}.webp`] })).filter(p => p.src)
