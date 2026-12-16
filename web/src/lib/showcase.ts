// The public look-around build published on GitHub Pages (`npm run build:pages`). It runs on the browser preview
// store but takes no orders and makes no accounts, so nobody thinks they have reserved bread before the real store
// (Supabase) is switched on. A normal build never sets VITE_SHOWCASE.
export const showcase = import.meta.env.VITE_SHOWCASE === '1'
export const SHOWCASE_CLOSED = 'Ordering opens with the first release. Nothing can be reserved on this site yet.'
