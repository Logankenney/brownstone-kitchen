# Brownstone Kitchen

Small-batch sourdough, artisan bread, crackers, fresh pasta and pickles, from a New York apartment kitchen to a shared
commercial kitchen. Limited weekly releases, pickup orders.

| Part | Where | State |
|---|---|---|
| Store (accounts, products, weekly releases, stock, pickup orders, payments record) | `supabase/` | Schema, lot tracing and 9 checks pass on local Postgres. Not applied to any hosted project yet. |
| Windows app for the kitchen (this week's release, stock, pickup sheet, orders, customers, money, site text) | `apps/desktop/` | Runs; 15 tests and a self-test pass. Syncs with the store and with Jarvis. |
| Website and store front | `web/` | Arrives from the website work by pull request. |
| Business plan | `docs/plans/` | Copy of the plan; the plan's own folder is the source. |

## How the pieces talk

```
 customers ── website ──┐                      ┌── Jarvis CRM: contacts, products, sales (won deals)
                        ├── store (Supabase) ──┤
 kitchen ── Windows app ┘   one schema,        └── Jarvis Document Control: each closed week's report + ML rows
            (works offline,  row-level security       (Projects > Brownstone Kitchen > Releases, Pending)
             syncs every 3 min)
```

- The store is the master copy. The app keeps a local copy, so the pickup sheet works with no internet; changes queue
  and go up on the next sync. When the same record changed in both places, the store's version wins and the app shows
  the other one under Sync so nothing is lost.
- The app signs in to the store as a staff account. No service key lives on the laptop.
- Customer names, emails and phone numbers never go into ML rows or week reports.
- Pasta and pickles stay off releases and off the site until the kitchen is switched to the shared licensed kitchen
  (the plan's New York home processor limit). The store enforces it, not only the app.

## Run it

```
cd apps/desktop
python -m brownstone demo        # sample data, nothing syncs
python -m brownstone             # the real thing (set the store address and sign in under Sync)
python -m brownstone selftest
python -m unittest discover -s tests
```

Windows build: `powershell -ExecutionPolicy Bypass -File apps\desktop\packaging\build-windows.ps1`
gives `dist\Brownstone Kitchen\Brownstone Kitchen.exe`.

See [docs/deployment.md](docs/deployment.md) for putting the store live, and [docs/startup.md](docs/startup.md) for how
this project was started under the Jarvis protocols and how its records are kept.
