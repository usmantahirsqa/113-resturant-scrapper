/**
 * Validation + normalization for extracted deals.
 *
 * Turns raw Claude output into clean deals we're willing to store, or drops
 * junk. Runs before scoring. Pure functions → easy to unit test.
 */
import type { ExtractedDeal } from '../types';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function normalizeDate(value: string | null): string | null {
  if (!value) return null;
  if (!ISO_DATE.test(value)) return null;
  const d = new Date(value + 'T00:00:00Z');
  return Number.isNaN(d.getTime()) ? null : value;
}

function clampPercent(value: number | null): number | null {
  if (value === null || Number.isNaN(value)) return null;
  if (value < 0) return null;
  if (value > 100) return 100;
  return value;
}

function clampPrice(value: number | null): number | null {
  if (value === null || Number.isNaN(value) || value < 0) return null;
  return Math.round(value * 100) / 100;
}

/**
 * Validate + normalize a single deal. Returns the cleaned deal, or null if it
 * should be discarded (no title, or clearly not a real offer).
 */
export function validateDeal(deal: ExtractedDeal): ExtractedDeal | null {
  const title = deal.title?.trim();
  if (!title || title.length < 3) return null;

  const validFrom = normalizeDate(deal.validFrom);
  const validUntil = normalizeDate(deal.validUntil);

  // If both dates exist and are inverted, treat as unknown rather than trusting.
  const datesSane = !(validFrom && validUntil && validFrom > validUntil);

  return {
    title,
    description: deal.description?.trim() || null,
    dealType: deal.dealType ?? 'other',
    price: clampPrice(deal.price),
    originalPrice: clampPrice(deal.originalPrice),
    discountPercent: clampPercent(deal.discountPercent),
    daysOfWeek: Array.isArray(deal.daysOfWeek) ? deal.daysOfWeek : [],
    validFrom: datesSane ? validFrom : null,
    validUntil: datesSane ? validUntil : null,
    terms: deal.terms?.trim() || null,
  };
}

/** Is a deal expired as of `now`? (valid_until in the past.) */
export function isExpired(deal: ExtractedDeal, now = new Date()): boolean {
  if (!deal.validUntil) return false;
  const end = new Date(deal.validUntil + 'T23:59:59Z');
  return end.getTime() < now.getTime();
}
