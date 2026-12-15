// Resend webhooks: signature check (Svix scheme) and mapping to one bk_email_events row.
// Pure functions, no imports: they run the same in Supabase Edge (Deno) and in the Node tests.

export type EmailRow = {
  at: string; day: string; kind: string; email_id: string; campaign: string; link_host: string | null; svix_id: string
}

const b64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))
const toB64 = (u: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(u)))

/** Checks a Resend webhook. secret is the endpoint's signing secret ("whsec_..."). Rejects messages over 5 minutes old. */
export async function verifySvix(secret: string, h: { id: string | null; timestamp: string | null; signature: string | null },
                                 body: string, nowSec = Math.floor(Date.now() / 1000)): Promise<boolean> {
  if (!secret || !h.id || !h.timestamp || !h.signature) return false
  const ts = Number(h.timestamp)
  if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > 300) return false
  const key = await crypto.subtle.importKey('raw', b64(secret.replace(/^whsec_/, '')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const want = toB64(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${h.id}.${h.timestamp}.${body}`)))
  // the header holds one or more "v1,<base64>" entries separated by spaces
  return h.signature.split(' ').some(part => { const [v, sig] = part.split(','); return v === 'v1' && timingSafeEqual(sig ?? '', want) })
}

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

const kinds: Record<string, string> = {
  'email.sent': 'sent', 'email.delivered': 'delivered', 'email.delivery_delayed': 'delivery_delayed',
  'email.opened': 'opened', 'email.clicked': 'clicked', 'email.bounced': 'bounced', 'email.complained': 'complained',
}

/** New York calendar day of an instant, as YYYY-MM-DD. */
export function nyDay(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
}

/** The campaign tag: Resend sends tags as {name: value} or [{name, value}]. We read the tag named "campaign". */
export function campaignOf(tags: unknown): string {
  let v: unknown
  if (Array.isArray(tags)) v = tags.find((t: any) => t?.name === 'campaign')?.value
  else if (tags && typeof tags === 'object') v = (tags as any).campaign
  const s = String(v ?? '').toLowerCase().replace(/[^a-z0-9_.-]/g, '-').replace(/^[^a-z0-9]+/, '').slice(0, 80)
  return s || 'untagged'
}

/** Maps one webhook payload to a row, or null for an event we don't count. Never keeps the address or the subject. */
export function mapResendEvent(p: any, svixId: string): EmailRow | null {
  const at = String(p?.created_at ?? p?.data?.created_at ?? new Date().toISOString())
  if (p?.type === 'contact.updated') {
    if (!p?.data?.unsubscribed) return null
    return { at, day: nyDay(at), kind: 'unsubscribed', email_id: String(p.data.id ?? svixId).slice(0, 80), campaign: 'list', link_host: null, svix_id: svixId }
  }
  const kind = kinds[p?.type]; const id = p?.data?.email_id
  if (!kind || !id) return null
  let host: string | null = null
  if (kind === 'clicked' && p.data.click?.link) {
    try { host = new URL(p.data.click.link).hostname.toLowerCase().replace(/^www\./, '') } catch { host = null }
  }
  return { at, day: nyDay(at), kind, email_id: String(id).slice(0, 80), campaign: campaignOf(p.data.tags), link_host: host, svix_id: svixId }
}
