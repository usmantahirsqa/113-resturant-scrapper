/**
 * Run bookkeeping + report generation.
 *
 * - createRun/finishRun/recordError write to the scrape_runs / scrape_errors
 *   tables so every execution is auditable in Supabase.
 * - writeReportFiles() drops a human-readable Markdown summary and a JSON blob
 *   into ./reports for CI artifacts and quick local review.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { supabase } from '../db/client';
import { config } from '../config/env';
import type { PipelineError, RunStats } from '../types';

export type RunTrigger = 'manual' | 'schedule';
export type RunStatus = 'running' | 'success' | 'partial' | 'failed';

export function emptyStats(): RunStats {
  return {
    restaurantsTotal: 0,
    restaurantsScraped: 0,
    restaurantsFailed: 0,
    dealsFound: 0,
    dealsInserted: 0,
    dealsUpdated: 0,
    dealsRemoved: 0,
  };
}

/** Insert a 'running' scrape_runs row and return its id (null in dry-run). */
export async function createRun(trigger: RunTrigger): Promise<string | null> {
  if (config.dryRun) return null;
  const { data, error } = await supabase
    .from('scrape_runs')
    .insert({ trigger, status: 'running' })
    .select('id')
    .single();
  if (error) throw new Error(`createRun failed: ${error.message}`);
  return data.id as string;
}

export async function finishRun(
  runId: string | null,
  status: RunStatus,
  stats: RunStats,
): Promise<void> {
  if (config.dryRun || !runId) return;
  await supabase
    .from('scrape_runs')
    .update({
      status,
      finished_at: new Date().toISOString(),
      restaurants_total: stats.restaurantsTotal,
      restaurants_scraped: stats.restaurantsScraped,
      restaurants_failed: stats.restaurantsFailed,
      deals_found: stats.dealsFound,
      deals_inserted: stats.dealsInserted,
      deals_updated: stats.dealsUpdated,
      deals_removed: stats.dealsRemoved,
    })
    .eq('id', runId);
}

export async function recordError(runId: string | null, err: PipelineError): Promise<void> {
  if (config.dryRun || !runId) return;
  await supabase.from('scrape_errors').insert({
    run_id: runId,
    restaurant_id: err.restaurantId,
    stage: err.stage,
    message: err.message.slice(0, 1000),
  });
}

/** Write ./reports/latest.md and ./reports/latest.json (always, even dry-run). */
export function writeReportFiles(stats: RunStats, errors: PipelineError[]): void {
  mkdirSync('reports', { recursive: true });
  const stamp = new Date().toISOString();

  const md = [
    `# Scrape report — ${stamp}`,
    '',
    config.dryRun ? '> **DRY RUN** — no changes were written to Supabase.\n' : '',
    '## Totals',
    '',
    `| Metric | Count |`,
    `| --- | ---: |`,
    `| Restaurants total | ${stats.restaurantsTotal} |`,
    `| Restaurants scraped | ${stats.restaurantsScraped} |`,
    `| Restaurants failed | ${stats.restaurantsFailed} |`,
    `| Deals found | ${stats.dealsFound} |`,
    `| Deals inserted | ${stats.dealsInserted} |`,
    `| Deals updated | ${stats.dealsUpdated} |`,
    `| Deals removed | ${stats.dealsRemoved} |`,
    '',
    '## Errors',
    '',
    errors.length === 0
      ? '_None 🎉_'
      : errors.map((e) => `- **${e.stage}** (${e.restaurantId ?? 'n/a'}): ${e.message}`).join('\n'),
    '',
  ].join('\n');

  writeFileSync('reports/latest.md', md, 'utf8');
  writeFileSync('reports/latest.json', JSON.stringify({ stamp, stats, errors }, null, 2), 'utf8');
}
