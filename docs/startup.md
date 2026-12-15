# Startup and records

Started Dec 15, 2026 from Logan's request in Claude Duet (new-business channel).

## Jarvis startup protocol
Jarvis has no single "startup protocol" step list; the closest are P7 (Jarvis Start makes each project's folders) and
P130 (the standard product protocol). Brownstone Kitchen is a business, not an AI product, so it follows the parts of
P130 that fit and skips the product register:

| P130 step | Brownstone Kitchen |
|---|---|
| Name it | Brownstone Kitchen |
| Project in Jarvis | Document Control project folder `Brownstone Kitchen` with Plans, Releases, Records, Media, Mee Agent (Jarvis pull request) |
| Inside Jarvis Main | CRM project `brownstone-kitchen` (contacts, products, won deals) from the project folder |
| Standalone app | `apps/desktop` (Windows), syncs back to Jarvis |
| Product sheet | `README.md` here |
| Tests | `apps/desktop/tests`, `supabase/tests`, GitHub checks |
| Card | Not added to the Mentis Veritas products card (not a product) |

## Document Control and ML
- Every closed week files a Pending record (the week report in Markdown and its ML rows in JSONL) to
  Projects > Brownstone Kitchen > Releases through Jarvis's file-document route.
- The app keeps a hash-chained activity log of every change; Sync shows whether the chain checks out end to end.
- Jarvis ML: each week gives `brownstone_week`, `brownstone_item_week` and `brownstone_slot_week` rows (sell-through,
  revenue, materials, no-shows, slot load). No customer details.
- Work done by Claude on this project is logged to Jarvis's Duet log (P78) with each pull request.

## Mee agent
"Build it a mee" is a Jarvis Mee agent. A draft, Levain, is in the Jarvis pull request; its colour lane is Logan's call.
