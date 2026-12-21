import { store } from '../lib/store'
import { useLive } from './ui'

// The fine print (Logan 2026-12-18: "add an allergy page, privacy page and terms page, make them small and relatively
// hidden"). Plain short pages, reached only from one small line at the very bottom of the footer; not in the top menu.
// Starting text, not legal advice: Logan confirms the wording before the store opens to the public.

const updated = 'December 18, 2026'

function Fine({ title, children }: { title: string, children: React.ReactNode }) {
  return <div className="wrap page fine">
    <h1>{title}</h1>
    <p className="small muted">Last updated {updated}</p>
    <div className="prose">{children}</div>
    <p className="small fine-links"><a href="#allergies">Allergies</a> · <a href="#privacy">Privacy</a> · <a href="#terms">Terms</a> · <a href="#week">What we have baking</a></p>
  </div>
}

export function Allergies() {
  // what is on sale now, with the allergens recorded on each product
  const [ps] = useLive(async () => { const [p, c] = await Promise.all([store.products(), store.content()]); return p.filter(x => x.active && (!x.needsLicensedKitchen || c.phase === 'shared')) })
  const all = [...new Set((ps ?? []).flatMap(p => p.allergens.map(a => a.toLowerCase())))].sort()
  return <Fine title="Allergies">
    <p>Every item lists its full ingredients before you order. The table below shows the allergens in each item we make now.</p>
    {all.length > 0 && <p>Our kitchen is small and shared by everything we bake, so any item may hold traces of {all.join(', ')}. We clean between bakes, but we can’t promise an item is free of any allergen.</p>}
    <p>If you have a severe allergy, please don’t order from us. For anything milder, add it under Allergies in your account and we’ll see it at pickup.</p>
    {ps && ps.length > 0 && <table className="fine-table">
      <thead><tr><th scope="col">Item</th><th scope="col">Contains</th></tr></thead>
      <tbody>{ps.map(p => <tr key={p.id}><td>{p.name}</td><td>{p.allergens.length ? p.allergens.join(', ') : 'None of the major allergens'}</td></tr>)}</tbody>
    </table>}
    <p>Recipes can change from week to week. The ingredient list shown with an item when you order is the one to go by.</p>
  </Fine>
}

export function Privacy() {
  return <Fine title="Privacy">
    <h2>What we keep</h2>
    <p>When you make an account we keep your name, email, and anything you choose to add: a mobile number, a ZIP code, an allergy note. We keep your orders so you can see them and so we can bake and hand them over.</p>
    <p>Your allergy note is seen only by the kitchen at pickup. Your ZIP code helps us plan pickup near you; we only ever look at neighborhood totals.</p>
    <h2>What we measure</h2>
    <p>We count visits to this site without cookies. Your browser’s address and type are mixed with a random code that we throw away every day, so we can count a visit once a day but can’t recognize you later. If your browser sends Global Privacy Control or Do Not Track, we count the page view and nothing else. When you arrive from one of our links, we note which link, so we know what works.</p>
    <h2>Email and texts</h2>
    <p>We email you about your orders. Release emails and order-ready texts go out only if you switch them on, and you can switch them off in your account or with the link in any email. Our emails tell us whether they were delivered, opened or clicked, so we can send fewer and better ones.</p>
    <h2>Paying</h2>
    <p>If you pay by Zelle, Cash App or Venmo, you pay in your own app and we only see that the payment arrived. If you pay by card, the card is handled by our payment processor and never reaches us.</p>
    <h2>Who else sees it</h2>
    <p>We don’t sell or share your details. The services that run the site, store accounts and send email hold them for us and for nothing else.</p>
    <h2>Your choices</h2>
    <p>You can change your details in your account at any time. To have your account and its details deleted, ask us when you pick up or reply to any email from us.</p>
  </Fine>
}

export function Terms() {
  return <Fine title="Terms">
    <h2>Ordering</h2>
    <p>Each week’s bake is small and set ahead. Ordering opens and closes at the times shown with the release, and an item is gone when its rack is empty. Prices are in US dollars and are shown before you order.</p>
    <h2>Paying ahead</h2>
    <p>Every order is paid ahead. Please pay soon after you order, with your order code in the note, so we know whose bread it is. We may release an unpaid order back to the rack after ordering closes.</p>
    <h2>Pickup</h2>
    <p>Each order has one pickup window. The address comes with your confirmation. Bread is best on the day it is picked up; please collect it in your window. An order not picked up by the end of its pickup day isn’t held over, and it isn’t refunded.</p>
    <h2>Changes and refunds</h2>
    <p>Every sale is final: once an order is placed it can’t be cancelled, so please check your bag and pickup window before you order. If something is wrong with your order, tell us within a day and we’ll make it right, with a replacement or a refund. If we have to cancel a bake, you get your money back in full.</p>
    <h2>The food</h2>
    <p>Our food is made in small batches by hand, so loaves vary in shape and size. Read the ingredients and our <a href="#allergies">allergy page</a> before you order. Eat or freeze bread within a few days.</p>
    <h2>The site</h2>
    <p>Keep your sign-in to yourself. We may change these terms; the date at the top shows the latest. These terms follow New York law.</p>
  </Fine>
}
