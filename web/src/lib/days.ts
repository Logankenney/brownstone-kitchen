// Pickup days. A release item can be tied to days of the week (New York time, 0 = Sunday ... 6 = Saturday, the same
// numbers bk_release_items.pickup_days holds); no days means any pickup day of the release.
const NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const inPickupOrder = (days: number[]) => [5, 6, 0, 1, 2, 3, 4].filter(d => days.includes(d))   // a release runs Friday to Monday

/** The New York day of the week of a pickup window. */
export const dayOf = (iso: string) => NAMES.indexOf(new Date(iso).toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'long' }))
/** "Friday", "Friday or Saturday", "Friday, Saturday, Sunday or Monday" */
export const listWords = (xs: string[]) => xs.length < 3 ? xs.join(' or ') : xs.slice(0, -1).join(', ') + ' or ' + xs[xs.length - 1]
export const dayWords = (days: number[]) => listWords(inPickupOrder(days).map(d => NAMES[d]))
export const dayName = (d: number) => NAMES[d]
export const allowsDay = (it: { pickupDays?: number[] | null }, day: number) => !it.pickupDays?.length || it.pickupDays.includes(day)
/** The sentence the database gives when an item's day and the pickup window don't match (bk_check_pickup_day). */
export const wrongDay = (name: string, days: number[]) => `${name} is picked up on ${inPickupOrder(days).map(d => NAMES[d]).join(' or ')} only.`
