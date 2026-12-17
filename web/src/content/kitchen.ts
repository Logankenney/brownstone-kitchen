// Logan's own photos from the kitchen (the Jarvis media library, BKM ids). Only photos he has approved for public use are
// copied into src/assets/kitchen; the rest stay in the library. Logan 2026-12-16: "use this to make the site 100% better".
// They tell the story of making by hand, so they go on the Our kitchen page and the home page's "Made the slow way" band,
// never on a product listing (each product keeps its own single-item picture). To add one: copy the library's web file
// here as <id>.webp (900 px wide is plenty) and add a line below.
const files = import.meta.glob('../assets/kitchen/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>

// Logan 2026-12-17 picked these one by one from the full run of 21 ("choose full step pictures of the pasta making", then a
// "yes" on each), in the order the work happens. BKM-0020 has the dough cut-outs below the board painted out at his ask
// ("remove characters from bottom below the cutting board").
const list = [
  { id: 'BKM-0001', alt: 'Hands whisking eggs into a well of flour on a white counter', caption: 'Eggs into a well of flour, whisked in by hand.' },
  { id: 'BKM-0008', alt: 'A folded block of rested pasta dough on a wooden board, a wine bottle and a bowl of flour behind', caption: 'Kneaded, folded and left to rest.' },
  { id: 'BKM-0010', alt: 'A wide sheet of rolled pasta dough with a heart drawn in the flour, a green bottle used as a rolling pin beside it', caption: 'Rolled out wide, with a little love in the flour.' },
  { id: 'BKM-0012', alt: 'A white bowl heaped with freshly cut ribbons of pasta', caption: 'Cut into ribbons, by knife.' },
  { id: 'BKM-0013', alt: 'Nests of fresh pasta on a wooden board with a knife beside them', caption: 'Twisted into nests on the board.' },
  { id: 'BKM-0014', alt: 'Nests of fresh pasta on a board and in a bowl on a kitchen counter, a lamp lit behind', caption: 'A whole batch, ready by lamplight.' },
  { id: 'BKM-0020', alt: 'Close view of floured pasta nests on a wooden board', caption: 'Floured so they keep their shape.' },
  { id: 'BKM-0019', alt: 'A bowl of finished pasta on the counter beside a glass', caption: 'Dinner.' },
]

export const kitchenPhotos = list.map(p => ({ ...p, src: files[`../assets/kitchen/${p.id}.webp`] })).filter(p => p.src)
