/**
 * Deal scoring: a 0-100 heuristic combining how good the offer is (magnitude)
 * with how trustworthy/complete the extracted data is. Deals below
 * config.scoring.minScore are dropped by the pipeline.
 *
 * Tune the weights freely — this is intentionally simple and explainable.
 */
import type { ExtractedDeal } from '../types';

/** Magnitude: how big is the discount? (0-45) */
function magnitudeScore(deal: ExtractedDeal): number {
  if (deal.discountPercent !== null) {
    // 50% off → ~45 pts, capped.
    return Math.min(45, (deal.discountPercent / 50) * 45);
  }
  if (deal.price !== null && deal.originalPrice !== null && deal.originalPrice > 0) {
    const pct = (1 - deal.price / deal.originalPrice) * 100;
    return Math.min(45, Math.max(0, (pct / 50) * 45));
  }
  // Deal types that are inherently valuable even without a % figure.
  if (deal.dealType === 'bogo' || deal.dealType === 'free_item') return 30;
  if (deal.dealType === 'happy_hour' || deal.dealType === 'combo' || deal.dealType === 'fixed_price') return 20;
  return 10;
}

/** Completeness: how much usable structured data did we get? (0-35) */
function completenessScore(deal: ExtractedDeal): number {
  let s = 0;
  if (deal.description) s += 8;
  if (deal.price !== null || deal.discountPercent !== null) s += 10;
  if (deal.daysOfWeek.length > 0) s += 6;
  if (deal.validUntil) s += 7;
  if (deal.terms) s += 4;
  return Math.min(35, s);
}

/** Specificity: a titled, categorized deal beats a vague one. (0-20) */
function specificityScore(deal: ExtractedDeal): number {
  let s = 0;
  if (deal.title.length >= 8) s += 10;
  if (deal.dealType !== 'other') s += 10;
  return s;
}

/** Final 0-100 score, rounded to 2 decimals. */
export function scoreDeal(deal: ExtractedDeal): number {
  const total = magnitudeScore(deal) + completenessScore(deal) + specificityScore(deal);
  return Math.round(Math.min(100, total) * 100) / 100;
}
