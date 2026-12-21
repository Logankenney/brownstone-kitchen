// Screen-side types. They map one-to-one onto the shared Supabase schema
// (brownstone-kitchen/shared/supabase/migrations/20261215110000_brownstone_core.sql, tables bk_*),
// which the repo thread owns and the Jarvis Windows app also uses.
export type Category = 'sourdough' | 'artisan' | 'crackers' | 'pasta' | 'pickles' | 'pantry'
export type Unit = 'each' | 'loaf' | 'box' | 'bag' | 'jar' | 'lb' | 'half_lb'
export interface Product {
  id: string
  slug: string
  name: string
  category: Category
  description: string       // one plain sentence about it
  ingredients: string[]     // every ingredient, in order of weight, as on the label
  allergens: string[]
  unit: Unit
  priceCents: number
  imagePath: string | null  // path in storage bucket bk-media
  needsLicensedKitchen: boolean
  active: boolean
  sort: number
  pickupDays?: number[] | null   // days of the week it is made for (0 = Sunday ... 6 = Saturday, New York); none = any pickup day
}
export interface ReleaseItem { id: string; productId: string; stock: number; sold: number; priceCents: number; sort: number
  pickupDays?: number[] | null   // days it can be picked up; the store fills in the product's days when the release sets none
}
export interface PickupSlot { id: string; start: string; end: string; capacity: number; booked: number }
export type ReleaseStatus = 'draft' | 'scheduled' | 'open' | 'closed'
export interface Release {
  id: string
  number: number            // position by week, worked out on the client
  title: string
  weekOf: string            // ISO date (Monday)
  story: string
  status: ReleaseStatus
  opensAt: string
  closesAt: string
  items: ReleaseItem[]
  slots: PickupSlot[]
}
export type OrderStatus = 'confirmed' | 'ready' | 'picked_up' | 'cancelled' | 'no_show'
export type PaymentStatus = 'pay_at_pickup' | 'paid' | 'refunded' | 'part_refunded' | 'comped'
export interface OrderLine { releaseItemId: string; productId: string; name: string; qty: number; unitCents: number }
export interface Transaction { id: string; kind: 'payment' | 'refund' | 'adjustment'; method: 'card' | 'cash' | 'transfer' | 'other'; amountCents: number; at: string; note: string | null; ref?: string | null }   // ref: Stripe's pi_/re_/du_ id; a refund's amount is stored negative
export interface Order {
  id: string
  code: string
  profileId: string | null
  customerName: string
  customerEmail: string
  allergyNote: string | null  // staff only
  releaseId: string
  slotId: string | null
  lines: OrderLine[]
  subtotalCents: number
  taxCents: number
  totalCents: number
  paymentStatus: PaymentStatus
  status: OrderStatus
  note: string
  source: 'site' | 'desktop' | 'phone'
  createdAt: string
  updatedAt: string
  pickedUpAt: string | null
  transactions: Transaction[]
}
export interface Profile {
  id: string
  email: string
  fullName: string
  phone: string
  role: 'customer' | 'staff' | 'owner'
  emailOptIn: boolean
  smsOptIn: boolean
  allergyNote: string
}
/** A note from the baker to every member (profileId null) or to one member, shown on the profile page. */
export type NoticeKind = 'release' | 'pickup' | 'note'
export interface Notice { id: string; kind: NoticeKind; title: string; body: string; profileId: string | null; at: string; read: boolean }
/** One newsletter issue. Drafts are staff only; members read sent issues on their profile. */
export interface Newsletter { id: string; subject: string; preheader: string; body: string; releaseId: string | null; campaign: string
  status: 'draft' | 'sending' | 'sent'; draftedBy: 'kitchen' | 'duet'; createdAt: string; updatedAt: string; sentAt: string | null; sentCount: number }
export interface HistoryEntry { date: string; title: string; text: string }
export interface SiteContent {
  mode: 'waitlist' | 'store'      // store unless Logan switches the front page to the waitlist
  phase: 'apartment' | 'shared'   // kitchen.phase: 'shared' (the commercial kitchen) unless Logan sets 'apartment'
  story: string[]                 // paragraphs
  history: HistoryEntry[]
  pickup: string                  // public pickup note (never the street address)
  divider?: string                // site.divider: which garland from content/dividers.tsx runs between items
  pay?: PayLinks                  // site.pay: where customers pay ahead (Logan 2026-12-17: "its all pay ahead")
}
// Public on purpose: customers need them to pay. Set on the Kitchen page's Site text tab; empty hides that way to pay.
export interface PayLinks { zelle: string; zelleName: string; cashapp: string; venmo?: string; cards?: boolean; reader?: boolean }   // venmo: a Venmo business profile's username (Logan 2026-12-21)   // reader: the card reader at pickup (Stripe Terminal)   // cards: Stripe, on only once Logan has set it up (docs/STRIPE.md)
export interface ReaderReply { state: 'waiting' | 'done' | 'failed' | 'idle'; message: string; paymentIntent?: string }
export interface ActivityEvent { seq: number; at: string; entity: string; entityId: string; action: string; data: unknown }
export const isStaff = (p: Profile | null | undefined) => p?.role === 'staff' || p?.role === 'owner'

