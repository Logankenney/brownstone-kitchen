# Prompt for Claude Code (run on Logan's computer, in the Brownstone Kitchen repo or this project folder)

> Set up Brownstone Kitchen analytics with me. Read analytics/README.md, analytics/scripts/analytics-go-live.sh and
> analytics/web-patch/README.md first.
> 1. Run `bash analytics/supabase/tests/run_local.sh shared/supabase` and `node --test analytics/tests/functions.test.ts`;
>    stop if anything fails.
> 2. Apply `analytics/web-patch/site.patch` to the website on a new branch, run `npm run build`, and open a draft pull
>    request. Don't merge it; I approve merges.
> 3. Run `analytics-go-live.sh check`, then `database`, `functions`, `schedule`, `email`, and `verify`, one at a time.
>    Let me type every secret into the hidden prompts myself; never print, log or save a key. Ask before each step.
> 4. Ask me which social networks to connect, and run `social <network>` only for those.
> 5. Give me the feed address that `verify` prints, so Claude can set up the daily report.
> Don't create accounts, buy anything, accept terms, change a live setting I haven't approved, or post anything.
