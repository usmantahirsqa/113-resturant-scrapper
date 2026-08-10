/**
 * Two-way sync between freshly scraped deals and Supabase.
 *
 * For each restaurant we diff the incoming (scraped) deals against what's
 * currently stored:
 *   - incoming hash NOT in DB      → INSERT
 *   - incoming hash already in DB  → UPDATE (refresh score/fields, mark active,
 *                                    bump last_seen_at)
 *   - DB deal NOT in incoming set  → REMOVE (soft delete: status = 'removed')
 *
 * "content_hash" (see src/lib/hash.ts) is what makes the diff cheap and stable.
 * Soft-delete keeps history; flip HARD_DELETE to true for real DELETEs.
 */
import { supabase } from '../db/client';
import { config } from '../config/env';
import type { ProcessedDeal, RestaurantSeed, Restaurant } from '../types';

const HARD_DELETE = false;

export interface SyncCounts {
  inserted: number;
  updated: number;
  removed: number;
}

/**
 * Ensure every seed exists in `restaurants` (upsert by unique url) and return
 * the full rows (with ids) for the active ones.
 */
export async function upsertRestaurants(seeds: RestaurantSeed[]): Promise<Restaurant[]> {
  if (seeds.length === 0) return [];

  const { error } = await supabase
    .from('restaurants')
    .upsert(
      seeds.map((s) => ({ name: s.name, url: s.url })),
      { onConflict: 'url', ignoreDuplicates: false },
    );
  if (error) throw new Error(`upsertRestaurants failed: ${error.message}`);

  const urls = seeds.map((s) => s.url);
  const { data, error: fetchError } = await supabase
    .from('restaurants')
    .select('id, name, url, active, last_scraped_at')
    .in('url', urls)
    .eq('active', true);
  if (fetchError) throw new Error(`fetch restaurants failed: ${fetchError.message}`);

  return (data ?? []) as Restaurant[];
}

/**
 * Sync one restaurant's deals. `deals` is the complete set scraped this run for
 * that restaurant (already validated + scored). Returns per-restaurant counts.
 */
export async function syncRestaurantDeals(
  restaurantId: string,
  deals: ProcessedDeal[],
): Promise<SyncCounts> {
  // Current active hashes in the DB for this restaurant.
  const { data: existing, error } = await supabase
    .from('deals')
    .select('content_hash')
    .eq('restaurant_id', restaurantId)
    .eq('status', 'active');
  if (error) throw new Error(`fetch existing deals failed: ${error.message}`);

  const existingHashes = new Set((existing ?? []).map((r) => r.content_hash as string));
  const incomingHashes = new Set(deals.map((d) => d.contentHash));

  const inserted = deals.filter((d) => !existingHashes.has(d.contentHash)).length;
  const updated = deals.length - inserted;
  const removedHashes = [...existingHashes].filter((h) => !incomingHashes.has(h));

  const counts: SyncCounts = { inserted, updated, removed: removedHashes.length };
  if (config.dryRun) return counts;

  // INSERT + UPDATE in one upsert on (restaurant_id, content_hash).
  if (deals.length > 0) {
    const nowIso = new Date().toISOString();
    const rows = deals.map((d) => ({
      restaurant_id: restaurantId,
      title: d.title,
      description: d.description,
      deal_type: d.dealType,
      price: d.price,
      original_price: d.originalPrice,
      discount_percent: d.discountPercent,
      days_of_week: d.daysOfWeek,
      valid_from: d.validFrom,
      valid_until: d.validUntil,
      terms: d.terms,
      score: d.score,
      source_url: d.sourceUrl,
      content_hash: d.contentHash,
      status: 'active' as const,
      last_seen_at: nowIso,
    }));
    const { error: upsertError } = await supabase
      .from('deals')
      .upsert(rows, { onConflict: 'restaurant_id,content_hash' });
    if (upsertError) throw new Error(`upsert deals failed: ${upsertError.message}`);
  }

  // REMOVE deals that disappeared from the site.
  if (removedHashes.length > 0) {
    if (HARD_DELETE) {
      const { error: delError } = await supabase
        .from('deals')
        .delete()
        .eq('restaurant_id', restaurantId)
        .in('content_hash', removedHashes);
      if (delError) throw new Error(`delete removed deals failed: ${delError.message}`);
    } else {
      const { error: updError } = await supabase
        .from('deals')
        .update({ status: 'removed' })
        .eq('restaurant_id', restaurantId)
        .in('content_hash', removedHashes);
      if (updError) throw new Error(`mark removed deals failed: ${updError.message}`);
    }
  }

  return counts;
}

/** Mark a restaurant as scraped (updates last_scraped_at). */
export async function markScraped(restaurantId: string): Promise<void> {
  if (config.dryRun) return;
  await supabase
    .from('restaurants')
    .update({ last_scraped_at: new Date().toISOString() })
    .eq('id', restaurantId);
}
