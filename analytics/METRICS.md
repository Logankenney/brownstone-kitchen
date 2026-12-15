# Brownstone Kitchen analytics: what is counted, where it comes from, and what it means

Every number is a total. The feed, the dashboard, the daily report and anything filed to Jarvis carry no names,
email addresses, phone numbers, street addresses, ZIP codes or order codes (Jarvis P143 §4 and §6).
Days are New York calendar days. Money is cents in the feed and dollars on screen.

## Sources
| Source | How it gets in | Table |
|---|---|---|
| Site visits | the site calls `bk_track` (no cookie; daily-salted hash of IP + browser, salt deleted after its day) | bk_page_views |
| List joins and leaves | trigger on `bk_profiles.email_opt_in` | bk_list_changes |
| Sign-up neighborhood and source | trigger reads `bk_attr` {zip, utm} from the sign-up metadata; keeps segment + tags only | bk_attribution (kind signup) |
| Order source | site calls `bk_attribute_order` right after `bk_place_order` | bk_attribution (kind order) |
| Orders, units, money, pickups | the store's own tables (bk_orders, bk_order_items, bk_transactions, bk_release_stock) | read in place |
| Email results | Resend webhooks to `bk-email-events` (Svix-signed); keeps message id + campaign tag, never the address | bk_email_events |
| Social numbers | `bk-social-pull` daily (Instagram, Facebook, TikTok, X), or typed in with `bk_social_record` | bk_social_daily |
| Ad spend | typed in by staff (Kitchen page or Windows app) | bk_marketing_spend |
| Unit costs | `bk_products.cost_cents` (already in the store) | read in place |

## Phases (what the report can say)
| Phase | Feed exists? | Report covers |
|---|---|---|
| Before go-live | no (address answers 400/404) | one line: analytics not live yet |
| Waitlist (site.mode = waitlist) | yes | visitors, sources, sign-ups by neighborhood and source, list size, email, social, plan KPIs 1 to 8 |
| Store (site.mode = store) | yes | all of the above plus orders, money, sell-through, sell-out time, AOV, conversion, repeat, no-shows, contribution (KPIs 9 to 17) |

## Measures in the feed (`schema: bk-analytics-feed/1`)
- `yesterday`, `today_so_far`, `last_7`, `prev_7`, `last_28`, `kpis.week_to_date`: visitors (unique per day, summed),
  untracked_views (GPC/DNT visitors, counted without an id), pageviews, join_page_visitors, bag_adds, list_joins,
  list_leaves, accounts_new, orders, orders_site, cancellations, units, booked_cents (reserved value, not cancelled),
  collected_cents (payments minus refunds recorded that day), no_shows, email {sent, delivered, opened, clicked,
  bounced, complained, unsubscribed} as unique messages.
- `list`: size (customers opted in), sms_size, net_7.
- `series`: 28 days of visitors, list_joins, orders, booked_cents.
- `sources_7` (utm_source, else referring site, else direct), `pages_7`, `devices_7`, `campaigns_28`.
- `social`: latest row per network (followers, reach, views, interactions, posts, saves, shares, followers_7d_ago).
- `releases`: last 8 non-draft releases with units total/reserved/collected, orders, no-shows, booked/collected, sold_out_at, items.
- `customers`: ordering_28, returning_28, ever, two_plus_releases.
- `kpis` (marketing/plan/kpis.md, numbers below are that file's):
  - KPI 1 to 3 `signups`: yesterday, week_to_date, total, by_segment_7/all (uws, ues, wh, harlem, other_ny,
    out_of_state, unknown), by_source_7/all (utm_source; `none` = no tag).
  - KPI 4 and 5 `email_28[]`: per campaign delivered, click_rate, open_rate (reported, not a target: Apple Mail
    inflates opens), unsub_rate, complaint_rate.
  - KPI 6 followers: `social`. KPI 7 `social_visits` (entries tagged utm_medium=social). KPI 8 `social_engagement_7`
    (saves + shares / reach; Instagram through the API, others if typed in).
  - KPI 9 to 16 `releases[]`: sell_through, hours_to_sell_out, orders, aov_cents, first_time_buyers, list_at_open,
    waitlist_conversion, buyers, repeat_rate (bought in 2 of the last 4 releases), no_show_rate, unit_cost_cents,
    spend_cents (spend dated in the release week), contribution_cents (booked minus unit costs minus spend;
    null until every product sold has a cost), sold_out_taps (taps on "Gone this week").
  - KPI 17 and 19 `month_to_date`: spend_by_channel, first_time_buyers_by_source, cac_cents.
  - C5 `compliance`: out_of_state_signups_7, out_of_state_orders_28. Non-zero raises the `out_of_state` flag.
- `flags[]`: level (info, warn, good), code, text. Codes: no_traffic_yet, tracking_quiet (no visit in 48 h),
  bounces (over 2% with 20+ delivered), complaints, out_of_state, sold_out.

Not in the feed, and why: KPI 18 (6-month LTV) needs 6 months of buyers; it can be added from bk_daily_metrics
then. KPI 20 (partner pickup share) waits until partner pickup sites exist in bk_pickup_slots. Compliance C1 to C4
and C6 are content checks, owned by the content and plan threads, not counts.

## Tagging rules (the plan's UTM convention, so the numbers line up)
- Links: query before the hash, because the site routes on the hash:
  `https://<domain>/?utm_source=instagram&utm_medium=social&utm_campaign=post-20270111&utm_content=uws#week`
- utm_source: instagram, facebook, tiktok, x, oven (What's in the oven?), justproofed (Just Proofed), flyer, cafe,
  market, press, referral. utm_medium: social, email, print, partner, event.
- utm_content `wh` on a 10025 sign-up counts it as West Harlem (10025 otherwise counts as Upper West Side).
- Resend: tag every send `campaign` = `oven-YYYY-MM` (monthly newsletter), `justproofed-YYYY-wNN` (weekly specials),
  `order-reserved` and so on for order emails. Untagged sends show as `untagged`.
- Spend: one row per purchase in bk_marketing_spend with channel spelled as the utm_source it buys.
