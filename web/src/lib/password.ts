// New-password checks for sign-up, run in the browser before the password leaves it.
// Supabase's own leaked-password check is a Pro plan feature, so the site does the same check itself with the
// Have I Been Pwned range API: only the first 5 characters of the password's SHA-1 hash are sent (k-anonymity);
// the password and its full hash never leave the browser. Supabase Auth still enforces its own minimum on the server.
export const MIN_PASSWORD = 12

const sha1Hex = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase()

/** How many times this password appears in known breaches, or null when the check could not run. */
export async function breachCount(password: string, fetcher: typeof fetch = fetch): Promise<number | null> {
  try {
    const h = await sha1Hex(password), head = h.slice(0, 5), tail = h.slice(5)
    const r = await fetcher(`https://api.pwnedpasswords.com/range/${head}`, { headers: { 'Add-Padding': 'true' }, referrerPolicy: 'no-referrer', credentials: 'omit' })
    if (!r.ok) return null
    for (const line of (await r.text()).split('\n')) {
      const [suffix, count] = line.trim().split(':')
      if (suffix === tail) return parseInt(count, 10) || 0
    }
    return 0
  } catch { return null }
}

/** Throws a sentence a customer can act on when the password is too weak; resolves when it is fine. */
export async function checkNewPassword(password: string, email: string, fetcher: typeof fetch = fetch): Promise<void> {
  if (password.length < MIN_PASSWORD) throw new Error(`Use at least ${MIN_PASSWORD} characters. A few unrelated words make a strong, memorable password.`)
  const local = email.split('@')[0]?.toLowerCase() ?? ''
  if (local.length >= 4 && password.toLowerCase().includes(local)) throw new Error('Choose a password that does not contain your email address.')
  if (new Set(password).size < 5) throw new Error('That password repeats too few characters. Try a few unrelated words.')
  const n = await breachCount(password, fetcher)
  if (n && n > 0) throw new Error('That password has turned up in a data breach elsewhere, so it is not safe to use. Choose another.')
}
