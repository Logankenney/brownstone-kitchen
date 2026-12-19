// Page titles and descriptions for each page of the site (Logan 2026-12-18: "build out the meta and seo for brownstone kitchen").
// The site is one page with # routes, so the tab title, the description and the social card tags are set here as the
// route changes. index.html holds the home page's copies for crawlers and link previews that don't run scripts, the
// share picture (public/share.jpg, scripts/share-image.py) and the structured data. Keep the copy in step with the site:
// Harlem, a weekly release, pickup Friday to Monday, and never a street address.
import { allLessons, courses } from '../content/starter'

export const SITE = 'Brownstone Kitchen'
export const HOME_DESC = 'Small-batch sourdough, artisan bread and crackers from a Harlem kitchen in New York. A limited bake each week, reserved online and picked up Friday through Monday.'

interface Meta { title: string; description: string; noindex?: boolean }

const pages: Record<string, Meta> = {
  week: { title: `${SITE} | Small-batch sourdough in Harlem, NYC`, description: HOME_DESC },
  story: { title: `Our kitchen | ${SITE}`, description: 'The story of Brownstone Kitchen: simple bread from the best ingredients, baked in small batches in a Harlem kitchen, and the hands that make it.' },
  starter: { title: `Baker’s Education: free sourdough starter courses | ${SITE}`, description: 'Free, short courses from our kitchen: raise a sourdough starter, wake our dried ancient starter, keep a starter happy for years, and store bread well.' },
  archive: { title: `Past bakes | ${SITE}`, description: 'A record of every Brownstone Kitchen bake: what came out of the oven, how much found a home, and what went into it.' },
  allergies: { title: `Allergies and ingredients | ${SITE}`, description: 'The allergens in every Brownstone Kitchen product, and how our small kitchen handles them.' },
  privacy: { title: `Privacy | ${SITE}`, description: 'What Brownstone Kitchen keeps about you, why, and how to have your account deleted.' },
  terms: { title: `Terms | ${SITE}`, description: 'The terms for reserving and picking up a Brownstone Kitchen order.' },
  waitinglist: { title: `Waiting list | ${SITE}`, description: HOME_DESC, noindex: true },
  join: { title: `Join the list | ${SITE}`, description: 'Make an account to hear when each weekly bake opens and to reserve a pickup.' },
  account: { title: `Your account | ${SITE}`, description: HOME_DESC, noindex: true },
  bag: { title: `Your bag | ${SITE}`, description: HOME_DESC, noindex: true },
  order: { title: `Your order | ${SITE}`, description: HOME_DESC, noindex: true },
  unsubscribe: { title: `Email settings | ${SITE}`, description: HOME_DESC, noindex: true },
  kitchen: { title: `Kitchen | ${SITE}`, description: HOME_DESC, noindex: true },
  verified: { title: `Verification complete | ${SITE}`, description: HOME_DESC, noindex: true },
}

/** Title and description for a route; `hash` is location.hash without the '#'. */
export function metaFor(route: string, hash: string): Meta {
  if (route === 'starter') {
    const id = hash.slice(8)
    const course = courses.find(c => c.id === id), lesson = allLessons.find(l => l.id === id)
    if (lesson) return { title: `${lesson.title} | Baker’s Education | ${SITE}`, description: lesson.short }
    if (course) return { title: `${course.title} | Baker’s Education | ${SITE}`, description: course.short }
  }
  return pages[route] ?? pages.week
}

const tag = (attr: 'name' | 'property', key: string) => {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)
  if (!el) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el) }
  return el
}

/** Writes the tab title, description, social card text and robots line for the page being shown. */
export function applyMeta(m: Meta) {
  document.title = m.title
  tag('name', 'description').content = m.description
  tag('property', 'og:title').content = m.title
  tag('property', 'og:description').content = m.description
  tag('name', 'twitter:title').content = m.title
  tag('name', 'twitter:description').content = m.description
  tag('name', 'robots').content = m.noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large'
}
