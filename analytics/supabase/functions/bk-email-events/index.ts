// Resend webhook endpoint: counts sends, deliveries, opens, clicks, bounces, complaints and unsubscribes.
// Deploy with --no-verify-jwt (Resend can't send a Supabase token); the Svix signature is checked instead.
// Secrets: RESEND_WEBHOOK_SECRET (the endpoint's signing secret). SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set by Supabase.
import { mapResendEvent, verifySvix } from '../_shared/resend.ts'

Deno.serve(async req => {
  if (req.method !== 'POST') return new Response('POST only', { status: 405 })
  const body = await req.text()
  const h = { id: req.headers.get('svix-id'), timestamp: req.headers.get('svix-timestamp'), signature: req.headers.get('svix-signature') }
  if (!(await verifySvix(Deno.env.get('RESEND_WEBHOOK_SECRET') ?? '', h, body))) return new Response('bad signature', { status: 401 })
  let payload: unknown
  try { payload = JSON.parse(body) } catch { return new Response('bad json', { status: 400 }) }
  const row = mapResendEvent(payload, h.id!)
  if (!row) return new Response('ignored', { status: 200 })
  const url = Deno.env.get('SUPABASE_URL')!, key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const r = await fetch(`${url}/rest/v1/bk_email_events?on_conflict=svix_id`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify(row),
  })
  // a failure makes Resend retry later, which is what we want
  return new Response(r.ok ? 'ok' : 'store failed', { status: r.ok ? 200 : 500 })
})
