# Security

Logan 2026-12-16: "extremely strong security", "beyond outlandish security protocols". This page says what protects the
site, the store and the kitchen app, and lists the switches only Logan can flip. Nothing here is live until he deploys.

## What the code enforces

| Layer | Protection | Where |
|---|---|---|
| Kitchen powers | The database treats an account as staff only when its session was verified with an authenticator app code (JWT `aal = aal2`). A stolen kitchen password reads and changes nothing. | `supabase/migrations/20261216120000_brownstone_security.sql` (`bk_is_staff`, `bk_mfa_ok`) |
| Kitchen pages | The site asks for the code before the Kitchen loads; the first visit sets up the authenticator with a QR code. | `web/src/views/StaffGate.tsx` |
| Kitchen app | Sign-in takes email, password and the 6-digit code. Only the verified session is saved on the computer. | `apps/desktop/brownstone/sync.py` |
| Roles | Only the owner (with the code) gives or removes staff. Nobody changes their own role. The owner role is set only in SQL. Staff cannot edit the owner's profile. Every role change is written to `bk_security_log` (owner-only, insert-only). | security migration |
| Order emails | A customer cannot change the email on their profile; a confirmed change of sign-in email is copied in by a trigger. Order emails (with the pickup address) cannot be pointed at someone else. | security migration |
| Orders | No per-person or items-per-order limit (removed 2026-12-18); a free item stays one per order; at most 20 lines an order; at most 5 orders per account in 10 minutes. | security migration |
| Least privilege | Every table has row level security. API roles cannot TRUNCATE; signed-out visitors have no grant on profiles, orders, money, events, lots or the log. The emergency switch table is invisible to the API. | security migration |
| Product media | 50 MB a file; JPEG, PNG, WebP, AVIF, MP4 and WebM only (no SVG or HTML in the public bucket). | security migration |
| Visit counting | `bk_track` is open to anyone, so a site-wide cap (1,500 a minute) stops a flood from filling the database. | `analytics/supabase/migrations/20261216120500_bk_analytics_hardening.sql` |
| Passwords | New passwords need 12+ characters, must not contain the email name, and are checked against known breaches (Have I Been Pwned range API: only 5 characters of the SHA-1 hash leave the browser). Supabase's own breach check is a paid-plan feature. | `web/src/lib/password.ts` |
| Browser | Strict Content Security Policy (scripts, styles and fonts from the site only; Trusted Types on; no framing), HSTS, nosniff, COOP/CORP, a Permissions-Policy that turns off camera, microphone, location and payment APIs. Archivo is now served from the site, so no page view reaches Google. | `web/render.yaml`, `web/src/fonts.css` |
| Edge functions | Order email: shared secret compared in constant time, server-to-server only. Newsletter (PR 7): signed unsubscribe links. | `web/supabase/functions/` |
| Repository | Secret scan of the whole history (gitleaks), CodeQL (TypeScript, Python, workflows), `npm audit` at moderate and above, npm signature check, weekly re-scan, Dependabot updates. Actions are pinned to commits. | `.github/workflows/security.yml`, `.github/dependabot.yml` |
| Kitchen app server | Listens on 127.0.0.1 only, checks the Host header, needs a key made at each start. | `apps/desktop/brownstone/server.py` (unchanged) |

Emergency: if the authenticator is lost, the database owner runs this in the Supabase SQL editor, signs in, sets up a
new authenticator on the Kitchen page, then turns it back on. Both changes are logged.

```sql
update public.bk_security_settings set enabled = false where key = 'staff_mfa';   -- off
update public.bk_security_settings set enabled = true  where key = 'staff_mfa';   -- back on
```

## Logan's switches (not done; each needs his yes)

Supabase project `brownstone-kitchen` (Authentication settings):

1. Multi-factor: TOTP on (enroll and verify). It is on by default on new projects; check it.
2. Passwords: minimum length 12, require lower, upper, digits and symbols. Leaked password protection needs the Pro plan; the site does the same check itself.
3. Email: confirm email on; secure email change (confirm on both addresses) on; secure password change on.
4. URL configuration: Site URL = the real domain; redirect URLs = that domain only (no wildcards).
5. Attack protection: CAPTCHA (Cloudflare Turnstile is free) for sign-up, sign-in and password reset; the site needs a small change to pass the token. Rate limits: sign-ups and sign-ins per hour per IP as low as the shop can live with.
6. Sessions: JWT expiry 15 minutes (default 60); refresh token reuse detection on. Time-boxed sessions and single-session-per-user need the Pro plan.
7. Custom SMTP sender before real customers (Resend), with SPF, DKIM and DMARC (`p=quarantine`, then `p=reject`) on the domain.
8. Database: SSL enforcement on; network restrictions if the plan allows; Point in time recovery needs the Pro plan (daily backups only on Free).
9. Owner account: `update public.bk_profiles set role = 'owner' where email = '...'` in the SQL editor, then set up the authenticator on the Kitchen page.

The live project (`fysavapsfjdjudkbrtlb`) was paused on 2026-12-16 and still holds the earlier `members` and `admins`
tables rather than this repository's schema; these migrations have not been run there.

GitHub repository `Logankenney/brownstone-kitchen` (public):

1. Settings > Code security: secret scanning and push protection on; Dependabot alerts and security updates on; private vulnerability reporting on.
2. Branch protection (ruleset) on `main`: pull request required, the `checks` and `security` workflows must pass, no force pushes, no deletions.
3. Two-factor authentication on the GitHub account (a passkey or security key is strongest).

Other accounts: Supabase, Render, Resend, the domain registrar and the email inbox that resets them all should have
two-factor sign-in, ideally a passkey or hardware key, with recovery codes kept offline.

Domain (once chosen): DNSSEC on, registrar lock on, CAA record allowing only the certificate issuer Render uses; after a
few weeks of HTTPS with no problems, consider HSTS preload (hard to undo).
