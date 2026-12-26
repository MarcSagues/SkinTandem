// S26-S (Marc): one public page per skin, for people who arrive from a search engine. StatTrak™, Souvenir and every phase share the
// page of their skin. Nothing here says who has what.
import { skinBySlug, slug } from './item-catalog.ts';
import type { IndexRow } from './market-index.ts';
import { skinOf } from './market-search.ts';

export type SkinCardRow = { slug: string; name: string; category: string; count: number; minPrice: number | null; icon: string | null; color: string | null };
type Group = SkinCardRow & { wears: Record<string, { count: number; minPrice: number | null }>; rows: IndexRow[] };
const least = (a: number | null, x: IndexRow) => x.price_known === false || !(x.price_minor > 0) ? a : a === null ? x.price_minor : Math.min(a, x.price_minor);
export const skinSlug = (title: string) => slug(skinOf(title));

/** `rows` cheapest first, as the index gives them. */
export function groupSkins(rows: readonly IndexRow[]): Map<string, Group> {
  const by = new Map<string, Group>();
  for (const x of rows) {
    const key = skinSlug(x.title); if (!key) continue;
    let g = by.get(key);
    if (!g) by.set(key, g = { slug: key, name: skinOf(x.title), category: x.category, count: 0, minPrice: null, icon: null, color: null, wears: {}, rows: [] });
    g.count++; g.minPrice = least(g.minPrice, x); g.icon ??= x.icon_path; g.color ??= x.rarity_color;
    if (x.wear && x.wear !== 'No wear') { const w = g.wears[x.wear] ??= { count: 0, minPrice: null }; w.count++; w.minPrice = least(w.minPrice, x); }
    if (g.rows.length < 24) g.rows.push(x);
  }
  return by;
}
export const skinList = (by: Map<string, Group>): SkinCardRow[] => [...by.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 5000).map(({ wears: _w, rows: _r, ...card }) => card);
/** Null: no such skin in CS2. With nobody offering it, the page still exists and says so. */
export function skinPage(by: Map<string, Group>, key: string) {
  const g = by.get(key), known = skinBySlug(key);
  if (!g && !known) return null;
  return { slug: key, name: g?.name ?? skinOf(known!.title), category: g?.category ?? known!.category, count: g?.count ?? 0, minPrice: g?.minPrice ?? null, wears: g?.wears ?? {},
    icon: g?.icon ?? Object.values(known?.icons ?? {})[0] ?? null, color: g?.color ?? known?.rarity_color ?? null,
    listings: (g?.rows ?? []).map(x => ({ listing_id: x.listing_id, title: x.title, wear: x.wear, phase: x.phase, float: x.float, price_minor: x.price_minor, price_known: x.price_known, icon_path: x.icon_path, rarity_color: x.rarity_color, catalog_key: x.catalog_key })) };
}
