import { CATEGORY_GROUPS } from '../../../packages/contracts/src/index.ts';
import { fuzzyMatches, marketHaystack, skinKey, specialOf, weaponOf } from './market-search.ts';

/** What filtering, sorting and counting need of a listing; the page itself is read from the database. */
export type IndexRow = {
  listing_id: string; id: string; owner_id: string; owner_name: string; title: string; category: string; wear: string; phase: string | null; float: number | null;
  price_minor: number; price_known: boolean; icon_path: string | null; rarity_color: string | null; catalog_key: string; margin: number | null; listed_ms: number;
  wanted_kind: string; wanted_category: string | null; wanted_title: string | null; wanted_min_minor: number | null; wanted_max_minor: number | null; stickers: unknown; attachments: unknown;
};
export type Sort = 'value-low' | 'value-high' | 'float' | 'name' | 'newest' | 'best-deal';
const text = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const known = (a: IndexRow, b: IndexRow) => Number(b.price_known) - Number(a.price_known);
const last = (a: number | null, b: number | null) => a === b ? 0 : a === null ? 1 : b === null ? -1 : a - b;
export const ORDER: Record<Sort, (a: IndexRow, b: IndexRow) => number> = {
  'value-low': (a, b) => known(a, b) || a.price_minor - b.price_minor || text(a.listing_id, b.listing_id),
  'value-high': (a, b) => known(a, b) || b.price_minor - a.price_minor || text(a.listing_id, b.listing_id),
  float: (a, b) => last(a.float, b.float) || b.price_minor - a.price_minor || text(a.listing_id, b.listing_id),
  name: (a, b) => text(a.title, b.title) || text(a.listing_id, b.listing_id),
  newest: (a, b) => b.listed_ms - a.listed_ms || text(a.listing_id, b.listing_id),
  'best-deal': (a, b) => known(a, b) || last(a.margin, b.margin) || b.price_minor - a.price_minor || text(a.listing_id, b.listing_id),
};

/**
 * S26-A: every active listing, small, in this process. The Market used to read up to 5000 full rows from PostgreSQL for each
 * visit: 200 people at once meant 7 s and 700 MB, and listings past 5000 were never seen.
 *  - Everything is read again in the background every `maxAgeMs`; nobody waits for it.
 *  - `touch(owner)` after someone changes their listings: only theirs are read before the next answer.
 * One process, like the rate limits (architecture.md). maxAgeMs 0 reads everything each time (tests).
 */
export class MarketIndex {
  private rows: IndexRow[] | null = null;
  private sorted = new Map<Sort, IndexRow[]>();
  private dirty = new Set<string>();
  private during: Set<string> | null = null;
  private at = 0; private every: number;
  private full: Promise<void> | null = null; private patching: Promise<void> | null = null;
  version = 0;
  constructor(private readonly read: (owners: string[] | null) => Promise<IndexRow[]>, private readonly maxAgeMs = 0, private readonly now: () => number = Date.now) { this.every = maxAgeMs; }

  touch(...owners: string[]) { for (const o of owners) this.dirty.add(o); }
  private set(rows: IndexRow[]) { this.rows = rows; this.sorted.clear(); this.version++; }

  private load(): Promise<void> {
    const started = this.now(), dirty = this.dirty;
    this.dirty = new Set(); this.during = new Set();
    return this.read(null).then(rows => {
      // Whoever changed something while this was being read keeps what was read for them alone, which is newer.
      const newer = this.during!, old = this.rows;
      this.set(newer.size && old ? [...rows.filter(r => !newer.has(r.owner_id)), ...old.filter(r => newer.has(r.owner_id))] : rows);
      // A big Market is read less often: never more than a twentieth of the time.
      this.at = this.now(); this.every = Math.max(this.maxAgeMs, (this.at - started) * 20);
    }, e => { for (const o of dirty) this.dirty.add(o); this.at = this.now() - this.every + Math.min(this.every, 5000); if (!this.rows) throw e; }).finally(() => { this.during = null; });
  }
  private async patch() {
    const owners = [...this.dirty]; this.dirty = new Set();
    for (const o of owners) this.during?.add(o);
    try { const rows = await this.read(owners), gone = new Set(owners); this.set([...this.rows!.filter(r => !gone.has(r.owner_id)), ...rows]); }
    catch (e) { for (const o of owners) this.dirty.add(o); throw e; }
  }
  /** Ready to be read synchronously. */
  async ready() {
    if (!this.maxAgeMs) { await this.load(); return; }
    if (!this.rows) await (this.full ??= this.load().finally(() => { this.full = null; }));
    else if (!this.full && this.now() - this.at > this.every) this.full = this.load().finally(() => { this.full = null; });
    while (this.patching || this.dirty.size) await (this.patching ??= this.patch().finally(() => { this.patching = null; }));
  }
  get size() { return this.rows?.length ?? 0; }
  by(sort: Sort): IndexRow[] { let s = this.sorted.get(sort); if (!s) this.sorted.set(sort, s = [...this.rows!].sort(ORDER[sort])); return s; }
}

