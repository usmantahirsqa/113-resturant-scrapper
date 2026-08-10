/**
 * Shared domain types for the whole pipeline.
 * These mirror the Supabase schema in supabase/migrations/0001_initial_schema.sql
 */

/** A restaurant source, as stored in Supabase. */
export interface Restaurant {
  id: string;
  name: string;
  url: string;
  active: boolean;
  last_scraped_at: string | null;
}

/** A restaurant we want to scrape but may not yet exist in the DB. */
export interface RestaurantSeed {
  name: string;
  url: string;
}

export type DealType =
  | 'discount'
  | 'bogo'
  | 'combo'
  | 'happy_hour'
  | 'fixed_price'
  | 'free_item'
  | 'loyalty'
  | 'other';

export type DealStatus = 'active' | 'removed' | 'expired';

/**
 * A deal exactly as extracted from page text by Claude.
 * (See src/extractor for the matching Zod schema.)
 */
export interface ExtractedDeal {
  title: string;
  description: string | null;
  dealType: DealType;
  price: number | null;
  originalPrice: number | null;
  discountPercent: number | null;
  daysOfWeek: string[];
  validFrom: string | null;
  validUntil: string | null;
  terms: string | null;
}

/** A deal after scoring + validation, ready to sync into Supabase. */
export interface ProcessedDeal extends ExtractedDeal {
  restaurantId: string;
  sourceUrl: string;
  contentHash: string;
  score: number;
}

/** Raw output of scraping a single site. */
export interface ScrapeResult {
  restaurant: Restaurant;
  /** Cleaned, human-readable page text passed to Claude. */
  text: string;
  /** Absolute URL the text was captured from. */
  sourceUrl: string;
}

/** Running totals for one pipeline execution. */
export interface RunStats {
  restaurantsTotal: number;
  restaurantsScraped: number;
  restaurantsFailed: number;
  dealsFound: number;
  dealsInserted: number;
  dealsUpdated: number;
  dealsRemoved: number;
}

/** A single failure recorded during a run. */
export interface PipelineError {
  restaurantId: string | null;
  stage: 'scrape' | 'extract' | 'validate' | 'sync';
  message: string;
}
