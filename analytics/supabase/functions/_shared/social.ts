// Turns each network's API answer into one bk_social_daily row. Pure functions, tested in Node.
export type SocialRow = { day: string; network: string; followers: number | null; reach: number | null; views: number | null;
  interactions: number | null; posts: number | null; saves: number | null; shares: number | null; source: 'api'; updated_at: string }

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : null)
const row = (day: string, network: string, f: Partial<SocialRow>): SocialRow => ({
  day, network, followers: f.followers ?? null, reach: f.reach ?? null, views: f.views ?? null,
  interactions: f.interactions ?? null, posts: f.posts ?? null, saves: f.saves ?? null, shares: f.shares ?? null, source: 'api', updated_at: new Date().toISOString() })

export function yesterdayNY(now = new Date()): string {
  const d = new Date(now.getTime() - 86400000)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

/** insights answer: { data: [{ name, total_value: { value } } | { name, values: [{ value }] }] } */
function metric(ins: any, name: string): number | null {
  const m = (ins?.data ?? []).find((d: any) => d?.name === name)
  if (!m) return null
  if (m.total_value) return num(m.total_value.value)
  if (Array.isArray(m.values)) return num(m.values.reduce((a: number, v: any) => a + (Number(v?.value) || 0), 0))
  return null
}

export const igRow = (day: string, me: any, ins: any) => row(day, 'instagram', {
  followers: num(me?.followers_count), posts: num(me?.media_count),
  reach: metric(ins, 'reach'), views: metric(ins, 'views'), interactions: metric(ins, 'total_interactions'),
  saves: metric(ins, 'saves'), shares: metric(ins, 'shares') })

export const fbRow = (day: string, page: any) => row(day, 'facebook', { followers: num(page?.followers_count ?? page?.fan_count) })

export const tiktokRow = (day: string, u: any) => row(day, 'tiktok', {
  followers: num(u?.data?.user?.follower_count), posts: num(u?.data?.user?.video_count) })   // likes_count is a lifetime total, not a day: left out

export const xRow = (day: string, u: any) => row(day, 'x', {
  followers: num(u?.data?.public_metrics?.followers_count), posts: num(u?.data?.public_metrics?.tweet_count) })
