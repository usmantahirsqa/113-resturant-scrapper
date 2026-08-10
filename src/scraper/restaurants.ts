/**
 * The list of restaurant websites to scrape.
 *
 * ┌─────────────────────────────────────────────────────────────────────┐
 * │  THIS IS WHERE THE 113 RESTAURANT URLs GO.                           │
 * │  Add one { name, url } entry per restaurant. The pipeline upserts     │
 * │  each into the `restaurants` table on every run (by unique url),      │
 * │  so you can add/remove entries here freely.                           │
 * └─────────────────────────────────────────────────────────────────────┘
 *
 * Tip: for a long list you may prefer to load these from a CSV/JSON file or
 * directly from the `restaurants` table instead of hard-coding them here.
 * See loadRestaurantSeeds() below for that switch.
 */
import type { RestaurantSeed } from '../types';

export const RESTAURANT_SEEDS: RestaurantSeed[] = [
  // --- Replace these placeholders with the real 113 restaurants ---
  { name: 'Example Diner', url: 'https://example.com/deals' },
  { name: 'Sample Pizzeria', url: 'https://example.org/offers' },
  // { name: 'Restaurant 3', url: 'https://...' },
  // ... up to 113
];

/**
 * Returns the seeds the pipeline should process.
 *
 * Right now it just returns the hard-coded list above. When you have the real
 * data you can swap this for a file loader, e.g.:
 *
 *   import { readFileSync } from 'node:fs';
 *   return JSON.parse(readFileSync('data/restaurants.json', 'utf8'));
 */
export function loadRestaurantSeeds(): RestaurantSeed[] {
  return RESTAURANT_SEEDS;
}
