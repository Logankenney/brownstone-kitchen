// Saves the full-resolution Brownstone Kitchen generations into this media folder with clear names.
// Run from the web folder on a computer with normal internet access:  node media/download-originals.mjs
// (The links are this project's own generations on the Artlist CDN; they stay valid until 2036.)
import { readFile, writeFile } from 'node:fs/promises'
const src = await readFile(new URL('../src/content/media.ts', import.meta.url), 'utf8')
const want = {
  table: 'brownstone-flatlay-21x9-2k.png',
  crumb: 'brownstone-crumb-hands-4x5-2k.png',
  tableVideo: 'brownstone-table-video-5s-1080p.mp4',
}
for (const [key, file] of Object.entries(want)) {
  const m = src.match(new RegExp(`${key}: '([^']+)'`))
  if (!m) { console.log('not found in media.ts:', key); continue }
  const res = await fetch(m[1])
  if (!res.ok) { console.error(file, 'failed with', res.status); continue }
  await writeFile(new URL(file, import.meta.url), Buffer.from(await res.arrayBuffer()))
  console.log('saved media/' + file)
}
