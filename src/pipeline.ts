/**
 * Pipeline orchestrator — the entry point (`npm run scrape`).
 *
 *   seeds → upsert restaurants → scrape (Playwright) → extract (Claude)
 *         → validate + score (TypeScript) → two-way sync (Supabase) → report
 *
 * Flags:
 *   --dry-run        compute everything but write nothing to Supabase
 *   --only <substr>  only process restaurants whose name/url contains <substr>
 *                    (handy for testing one site: `npm run scrape:one -- acme`)
 */
import { config } from './config/env';
import { loadRestaurantSeeds } from './scraper/restaurants';
import { scrapeAll } from './scraper';
import { extractDeals } from './extractor';
import { validateDeal, isExpired } from './scoring/validate';
import { scoreDeal } from './scoring/score';
import { dealContentHash } from './lib/hash';
import { mapPool } from './lib/pool';
import {
  upsertRestaurants,
  syncRestaurantDeals,
  markScraped,
} from './sync';
import {
  createRun,
  finishRun,
  recordError,
  writeReportFiles,
  emptyStats,
} from './reports';
import type { PipelineError, ProcessedDeal, RunTrigger } from './types';

function getOnlyFilter(): string | null {
  const argv = process.argv.slice(2);
  const i = argv.indexOf('--only');
  return i >= 0 && argv[i + 1] ? argv[i + 1]!.toLowerCase() : null;
}

async function main(): Promise<void> {
  const trigger: RunTrigger = process.env.GITHUB_ACTIONS ? 'schedule' : 'manual';
  const stats = emptyStats();
  const errors: PipelineError[] = [];
  const only = getOnlyFilter();

  console.log(
    `[pipeline] starting (model=${config.anthropic.model}, ` +
      `concurrency=${config.scrape.concurrency}, dryRun=${config.dryRun})`,
  );

  const runId = await createRun(trigger);

  // 1. Restaurants -----------------------------------------------------------
  let seeds = loadRestaurantSeeds();
  if (only) seeds = seeds.filter((s) => `${s.name} ${s.url}`.toLowerCase().includes(only));
  const restaurants = await upsertRestaurants(seeds);
  stats.restaurantsTotal = restaurants.length;
  console.log(`[pipeline] ${restaurants.length} restaurant(s) to process`);

  // 2. Scrape ----------------------------------------------------------------
  const scraped = await scrapeAll(restaurants, (restaurant, message) => {
    stats.restaurantsFailed += 1;
    errors.push({ restaurantId: restaurant.id, stage: 'scrape', message });
    console.warn(`[scrape] ${restaurant.name} failed: ${message}`);
  });
  stats.restaurantsScraped = scraped.length;

  // 3-6. Extract → validate/score → sync (bounded concurrency) ---------------
  await mapPool(scraped, config.scrape.concurrency, async (result) => {
    const { restaurant } = result;
    try {
      // Extract with Claude.
      const raw = await extractDeals(result);

      // Validate + score, drop expired / low-score / duplicates.
      const seen = new Set<string>();
      const processed: ProcessedDeal[] = [];
      for (const rawDeal of raw) {
        const clean = validateDeal(rawDeal);
        if (!clean || isExpired(clean)) continue;
        const score = scoreDeal(clean);
        if (score < config.scoring.minScore) continue;
        const contentHash = dealContentHash(restaurant.id, clean);
        if (seen.has(contentHash)) continue; // dedupe within this restaurant
        seen.add(contentHash);
        processed.push({
          ...clean,
          restaurantId: restaurant.id,
          sourceUrl: result.sourceUrl,
          contentHash,
          score,
        });
      }
      stats.dealsFound += processed.length;

      // Two-way sync into Supabase.
      const counts = await syncRestaurantDeals(restaurant.id, processed);
      stats.dealsInserted += counts.inserted;
      stats.dealsUpdated += counts.updated;
      stats.dealsRemoved += counts.removed;
      await markScraped(restaurant.id);

      console.log(
        `[pipeline] ${restaurant.name}: ${processed.length} deal(s) ` +
          `(+${counts.inserted} ~${counts.updated} -${counts.removed})`,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const stage = message.includes('deals') || message.includes('restaurants') ? 'sync' : 'extract';
      errors.push({ restaurantId: restaurant.id, stage, message });
      console.warn(`[pipeline] ${restaurant.name} error (${stage}): ${message}`);
    }
  });

  // 7. Report ----------------------------------------------------------------
  for (const e of errors) await recordError(runId, e);
  const status = errors.length === 0 ? 'success' : stats.restaurantsScraped > 0 ? 'partial' : 'failed';
  await finishRun(runId, status, stats);
  writeReportFiles(stats, errors);

  console.log(
    `[pipeline] done: status=${status} found=${stats.dealsFound} ` +
      `+${stats.dealsInserted} ~${stats.dealsUpdated} -${stats.dealsRemoved} ` +
      `failed=${stats.restaurantsFailed}`,
  );

  // Non-zero exit if the whole run failed, so CI turns red.
  if (status === 'failed') process.exitCode = 1;
}

main().catch((err) => {
  console.error('[pipeline] fatal:', err);
  process.exitCode = 1;
});
