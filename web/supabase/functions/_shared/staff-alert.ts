// Kitchen alerts for Brownstone Kitchen: the email the kitchen's own inbox gets when someone new joins the waitlist or
// places a pre-order (Logan 2026-12-21: "add a function to send baker@... every time someone new joins the waitlist or
// completes a pre-order"). Pure functions (no Deno or Node APIs) so they can be tested anywhere. The inbox address is
// the function's secret BK_ALERT_TO and is never written in this public repo.
export type AlertKind = 'waitlist' | 'preorder'
export interface AlertPerson { name: string; email: string; place: number | null; listSize: number; via: string }
export interface AlertItem { name: string; qty: number; unitCents: number }
export interface AlertData {
  kind: AlertKind
  person: AlertPerson
  /** preorder only: the item just added, everything this person has set aside, and how many of this item are set aside in all */
  item?: AlertItem
  theirs?: AlertItem[]
  itemTotal?: { qty: number; people: number }
  /** preorder only: the pre-order also put them on the waitlist */
  joinedWithIt?: boolean
}
export interface RenderedAlert { subject: string; html: string; text: string }

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const money = (c: number) => '$' + (c / 100).toFixed(c % 100 ? 2 : 0)
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`
const VIA: Record<string, string> = { site: 'the website', preorder: 'a pre-order', staff: 'the kitchen' }

/** First name and last initial, so a subject line shown on a lock screen carries no full name. */
export function shortName(name: string, email: string) {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return (email || '').split('@')[0] || 'Someone'
  return parts.length === 1 ? parts[0] : `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`
}

export function renderStaffAlert(a: AlertData, siteUrl: string): RenderedAlert {
  const p = a.person, who = shortName(p.name, p.email)
  const place = p.place ? `#${p.place} of ${p.listSize}` : `off the list (${plural(p.listSize, 'person', 'people')} on it)`
  const board = `${(siteUrl || '').replace(/\/+$/, '')}/waitinglist.html`
  let subject: string, lead: string
  const facts: [string, string][] = [['Name', p.name || '(no name given)'], ['Email', p.email || '(none on file)']]

  if (a.kind === 'waitlist') {
    subject = `New on the waitlist: ${who} (#${p.place ?? '?'})`
    lead = `${who} joined the waitlist through ${VIA[p.via] ?? 'the website'}.`
    facts.push(['Place', place])
  } else {
    const it = a.item!, theirs = a.theirs ?? [it]
    const total = theirs.reduce((s, l) => s + l.qty * l.unitCents, 0)
    subject = `New pre-order: ${who}, ${it.qty} × ${it.name}`
    lead = `${who} set aside ${it.qty} × ${it.name} (${money(it.qty * it.unitCents)}).` +
      (a.joinedWithIt ? ' This pre-order also put them on the waitlist.' : '')
    facts.push(['Place', place])
    facts.push(['Their pre-order', `${theirs.map(l => `${l.qty} × ${l.name}`).join(', ')} (${money(total)})`])
    if (a.itemTotal) facts.push([`${it.name}, all members`, `${a.itemTotal.qty} set aside by ${plural(a.itemTotal.people, 'person', 'people')}`])
  }

  const text = [lead, '', ...facts.map(([k, v]) => `${k}: ${v}`), '', `Waiting list: ${board}`, '',
    'Brownstone Kitchen kitchen alert. Nothing is paid or reserved until the bake opens.'].join('\n')

  const row = ([k, v]: [string, string]) =>
    `<tr><td style="padding:6px 12px 6px 0;border-bottom:1px solid #c8c6bf;color:#6b5f58;font-family:Arial,Helvetica,sans-serif;font-size:13px;vertical-align:top;white-space:nowrap;">${esc(k)}</td><td style="padding:6px 0;border-bottom:1px solid #c8c6bf;">${esc(v)}</td></tr>`
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(subject)}</title></head>
<body style="margin:0;background:#e3e4e0;color:#33221c;font-family:Georgia,'Times New Roman',serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e3e4e0;"><tr><td align="center" style="padding:24px 14px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#f4f4f1;border-radius:10px;">
<tr><td style="padding:22px 26px 4px;font-family:Arial,Helvetica,sans-serif;font-weight:800;letter-spacing:.02em;font-size:13px;color:#6b5f58;">Brownstone Kitchen · kitchen alert</td></tr>
<tr><td style="padding:6px 26px 12px;font-size:17px;line-height:1.5;">${esc(lead)}</td></tr>
<tr><td style="padding:0 26px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:15px;line-height:1.4;">
${facts.map(row).join('\n')}
</table></td></tr>
<tr><td style="padding:18px 26px 24px;"><a href="${esc(board)}" style="display:inline-block;background:#33221c;color:#f4f4f1;text-decoration:none;padding:11px 18px;border-radius:999px;font-family:Arial,Helvetica,sans-serif;font-size:14px;">Open the Waiting list</a>
<p style="margin:14px 0 0;font-size:13px;color:#6b5f58;line-height:1.5;">Nothing is paid or reserved until the bake opens.</p></td></tr>
</table></td></tr></table></body></html>`
  return { subject, html, text }
}
