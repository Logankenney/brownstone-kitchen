// Downloads the generated originals into src/assets so the site self-hosts them.
// Run on any machine with normal internet access:  npm run media:fetch
import { readFile, writeFile } from 'node:fs/promises'
const src = await readFile(new URL('../src/content/media.ts', import.meta.url), 'utf8')
const want = { table: 'table.png', crumb: 'crumb.png', tableVideo: 'table-video.mp4' }
for (const [key, file] of Object.entries(want)) {
  const m = src.match(new RegExp(`${key}: '([^']+)'`))
  if (!m) { console.log('skip', key); continue }
  const res = await fetch(m[1])
  if (!res.ok) { console.error(key, res.status); continue }
  await writeFile(new URL(`../src/assets/${file}`, import.meta.url), Buffer.from(await res.arrayBuffer()))
  console.log('saved src/assets/' + file)
}
