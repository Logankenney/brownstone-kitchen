// Folds dist-single's JS and CSS into one self-contained index.html (used for the private preview).
import { readFileSync, writeFileSync } from 'node:fs'
const dir = new URL('../dist-single/', import.meta.url)
let html = readFileSync(new URL('index.html', dir), 'utf8')
html = html.replace(/<script type="module" crossorigin src="\.\/(assets\/[^"]+)"><\/script>/, (_, f) =>
  '<script type="module">' + readFileSync(new URL(f, dir), 'utf8').replace(/<\/script/gi, '<\\/script') + '</script>')
html = html.replace(/<link rel="stylesheet" crossorigin href="\.\/(assets\/[^"]+)">/, (_, f) => '<style>' + readFileSync(new URL(f, dir), 'utf8') + '</style>')
// the shared preview has no other files: the tab icon goes in as a data URL, the rest of the icon links are dropped
html = html.replace(/<link rel="icon" type="image\/png" sizes="32x32" href="[^"]*favicon-32\.png">/, () =>
  '<link rel="icon" type="image/png" sizes="32x32" href="data:image/png;base64,' + readFileSync(new URL('favicon-32.png', dir)).toString('base64') + '">')
html = html.replace(/<link rel="(?:icon|apple-touch-icon|manifest)" href="[^"]*(?:favicon\.ico|apple-touch-icon\.png|site\.webmanifest)"[^>]*>\n?/g, '')
// the module script must run after #root exists
html = html.replace(/(<script type="module">[\s\S]*?<\/script>)([\s\S]*?)(<\/body>)/, '$2$1\n$3')
writeFileSync(new URL('index.html', dir), html)
console.log('single file', (html.length / 1024).toFixed(0) + ' KB')
