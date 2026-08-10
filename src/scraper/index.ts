/**
 * Playwright scraper.
 *
 * For each restaurant we open a headless Chromium page, wait for it to settle,
 * and capture the visible text (innerText) of the body. We deliberately return
 * *text*, not raw HTML — it is far smaller (cheaper for Claude) and strips
 * scripts/markup while keeping the human-readable deal copy.
 *
 * Sites that need a "Deals"/"Offers" sub-page can be handled by pointing the
 * restaurant `url` straight at that page, or by extending scrapeOne() to click
 * through (see the TODO below).
 */
import { chromium, type Browser } from 'playwright';
import { config } from '../config/env';
import type { Restaurant, ScrapeResult } from '../types';

/** Collapse whitespace and cap length so we never blow the token budget. */
function cleanText(raw: string, maxChars = 20_000): string {
  const collapsed = raw.replace(/[ \t ]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  return collapsed.length > maxChars ? collapsed.slice(0, maxChars) : collapsed;
}

async function scrapeOne(browser: Browser, restaurant: Restaurant): Promise<ScrapeResult> {
  const page = await browser.newPage({
    userAgent:
      'Mozilla/5.0 (compatible; RestaurantDealsBot/0.1; +https://example.com/bot)',
  });
  try {
    await page.goto(restaurant.url, {
      waitUntil: 'domcontentloaded',
      timeout: config.scrape.timeoutMs,
    });
    // Give client-rendered content a moment; ignore if it never goes idle.
    await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});

    // TODO: for sites where deals live on a separate page, click through here,
    // e.g. await page.getByRole('link', { name: /deals|offers|specials/i }).first().click();

    const bodyText = await page.evaluate(() => document.body?.innerText ?? '');
    return {
      restaurant,
      text: cleanText(bodyText),
      sourceUrl: page.url(),
    };
  } finally {
    await page.close();
  }
}

/**
 * Scrape many restaurants with a bounded concurrency pool.
 * Failures are surfaced per-restaurant via the onError callback rather than
 * aborting the whole batch.
 */
export async function scrapeAll(
  restaurants: Restaurant[],
  onError: (restaurant: Restaurant, message: string) => void,
): Promise<ScrapeResult[]> {
  const browser = await chromium.launch({ headless: true });
  const results: ScrapeResult[] = [];
  const queue = [...restaurants];

  async function worker(): Promise<void> {
    for (;;) {
      const restaurant = queue.shift();
      if (!restaurant) return;
      try {
        results.push(await scrapeOne(browser, restaurant));
      } catch (err) {
        onError(restaurant, err instanceof Error ? err.message : String(err));
      }
    }
  }

  try {
    const workers = Array.from({ length: config.scrape.concurrency }, () => worker());
    await Promise.all(workers);
  } finally {
    await browser.close();
  }
  return results;
}
