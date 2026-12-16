// The newsletter email: one renderer for the send function (Deno) and the Kitchen page preview (browser), so what Logan
// previews is what members receive. Pure functions, no Deno or Node APIs.
// Body format, kept plain on purpose: a blank line starts a paragraph, a line starting "## " is a heading, lines starting
// "- " are a list, and a bare https:// link on its own line becomes a button.
export interface NewsletterInput { subject: string; preheader: string; body: string }
export interface NewsletterLinks { siteUrl: string; unsubscribeUrl: string; canReply: boolean }
export interface RenderedNewsletter { subject: string; html: string; text: string }
type Block = { k: 'h'; t: string } | { k: 'p'; t: string } | { k: 'ul'; items: string[] } | { k: 'btn'; href: string }

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const LINK = /^https:\/\/\S+$/

export function blocks(body: string): Block[] {
  const out: Block[] = []
  for (const chunk of body.replace(/\r\n?/g, '\n').split(/\n\s*\n/)) {
    const lines = chunk.split('\n').map(l => l.trim()).filter(Boolean)
    let para: string[] = []
    const flush = () => { if (para.length) out.push({ k: 'p', t: para.join(' ') }); para = [] }
    for (const l of lines) {
      if (l.startsWith('## ')) { flush(); out.push({ k: 'h', t: l.slice(3).trim() }) }
      else if (l.startsWith('- ')) { flush(); const last = out[out.length - 1]; if (last?.k === 'ul') last.items.push(l.slice(2).trim()); else out.push({ k: 'ul', items: [l.slice(2).trim()] }) }
      else if (LINK.test(l)) { flush(); out.push({ k: 'btn', href: l }) }
      else para.push(l)
    }
    flush()
  }
  return out
}

export function renderNewsletter(n: NewsletterInput, s: NewsletterLinks): RenderedNewsletter {
  const site = s.siteUrl.replace(/\/+$/, '') + '/'
  const bs = blocks(n.body)
  const text = [
    ...bs.flatMap(b => b.k === 'h' ? [b.t.toUpperCase(), ''] : b.k === 'p' ? [b.t, ''] : b.k === 'ul' ? [...b.items.map(i => '  - ' + i), ''] : [b.href, '']),
    'Brownstone Kitchen', site, '',
    `You get this because you turned on the newsletter. Stop it: ${s.unsubscribeUrl}`,
  ].join('\n')
  const P = 'margin:0 0 14px;font-size:17px;line-height:1.6;'
  const body = bs.map(b => b.k === 'h' ? `<h2 style="margin:22px 0 8px;font-size:21px;line-height:1.25;font-weight:600;">${esc(b.t)}</h2>`
    : b.k === 'p' ? `<p style="${P}">${esc(b.t)}</p>`
    : b.k === 'ul' ? `<ul style="margin:0 0 14px;padding-left:20px;font-size:17px;line-height:1.6;">${b.items.map(i => `<li style="margin:0 0 4px;">${esc(i)}</li>`).join('')}</ul>`
    : `<p style="margin:6px 0 18px;"><a href="${esc(b.href)}" style="display:inline-block;background:#33221c;color:#f4f4f1;text-decoration:none;padding:12px 20px;border-radius:999px;font-family:Arial,Helvetica,sans-serif;font-size:15px;">${esc(/#week$|\/$/.test(b.href) ? 'See this week’s release' : 'Open the link')}</a></p>`).join('\n')
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(n.subject)}</title></head>
<body style="margin:0;background:#e3e4e0;color:#33221c;font-family:Georgia,'Times New Roman',serif;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(n.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e3e4e0;"><tr><td align="center" style="padding:28px 14px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#f4f4f1;border-radius:10px;">
<tr><td style="padding:26px 30px 4px;font-family:Arial,Helvetica,sans-serif;font-weight:800;letter-spacing:.02em;font-size:15px;"><a href="${esc(site)}" style="color:#33221c;text-decoration:none;">Brownstone Kitchen</a></td></tr>
<tr><td style="padding:8px 30px 0;"><h1 style="margin:0 0 16px;font-size:28px;line-height:1.15;font-weight:600;">${esc(n.subject)}</h1>
${body}
</td></tr>
<tr><td style="padding:10px 30px 26px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#6b5f58;">
${s.canReply ? 'Reply to this email to reach the kitchen. ' : ''}You get this because you turned on the newsletter on your Brownstone Kitchen profile.
<a href="${esc(s.unsubscribeUrl)}" style="color:#6b5f58;">Stop these emails</a>.</td></tr>
</table></td></tr></table></body></html>`
  return { subject: n.subject, html, text }
}
