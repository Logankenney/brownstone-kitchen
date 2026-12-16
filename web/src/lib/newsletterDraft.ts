// A first draft of the week's newsletter from the release itself, so an issue never starts from a blank page. The
// Kitchen page's "Start from this week's release" and the Claude Duet handoff (docs/NEWSLETTER.md) write the same shape.
import type { Product, Release } from './types'
import { fmtTime, money, slotLabel } from './store'
import { dayWords } from './days'

/** ISO week, for the campaign tag the analytics expect: justproofed-2026-w51 (analytics/METRICS.md). */
export function isoWeek(dateIso: string) {
  const d = new Date(dateIso.slice(0, 10) + 'T12:00:00Z'); const day = (d.getUTCDay() + 6) % 7
  d.setUTCDate(d.getUTCDate() - day + 3); const y = d.getUTCFullYear(); const jan4 = new Date(Date.UTC(y, 0, 4))
  return { year: y, week: 1 + Math.round(((d.getTime() - jan4.getTime()) / 864e5 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7) }
}
export const campaignFor = (r: Release) => { const w = isoWeek(r.weekOf); return `justproofed-${w.year}-w${String(w.week).padStart(2, '0')}` }

export function draftFromRelease(r: Release, products: Product[], siteUrl: string) {
  const items = r.items.filter(i => i.stock > 0).map(i => ({ i, p: products.find(p => p.id === i.productId) })).filter(x => x.p)
  const site = siteUrl.replace(/#.*$/, '').replace(/\/+$/, '')
  const body = [
    Date.now() >= Date.parse(r.opensAt) ? `${r.title} is open now. Ordering closes ${fmtTime(r.closesAt)}, or sooner if the rack empties.`
      : `${r.title} opens ${fmtTime(r.opensAt)} and closes ${fmtTime(r.closesAt)}, or sooner if the rack empties.`,
    r.story?.trim() ?? '',
    '## On the rack this week',
    items.map(({ i, p }) => `- ${p!.name}, ${money(i.priceCents)}${i.pickupDays?.length ? ` (${dayWords(i.pickupDays)} pickup)` : ''}`).join('\n'),
    '## Pickup',
    `Choose a window when you order: ${r.slots.map(slotLabel).join('; ')}. The address comes with your confirmation.`,
    `${site}/#week`,
  ].filter(Boolean).join('\n\n')
  return { subject: `${r.title} is on the rack`, preheader: `${items.length} things from the oven this week. Ordering closes ${fmtTime(r.closesAt)}.`, body, campaign: campaignFor(r), releaseId: r.id }
}
