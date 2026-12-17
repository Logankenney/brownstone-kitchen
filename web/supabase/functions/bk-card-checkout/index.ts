// Supabase Edge Function: starts a card payment for one order through Stripe Checkout and returns the page to send the
// customer to. POST {order_id} from the order page, with the customer's own sign-in (Authorization: Bearer <access token>).
// The order is read with that same sign-in, so the database's own rules decide whose order it is (a customer sees only
// their own; staff see all). Nothing about the customer goes to Stripe: Stripe's page asks for the card and an email.
// The payment is recorded by bk-stripe-webhook when Stripe says it went through, never here.
// Deploy with --no-verify-jwt (the function checks the sign-in itself). Secrets: STRIPE_SECRET_KEY (a restricted key with
// Checkout Sessions write is enough), BK_SITE_URL. SUPABASE_URL and SUPABASE_ANON_KEY are provided by Supabase.
// Off until Logan sets it up (web/docs/STRIPE.md); without STRIPE_SECRET_KEY it answers 503.
import { cannotPay, checkoutForm, type CardOrder } from '../_shared/stripe.ts'

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Promise<Response>): unknown }
const env = (k: string) => Deno.env.get(k) ?? ''
const CORS = { 'Access-Control-Allow-Origin': (() => { try { return new URL(env('BK_SITE_URL')).origin } catch { return 'null' } })(), Vary: 'Origin', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (req.method !== 'POST') return json(405, { error: 'POST only' })
  if (!env('STRIPE_SECRET_KEY') || !env('BK_SITE_URL')) return json(503, { error: 'Card payments are not switched on yet. Use Zelle or Cash App for now.' })
  const auth = req.headers.get('authorization') ?? ''
  if (!auth.startsWith('Bearer ')) return json(401, { error: 'Sign in to pay for your order.' })
  let body: { order_id?: string }
  try { body = await req.json() } catch { return json(400, { error: 'bad json' }) }
  if (!body.order_id || !UUID.test(body.order_id)) return json(400, { error: 'order_id required' })

  const asCaller = (path: string) => fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, { headers: { apikey: env('SUPABASE_ANON_KEY'), Authorization: auth } })
  const r = await asCaller(`bk_orders?id=eq.${body.order_id}&select=id,code,status,total_cents,payment_status,bk_transactions(kind,amount_cents)`)
  if (r.status === 401) return json(401, { error: 'Sign in again to pay for your order.' })
  if (!r.ok) return json(502, { error: `database ${r.status}` })
  const row = (await r.json())[0]
  if (!row) return json(404, { error: 'We could not find that order on this account.' })
  const paid = (row.bk_transactions ?? []).reduce((s: number, t: any) => s + (t.kind === 'payment' ? t.amount_cents : t.kind === 'refund' ? -Math.abs(t.amount_cents) : 0), 0)
  const order: CardOrder = { id: row.id, code: row.code, totalCents: row.total_cents, paidCents: paid, status: row.status, paymentStatus: row.payment_status }
  const why = cannotPay(order); if (why) return json(409, { error: why })

  const s = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('STRIPE_SECRET_KEY')}`, 'Content-Type': 'application/x-www-form-urlencoded',
      // the same order and amount within a day gets the same session back, so a double tap never makes two
      'Idempotency-Key': `bk-checkout-${order.id}-${order.totalCents - order.paidCents}` },
    body: checkoutForm(order, env('BK_SITE_URL')).toString(),
  })
  const out = await s.json().catch(() => ({}))
  if (!s.ok || typeof out.url !== 'string') return json(502, { error: 'The card page could not be opened. Try again in a minute, or use Zelle or Cash App.', detail: out?.error?.message ?? null })
  return json(200, { url: out.url })
}

if (typeof Deno !== 'undefined' && typeof Deno.serve === 'function') Deno.serve(handle)