/** One different applied sticker for every name asked for, whatever its position. */
export function eachItsOwn(wanted: ((name: string) => boolean)[], applied: readonly string[]): boolean {
  const [first, ...rest] = wanted;
  return !first || (wanted.length <= applied.length && applied.some((name, i) => first(name) && eachItsOwn(rest, applied.filter((_, j) => j !== i))));
}
export type IndexFilter = { category?: string; q?: string; wear: string[]; acceptsCategory?: string; owner?: string; weapon?: string; skin?: string; minPrice?: number; maxPrice?: number; minFloat?: number; maxFloat?: number; special: string[]; sticker?: string[]; charm?: string; sort: Sort };
type SkinCard = { name: string; weapon: string; count: number; minPrice: number | null; icon: string | null; color: string | null; wears: Record<string, number> };
export type Found = { ids: IndexRow[]; counts: Record<string, number>; icons: Record<string, string>; weapons: Record<string, Record<string, number>>; skins: SkinCard[] };
const names = (list: unknown): string[] => Array.isArray(list) ? list.map(v => typeof v === 'string' ? v : (v as { name?: string })?.name ?? '').filter(Boolean) : [];
const priced = (x: IndexRow) => x.price_known !== false && x.price_minor > 0;
// The same skin is listed hundreds of times: one search compares each different text once.
function matcher(q: string) { const seen = new Map<string, boolean>(); return (s: string) => { let v = seen.get(s); if (v === undefined) seen.set(s, v = fuzzyMatches(s, q)); return v; }; }

/** Filters, counts and skin cards of the Market. `keep`: what depends on who is looking (blocks, "accepts items I own"). */
export function findListings(rows: readonly IndexRow[], f: IndexFilter, withNames: boolean, keep?: (r: IndexRow) => boolean): Found {
  const q = f.q?.trim() ?? '', search = q ? matcher(q) : null, stickers = (f.sticker ?? []).map(matcher), charm = f.charm ? matcher(f.charm) : null;
  const matched = rows.filter(x => (!f.owner || x.owner_id === f.owner) && (!f.wear.length || f.wear.includes(x.wear)) && (!f.acceptsCategory || (x.wanted_kind === 'category' && x.wanted_category === f.acceptsCategory))
    && (f.minPrice === undefined || (priced(x) && x.price_minor >= f.minPrice)) && (f.maxPrice === undefined || (priced(x) && x.price_minor <= f.maxPrice))
    && (f.minFloat === undefined || (x.float !== null && x.float >= f.minFloat)) && (f.maxFloat === undefined || (x.float !== null && x.float <= f.maxFloat))
    && (!f.special.length || f.special.includes(specialOf(x.title)))
    && (!search || search(marketHaystack(x as never)))
    && (!stickers.length || eachItsOwn(stickers, names(x.stickers))) && (!charm || names((x.attachments as { charms?: unknown } | null)?.charms).some(charm)) && (!keep || keep(x)));
  const counts: Found['counts'] = {}, icons: Found['icons'] = {}, weapons: Found['weapons'] = {};
  for (const x of matched) {
    counts[x.category] = (counts[x.category] ?? 0) + 1; if (x.icon_path) icons[x.category] ??= x.icon_path;
    const w = weaponOf(x.title), of = weapons[x.category] ??= {}; of[w] = (of[w] ?? 0) + 1;
  }
  const weapon = f.weapon?.toLowerCase(), skin = f.skin?.toLowerCase();
  const group = f.category ? (CATEGORY_GROUPS as Record<string, readonly string[]>)[f.category] ?? [f.category] : null;
  const inTab = matched.filter(x => (!group || group.includes(x.category)) && (!weapon || weaponOf(x.title).toLowerCase() === weapon));
  // S10-Q: with a category open, the skins it holds (lowest price overall and per wear) for the card strip.
  const groups = new Map<string, SkinCard>();
  // S26-AW: also while searching, for the list under the search box.
  if (f.category || q) for (const x of inTab) {
    const name = skinKey(x.title, x.phase), g = groups.get(name) ?? { name, weapon: weaponOf(x.title), count: 0, minPrice: null, icon: null, color: null, wears: {} };
    g.count++; g.icon ??= x.icon_path; g.color ??= x.rarity_color;
    if (priced(x)) { g.minPrice = g.minPrice === null ? x.price_minor : Math.min(g.minPrice, x.price_minor); if (x.wear && x.wear !== 'No wear') g.wears[x.wear] = Math.min(g.wears[x.wear] ?? Infinity, x.price_minor); }
    groups.set(name, g);
  }
  const skins = [...groups.values()].sort((a, b) => (b.minPrice ?? -1) - (a.minPrice ?? -1) || b.count - a.count || a.name.localeCompare(b.name)).slice(0, 30);
  return { ids: skin ? inTab.filter(x => skinKey(x.title, x.phase).toLowerCase() === skin) : inTab, counts, icons, weapons, skins };
}
