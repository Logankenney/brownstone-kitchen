# Search and share cards

Logan 2026-12-18: "lets also build out the meta and seo for brownstone kitchen".

## What the site does by itself

- `web/index.html`: the home page's title, description, canonical address (https://brownstonekitchen.com/), robots line,
  the share card (Open Graph and X/Twitter tags) and the structured data (schema.org `Bakery` + `WebSite` in JSON-LD:
  name, address as New York, NY only, area served Harlem, logo, picture). A `<noscript>` line gives crawlers that don't
  run scripts a sentence about the bakery.
- `web/src/lib/seo.ts`: each # page gets its own tab title, description and share text (every Baker's Education course
  and lesson too). Account, bag, order, email settings and Kitchen pages say `noindex`.
- `web/public/share.jpg`: the 1200 x 630 picture shown when a link is shared, made by `web/scripts/share-image.py` from
  the street render. Re-run it when the street picture changes.
- `web/public/robots.txt` and `web/public/sitemap.xml`: the home page and the 20 recipe-card PDFs. The # pages share one
  address, so search engines index the home page; add new real files (not # routes) to the sitemap by hand.
- `web/public/site.webmanifest`: description, language and start address.

## Rules

- Never put the pickup street address, a phone number or a personal email in any of these.
- Keep the copy in step with the site: Harlem, a weekly bake, pickup Friday to Monday, paid ahead.
- When the Instagram handle is picked, add it as `"sameAs": ["https://www.instagram.com/<handle>/"]` on the `Bakery`.

## Logan's steps (accounts, not code)

1. Google Search Console: add the domain property brownstonekitchen.com (a TXT record at Spaceship), then submit
   https://brownstonekitchen.com/sitemap.xml.
2. Bing Webmaster Tools: import from Search Console.
3. Google Business Profile: a service-area business (Harlem, no address shown) is the biggest local-search step for
   "sourdough Harlem" and "bakery near me".
4. Check a share card at https://www.opengraph.xyz/ or by pasting the link into iMessage after the merge.
