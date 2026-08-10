import { createHash } from 'node:crypto';
import type { ExtractedDeal } from '../types';

/**
 * Stable content hash for a deal. Used to detect "same deal, unchanged" vs
 * "changed" during the two-way sync, and to dedupe within a restaurant.
 * Only the meaningful fields feed the hash (not score, not timestamps).
 */
export function dealContentHash(restaurantId: string, deal: ExtractedDeal): string {
  const key = JSON.stringify({
    r: restaurantId,
    t: deal.title.trim().toLowerCase(),
    ty: deal.dealType,
    p: deal.price,
    op: deal.originalPrice,
    d: deal.discountPercent,
    days: [...deal.daysOfWeek].sort(),
    from: deal.validFrom,
    until: deal.validUntil,
  });
  return createHash('sha256').update(key).digest('hex');
}
