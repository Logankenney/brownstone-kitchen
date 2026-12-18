import { useId } from 'react'
import full from '../assets/brownstone-kitchen-logo.svg?raw'
import mark from '../assets/brownstone-kitchen-mark.svg?raw'
import '../assets/brownstone-kitchen-logo.css'

// The round logo, drawn inline so it uses the page's Fraunces and its animation plays: the bakery from the top of the
// home page, its windows breathing, the sign glowing, pendants swaying, steam from the chimney, the door opening now and
// then (Logan 2026-12-18; made by scripts/logo.py). "mark" is the bakery alone, closer in, for small sizes where the
// lettering round the ring can't be read. The SVG's own <style> is dropped (the Content-Security-Policy allows no inline
// styles); the same rules come from brownstone-kitchen-logo.css. Each copy gets its own ids so two can share a page.
const strip = (s: string) => s.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<title>[\s\S]*?<\/title>/, '')
const art = { full: strip(full), mark: strip(mark) }
export function Logo({ size, variant = 'full', className }: { size: number, variant?: 'full' | 'mark', className?: string }) {
  const id = 'bkl' + useId().replace(/[^a-zA-Z0-9]/g, '') + '-'
  const svg = art[variant].replace(/(id="|#)bkl-/g, '$1' + id).replace('role="img"', `width="${size}" height="${size}" focusable="false"`)
  return <span className={'logo' + (className ? ' ' + className : '')} aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
}