export interface DataStore {
  mode: 'demo' | 'supabase'
  products(): Promise<Product[]>
  releases(): Promise<Release[]>           // every release the viewer may see, newest first
  currentRelease(): Promise<Release | null>
  content(): Promise<SiteContent>
  me(): Promise<Profile | null>
  /** null = the account is made and a confirmation email is on its way; the member signs in after opening it */
  signUp(email: string, password: string, fullName: string, emailOptIn: boolean, zip?: string): Promise<Profile | null>
  /** staff: the members who asked to hear when a bake opens, newest first */
  waitlist(): Promise<{ name: string; email: string; at: string }[]>
  /** staff: everyone on the waitlist in the order they joined, with full name and what each has ordered */
  waitlistBoard(): Promise<WaitPlace[]>
  /** the signed-in member's pre-order for the first bake: product id to how many (waitlist mode) */
  myPreorder(): Promise<Record<string, number>>
  /** set how many of a product to pre-order (0 takes it off); also puts the member on the waitlist */
  setPreorder(productId: string, qty: number): Promise<void>
  /** staff: the newest pre-order changes (bk_preorder_history), with names, for the Waiting list page */
  preorderHistory(limit?: number): Promise<PreorderChange[]>
  /** staff: ask the kitchen app to file the pre-order history to Jarvis now (bk_request_jarvis_filing) */
  requestJarvisFiling(): Promise<void>
  /** staff: the latest Send to Jarvis requests and what became of them */
  jarvisRequests(): Promise<JarvisRequest[]>
  signIn(email: string, password: string): Promise<Profile>
  signOut(): Promise<void>
  saveProfile(p: Profile): Promise<void>
  placeOrder(input: { releaseId: string; slotId: string; lines: { releaseItemId: string; qty: number }[]; note: string }): Promise<Order>
  myOrders(): Promise<Order[]>
  order(code: string): Promise<Order | null>
  cancelOrder(id: string): Promise<Order>
  /** Move one of my own orders to another window of its release, while ordering is still open (bk_change_my_slot). */
  changeSlot(id: string, slotId: string): Promise<Order>
  startCardPayment(id: string): Promise<string | null>   // Stripe's card page to go to (null: the preview, paid in place)
  newsletters(): Promise<Newsletter[]>                // sent issues, newest first (staff: drafts too)
  unsubscribe(token: string): Promise<void>          // the link at the foot of every issue
  notices(): Promise<Notice[]>                       // the signed-in member's notes, newest first (staff: every note)
  markNoticesRead(ids: string[]): Promise<void>
  // staff
  saveRelease(r: Release): Promise<void>
  saveProduct(p: Product): Promise<void>
  saveContent(c: Partial<SiteContent>): Promise<void>
  allOrders(releaseId: string): Promise<Order[]>
  setStatus(id: string, status: OrderStatus): Promise<void>
  recordPayment(id: string, method: 'card' | 'cash' | 'transfer', amountCents: number, note?: string): Promise<void>
  /** Money given back by Zelle, Cash App, cash or another way (kitchen only); returns the order's new payment status. */
  refundOrder(id: string, amountCents: number, method: Transaction['method'], note?: string): Promise<string>
  /** Money given back to the card through Stripe, off the order's own card payment; returns words for the kitchen. */
  cardRefund(id: string, amountCents: number): Promise<string>
  /** The card reader at pickup: put what is owed on it, ask how it is doing, or clear it. */
  reader(action: 'charge' | 'status' | 'cancel', orderId?: string, paymentIntent?: string): Promise<ReaderReply>
  activity(): Promise<ActivityEvent[]>
  sendNotice(n: { kind: NoticeKind; title: string; body: string; profileId: string | null }): Promise<void>
  deleteNotice(id: string): Promise<void>
  saveNewsletter(n: Newsletter): Promise<void>       // drafts only
  deleteNewsletter(id: string): Promise<void>
  newsletterAudience(): Promise<number>
  sendNewsletter(id: string, test: boolean): Promise<{ sent: number; failed?: number }>
  subscribe(fn: () => void): () => void
}

/** One place on the kitchen's waiting list (bk_waitlist_board, staff only). */
/** One pre-order change: added, raised, cut or taken off (bk_preorder_events). */
export interface PreorderChange { id: number; at: string; place: number | null; fullName: string; onList: boolean; product: string; oldQty: number; newQty: number; kind: 'add' | 'raise' | 'cut' | 'remove'; via: string }
/** A Send to Jarvis request: pending until the kitchen app files it, then filed with Jarvis's record number. */
export interface JarvisRequest { id: number; requestedAt: string; status: 'pending' | 'filed' | 'failed'; doneAt: string | null; recordRef: string | null; note: string | null }
/** place is null for someone who left the list but still holds a pre-order (onList false). */
export interface WaitPlace { place: number | null; onList: boolean; joined: string; fullName: string; email: string; preordered: string; preorderCents: number; orders: number; ordered: string; spentCents: number; sample?: boolean }
