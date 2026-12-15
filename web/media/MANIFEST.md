# Brownstone Kitchen media (website thread)

Every image and video generated for the website, Dec 15, 2026. All made with the Artlist / Nano Banana tools in the
"Brownstone Kitchen" folder of the connected Artlist account. Nothing here is taken from another site, and no source
addresses of reference images are kept. Spend: $0 (all free generations).

| File | What it shows | Made with | Size | In this folder? |
|---|---|---|---|---|
| brownstone-flatlay-video-frame-1280x542.jpg | Country boule, seeded batard and seeded crackers on grey limestone (first frame of the table video) | Kling 2.5 Turbo Pro frame | 1280 × 542 | Yes |
| brownstone-flatlay-21x9-2k.png | Full overhead flat lay: boule, batard, crackers, plus fresh tagliatelle and a jar of half-sour pickles | Nano Banana 2, 2K, 21:9 | 2K | Run the download script |
| brownstone-crumb-hands-4x5-2k.png | Floured hands tearing open a sourdough loaf by a window | Nano Banana 2, 2K, 4:5 | 2K | Run the download script |
| brownstone-table-video-5s-1080p.mp4 | Slow camera move over the flat lay, 5 seconds | Kling 2.5 Turbo Pro, image to video | 1080p | Run the download script |

Why three files aren't saved here yet: this session's network can't reach the Artlist file host, and Artlist's own download
tool requires a plan with AI credits. On any normal computer, from the `web` folder:

```bash
node media/download-originals.mjs
```

That saves the three originals into this folder under the names above. `npm run media:fetch` puts copies in `src/assets/`
so the deployed site serves them itself instead of from the Artlist CDN.

The pasta and pickles in the full flat lay stay off the public site until the shared commercial kitchen is licensed; the site
crops the photo so only bread and crackers show.
