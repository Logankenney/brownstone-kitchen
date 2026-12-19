// The link in a confirmation email comes back to the site with the sign-in details after a '#'. The site's own pages
// also live after the '#', so an address like "#account#access_token=..." matched no page and showed an empty one, and
// the sign-in was never picked up (Logan 2026-12-19, from his own confirmation link). This reads those details once,
// before the app looks at the address, takes them out of the address bar and history straight away, and sends the
// visitor to the "Verification complete" page (#verified, views/Account.tsx). Works for links already sent.

export type AuthLink = {
  /** ok: the email is confirmed; error: the link was used already, expired, or was cut short */
  state: 'ok' | 'error'
  /** where the app should open: the confirmation page, or the account page for a sign-in or password link */
  page: 'verified' | 'account'
  /** handed to the store once, then dropped (lib/supa.ts) */
  tokens?: { access_token: string; refresh_token: string }
}

/** Pure: what an address's '#...' part says, or null when it is an ordinary page address. */
export function parseAuthHash(hash: string): AuthLink | null {
  const q = hash.slice(hash.lastIndexOf('#') + 1)
  if (!/(^|&)(access_token|error|error_code)=/.test(q)) return null
  const p = new URLSearchParams(q)
  const page = p.get('type') === 'recovery' || p.get('type') === 'magiclink' ? 'account' : 'verified'
  const access_token = p.get('access_token'), refresh_token = p.get('refresh_token')
  if (access_token && refresh_token) return { state: 'ok', page, tokens: { access_token, refresh_token } }
  return { state: 'error', page: 'verified' }
}

let link: AuthLink | null = null
if (typeof window !== 'undefined') {
  link = parseAuthHash(window.location.hash)
  if (link) window.history.replaceState(null, '', window.location.pathname + window.location.search + '#' + link.page)
}

/** What the link that opened this visit said, if it was a confirmation link. */
export const authLink = () => link
/** The store calls this when the sign-in details were refused (an old link): the page then says so. */
export const authLinkFailed = () => { if (link) link = { state: 'error', page: 'verified' } }
/** The sign-in details, once; they are not kept after this. */
export function takeAuthTokens() { const t = link?.tokens; if (link) delete link.tokens; return t }
