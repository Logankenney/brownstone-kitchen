// Cookieless visit counting for Brownstone Kitchen. Sends the route name, where the visitor came from (the other
// site's host name and any utm_ tags) and a rough screen size to bk_track(). No cookie, no localStorage, no id:
// the only thing kept in the browser is the campaign tags of this visit (sessionStorage 'bk.utm', gone when the tab
// closes), so a sign-up or order made later in the same visit can be credited to the link that brought it. The database turns IP + browser into a hash with a salt that is deleted
// each day, and keeps only the hash. Off in preview mode, for staff, and when the browser sends Do Not Track or
// Global Privacy Control (the database also checks the GPC header).
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

let sentEntry = false
const routes = new Set(['week', 'bag', 'account', 'join', 'archive', 'story'])

function device(): 'mobile' | 'tablet' | 'desktop' {
  const w = Math.min(screen.width, innerWidth || screen.width)
  return w < 700 ? 'mobile' : w < 1100 ? 'tablet' : 'desktop'
}

function source(): { ref: string | null; utm: Record<string, string> } {
  const q = new URLSearchParams(location.search)
  const utm: Record<string, string> = {}
  for (const k of ['source', 'medium', 'campaign', 'content']) { const v = q.get('utm_' + k); if (v) utm[k] = v.slice(0, 80).toLowerCase() }
  try { if (utm.source) sessionStorage.setItem('bk.utm', JSON.stringify(utm)) } catch { /* storage off */ }
  let ref: string | null = null
  try { const h = new URL(document.referrer).hostname; if (h && h !== location.hostname) ref = h } catch { /* no referrer */ }
  return { ref, utm }
}

/** The campaign tags of this visit, for bk_attr on sign-up and bk_attribute_order after an order. */
export function visitTags(): Record<string, string> {
  try { return JSON.parse(sessionStorage.getItem('bk.utm') ?? '{}') } catch { return {} }
}

/** route: the hash without '#', e.g. 'week' or 'order-BK-2612-0001' (sent as 'order', never the code). */
export function track(route: string, opts: { kind?: 'pageview' | 'bag_add' | 'sold_out_tap'; staff?: boolean } = {}) {
  if (!url || !key || opts.staff) return
  if ((navigator as any).globalPrivacyControl === true || navigator.doNotTrack === '1') return
  const r = route.startsWith('order-') ? 'order' : routes.has(route || 'week') ? (route || 'week') : route === 'kitchen' ? '' : 'other'
  if (!r) return
  const first = !sentEntry && (opts.kind ?? 'pageview') === 'pageview'
  const s = first ? source() : { ref: null, utm: {} }
  if (first) sentEntry = true
  fetch(`${url}/rest/v1/rpc/bk_track`, {
    method: 'POST', keepalive: true,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_route: r, p_kind: opts.kind ?? 'pageview', p_ref: s.ref, p_utm: s.utm, p_device: device() }),
  }).catch(() => { /* counting must never break the page */ })
}
