# Deployment

Nothing is live. Each step below waits on Logan's yes, because each one creates an account resource, can cost money,
or puts something in front of customers.

## 1. The store (Supabase)
1. Create a Supabase project for Brownstone Kitchen. The free tier covers launch volumes (a few hundred orders a week);
   a paid tier is only needed for daily backups and to stop an idle free project from pausing.
2. Apply `supabase/migrations/20261215110000_brownstone_core.sql` (Supabase CLI `supabase db push`, or the SQL editor).
3. Sign up once on the site (or in Supabase Auth) with the owner's email, then in the SQL editor:
   `update public.bk_profiles set role = 'owner' where email = '<owner email>';`
   From then on staff roles are set in the Windows app under Customers.
4. Copy the project URL and its anon (public) key into the Windows app under Sync, and sign in with the owner account.

## 2. The website
Hosting choice comes with the site's pull request. It needs only the store's URL and anon key.
No paid preorders before the New York home processor registration is approved (business plan, legal limits).

## 3. The Windows app
Download the `brownstone-kitchen-windows` artifact from a passing `checks` run, or build it on the laptop with
`packaging\build-windows.ps1`. It installs nothing system-wide; its data lives in `%LOCALAPPDATA%\BrownstoneKitchen`.

## 4. Jarvis
Merge the Jarvis pull request that adds the Brownstone Kitchen project, then restart Jarvis (Jarvis Start). The CRM
project `brownstone-kitchen` appears from the Document Control project folder, and the app's Jarvis sync begins.

## Turning on the shared kitchen
When the 20-C license issues, switch Sync > Which kitchen to the shared licensed kitchen. Pasta and pickles then become
orderable. Do not switch before: the home registration ends that day and the products may not be advertised before it.
