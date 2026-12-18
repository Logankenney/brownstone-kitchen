// Order emails for Brownstone Kitchen: what the customer receives when an order is reserved, ready, or cancelled.
// Pure functions (no Deno or Node APIs) so they can be tested anywhere. The street address is passed in from the
// function's secret BK_PICKUP_ADDRESS and is never part of the public site.
export type EmailKind = 'confirmed' | 'ready' | 'cancelled'
export interface EmailOrder {
  code: string
  customerName: string
  lines: { name: string; qty: number; unitCents: number }[]
  totalCents: number
  paymentStatus: string
  releaseTitle: string
  slot: { start: string; end: string } | null
  note: string | null
}
export interface EmailSettings { pickupAddress: string; siteUrl: string; canReply: boolean }
export interface RenderedEmail { subject: string; html: string; text: string }

const tz = 'America/New_York'
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const money = (c: number) => '$' + (c / 100).toFixed(c % 100 ? 2 : 0)
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).replace(':00', '').replace(' AM', ' am').replace(' PM', ' pm')
export function windowLabel(s: { start: string; end: string }) {
  const day = new Date(s.start).toLocaleDateString('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric' })
  const a = clock(s.start), b = clock(s.end)
  return `${day}, ${a.replace(/ (am|pm)$/, m => (b.endsWith(m) ? '' : m))} to ${b}`
}
const payLine = (p: string, total: number) =>
  p === 'paid' ? `Paid: ${money(total)}.` : p === 'comped' ? 'This one is on us.' : `Still to pay: ${money(total)}, before pickup.`

export function renderOrderEmail(kind: EmailKind, o: EmailOrder, s: EmailSettings): RenderedEmail {
  const first = (o.customerName || '').trim().split(/\s+/)[0] || 'there'
  const when = o.slot ? windowLabel(o.slot) : 'the pickup time we agreed'
  const track = `${s.siteUrl.replace(/\/+$/, '')}/#order-${encodeURIComponent(o.code)}`
  const addr = s.pickupAddress.trim().split(/\s*\n\s*|\s*\|\s*/).filter(Boolean)
  const head = {
    confirmed: { subject: `Your Brownstone Kitchen order ${o.code} is reserved`, lead: `Your order is reserved for ${when}.` },
    ready: { subject: `Your Brownstone Kitchen order ${o.code} is ready`, lead: `Your order is ready. Come by ${when}.` },
    cancelled: { subject: `Your Brownstone Kitchen order ${o.code} is cancelled`, lead: `Your order ${o.code} is cancelled, and nothing is owed.` },
  }[kind]
  const showPickup = kind !== 'cancelled'
  const lines = o.lines.map(l => ({ t: `${l.qty} × ${l.name}`, p: money(l.qty * l.unitCents) }))

  const text = [
    `Hi ${first},`, '', head.lead, '',
    `Order ${o.code}${o.releaseTitle ? ` (${o.releaseTitle})` : ''}`,
    ...lines.map(l => `  ${l.t}  ${l.p}`), `  Total  ${money(o.totalCents)}`, '',
    ...(showPickup ? ['Pickup', `  ${when}`, ...addr.map(a => '  ' + a), '', payLine(o.paymentStatus, o.totalCents), ''] : []),
    ...(o.note && kind === 'confirmed' ? [`Your note: ${o.note}`, ''] : []),
    kind === 'confirmed' ? `Follow your order or cancel it before ordering closes: ${track}` : `Your order: ${track}`, '',
    'Brownstone Kitchen', ...(s.canReply ? ['Reply to this email if anything changes.'] : []),
  ].join('\n')

  const row = (a: string, b: string, strong = false) =>
    `<tr><td style="padding:6px 0;border-bottom:1px solid #c8c6bf;${strong ? 'font-weight:700;' : ''}">${esc(a)}</td><td style="padding:6px 0;border-bottom:1px solid #c8c6bf;text-align:right;${strong ? 'font-weight:700;' : ''}">${esc(b)}</td></tr>`
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(head.subject)}</title></head>
<body style="margin:0;background:#e3e4e0;color:#33221c;font-family:Georgia,'Times New Roman',serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e3e4e0;"><tr><td align="center" style="padding:28px 14px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#f4f4f1;border-radius:10px;">
<tr><td style="padding:26px 28px 6px;font-family:Arial,Helvetica,sans-serif;font-weight:800;letter-spacing:.02em;font-size:15px;">Brownstone Kitchen</td></tr>
<tr><td style="padding:6px 28px 0;font-size:17px;line-height:1.55;"><p style="margin:0 0 12px;">Hi ${esc(first)},</p><p style="margin:0 0 18px;">${esc(head.lead)}</p></td></tr>
<tr><td style="padding:0 28px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:15px;line-height:1.4;">
<tr><td colspan="2" style="padding:0 0 6px;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#6b5f58;">Order ${esc(o.code)}${o.releaseTitle ? ` · ${esc(o.releaseTitle)}` : ''}</td></tr>
${lines.map(l => row(l.t, l.p)).join('\n')}
${row('Total', money(o.totalCents), true)}
</table></td></tr>
${showPickup ? `<tr><td style="padding:20px 28px 0;font-size:15px;line-height:1.5;">
<p style="margin:0 0 4px;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#6b5f58;">Pickup</p>
<p style="margin:0 0 4px;font-weight:700;">${esc(when)}</p>
<p style="margin:0 0 14px;">${addr.map(esc).join('<br>')}</p>
<p style="margin:0;">${esc(payLine(o.paymentStatus, o.totalCents))}</p></td></tr>` : ''}
${o.note && kind === 'confirmed' ? `<tr><td style="padding:14px 28px 0;font-size:15px;color:#6b5f58;">Your note: ${esc(o.note)}</td></tr>` : ''}
<tr><td style="padding:22px 28px 26px;"><a href="${esc(track)}" style="display:inline-block;background:#33221c;color:#f4f4f1;text-decoration:none;padding:12px 18px;border-radius:999px;font-family:Arial,Helvetica,sans-serif;font-size:15px;">${kind === 'confirmed' ? 'Follow your order' : 'See your order'}</a>
${s.canReply ? '<p style="margin:16px 0 0;font-size:13px;color:#6b5f58;line-height:1.5;">Reply to this email if anything changes.</p>' : ''}</td></tr>
</table></td></tr></table></body></html>`
  return { subject: head.subject, html, text }
}
