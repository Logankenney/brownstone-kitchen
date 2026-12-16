# The newsletter

Logan 2026-12-16: "build out newsletter hand off to claude duet". He chose a handoff brief: the newsletter is built into
the site, and a Claude Duet thread can pick up the weekly writing later from the brief below. Nothing is scheduled.

## How it works
- **Who gets it:** members with the Newsletter switch on (`bk_profiles.email_opt_in`; the same switch the sign-up box and
  the Join page set). They turn it off on their profile or with the stop link at the foot of every issue
  (`#unsubscribe-<token>` on the site, plus the one-click `List-Unsubscribe` header mail apps show).
- **Issues:** `bk_newsletters` (migration `supabase/migrations/20261216110000_brownstone_newsletter.sql`). Drafts are staff
  only. Only the send function marks an issue sent; after that its words never change. Members read sent issues on their
  profile under Emails and texts, "Read past newsletters".
- **Writing:** Kitchen page, Newsletter tab. "Start from <release>" fills a draft from the open release (items, prices,
  day-only pickups, windows, closing time; `web/src/lib/newsletterDraft.ts`). The right side shows the email exactly as
  members get it (one renderer, `web/supabase/functions/_shared/newsletter.ts`, used by the page and the function).
- **Letter format:** a blank line starts a paragraph, `## ` a heading, `- ` a list line, and a link on its own line a
  button. Never the pickup street address.
- **Sending:** "Send a test to me" goes only to the signed-in staff address (any kitchen account). "Send to N members" needs a
  second press and the owner account; the function asks the database with the caller's own sign-in (`bk_is_staff`,
  `bk_is_owner`), never the service key, so the security rules on sign-in (authenticator code) hold here too. The
  function claims the draft first, so a double press or a second tab can't send twice, sends through Resend's batch API
  100 at a time, and tags each email `campaign` = the issue's tag so `analytics` counts delivered, opened and clicked.
- **Campaign tags** (analytics/METRICS.md): `justproofed-YYYY-wNN` for a weekly release issue (the default when started
  from a release), `oven-YYYY-MM` for the monthly letter.
- **Cost:** Resend's free plan is 100 emails a day. A list over 100 needs Resend Pro (analytics/COSTS.md).
- The browser preview sends nothing: Send marks the issue sent and counts who would have had it.

## Turning it on (Logan's steps; nothing is deployed)
1. Run the migration on the Supabase project (after the earlier ones).
2. Set the function's secrets: `RESEND_API_KEY`, `BK_FROM` (a sender on a domain verified in Resend), `BK_SITE_URL`,
   `BK_UNSUB_SECRET` (any long random string; changing it breaks old stop links), optional `BK_REPLY_TO`.
3. Deploy: `supabase functions deploy bk-newsletter --no-verify-jwt` (stop links carry no sign-in; the function checks the
   staff sign-in itself for sending).
4. Send a test to yourself from the Kitchen page before the first real issue.

## Handoff brief for a Claude Duet thread
Paste this into a new Duet thread in the Brownstone Kitchen project when you want Claude to take over the weekly writing.

> Write this week's Brownstone Kitchen newsletter as a draft for Logan to send. Repo Logankenney/brownstone-kitchen;
> read `web/docs/NEWSLETTER.md` and `CLAUDE.md` first.
> 1. Get the open release (title, story, items with prices and pickup days, pickup windows, closing time) from the
>    Supabase project with read-only SQL, or from Logan if the store is not live yet.
> 2. Write the issue in the letter format above, in Logan's plain, warm voice: short sentences, every ingredient-led
>    claim true to the recipe, no prices or products that are not in the release, no commercial-kitchen item while
>    `kitchen.phase` is `apartment`, never the pickup street address, no discount or urgency tricks.
>    Subject under 60 characters; inbox line under 110. Campaign tag `justproofed-YYYY-wNN` for the release's week.
> 3. Show Logan the subject, inbox line and letter in the thread. Only when he says so, save it as a draft
>    (`insert into bk_newsletters (subject, preheader, body, release_id, campaign, drafted_by) values (..., 'duet')`);
>    it then shows on the Kitchen page's Newsletter tab marked "Draft from Claude Duet".
> 4. Never send it, never call the bk-newsletter function, never change anyone's newsletter switch, and never read or
>    copy member email addresses. Logan presses Send.
> 5. Log the work with Jarvis's Duet log (`tools/duet_log.py`, channel `brownstone-kitchen`, author "Duet task thread";
>    procedure P78 and P143). No customer details in the record.
> Don't set up a schedule unless Logan asks for one.
