import { demoStore } from './demo'
import { supabaseStore } from './supa'
import type { DataStore, Product } from './types'
import { photoCrop } from '../content/seed'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
export const store: DataStore = url && key ? supabaseStore(url, key) : demoStore
export const mediaUrl = (p: Product) => p.imagePath && url ? `${url}/storage/v1/object/public/bk-media/${p.imagePath}` : null
export const cropFor = (p: Product) => photoCrop[p.slug]

export const money = (c: number) => c === 0 ? 'Free' : '$' + (c / 100).toFixed(c % 100 ? 2 : 0)
export const statusWords: Record<string, string> = {
  confirmed: 'Reserved', ready: 'Ready for pickup', picked_up: 'Picked up', cancelled: 'Cancelled', no_show: 'Not collected',
}
export const payWords: Record<string, string> = { pay_at_pickup: 'Pay at pickup', paid: 'Paid', refunded: 'Refunded', part_refunded: 'Partly refunded', comped: 'On the house' }
const tz = { timeZone: 'America/New_York' } as const
export const fmtDay = (iso: string, o: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric' }) => new Date(iso).toLocaleDateString('en-US', { ...tz, ...o })
export const fmtTime = (iso: string) => new Date(iso).toLocaleString('en-US', { ...tz, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
export const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { ...tz, hour: 'numeric', minute: '2-digit' }).replace(':00', '').replace(' AM', ' am').replace(' PM', ' pm')
export const slotLabel = (s: { start: string; end: string }) => `${fmtDay(s.start, { weekday: 'long' })}, ${clock(s.start).replace(/ (am|pm)$/, m => clock(s.end).endsWith(m) ? '' : m)} to ${clock(s.end)}`
