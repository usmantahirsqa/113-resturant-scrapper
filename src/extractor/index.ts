/**
 * Claude AI deal extractor.
 *
 * Takes the cleaned page text from the scraper and asks Claude to return a
 * structured list of deals. We use Structured Outputs (Zod schema) so the model
 * is constrained to valid JSON — no brittle string parsing.
 *
 * Model + SDK usage follow the current Anthropic guidance:
 *   - default model: claude-opus-4-8 (overridable via ANTHROPIC_MODEL)
 *   - adaptive thinking for a moderately complex extraction task
 *   - messages.parse() + zodOutputFormat() for guaranteed-shape output
 */
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { config } from '../config/env';
import type { ExtractedDeal, ScrapeResult } from '../types';

const anthropic = new Anthropic({ apiKey: config.anthropic.apiKey });

// The shape Claude must return. Optional fields are nullable (not omitted) so
// the JSON schema stays strict. The SDK strips unsupported constraints for us.
const DealSchema = z.object({
  title: z.string().describe('Short name of the deal, e.g. "2-for-1 Pizza Tuesdays".'),
  description: z.string().nullable().describe('One or two sentences describing the offer.'),
  dealType: z
    .enum(['discount', 'bogo', 'combo', 'happy_hour', 'fixed_price', 'free_item', 'loyalty', 'other'])
    .describe('Best-fitting category for the deal.'),
  price: z.number().nullable().describe('Deal price in local currency, or null if not stated.'),
  originalPrice: z.number().nullable().describe('Pre-discount price, or null.'),
  discountPercent: z.number().nullable().describe('Percent off (0-100), or null.'),
  daysOfWeek: z
    .array(z.enum(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']))
    .describe('Days the deal applies to. Empty array if it applies every day / unspecified.'),
  validFrom: z.string().nullable().describe('Start date as YYYY-MM-DD, or null if not stated.'),
  validUntil: z.string().nullable().describe('End date as YYYY-MM-DD, or null if not stated.'),
  terms: z.string().nullable().describe('Notable conditions/fine print, or null.'),
});

const ExtractionSchema = z.object({
  deals: z.array(DealSchema).describe('All distinct deals found in the text. Empty if none.'),
});

const SYSTEM_PROMPT = `You extract restaurant promotions from website text.
Only include genuine, currently-advertised deals (discounts, combos, BOGO,
happy hours, fixed-price menus, free items, loyalty perks). Ignore navigation,
generic menu prices with no promotion, cookie banners, and boilerplate.
If the text contains no real deals, return an empty "deals" array.
Never invent details: if a field is not stated in the text, use null (or an
empty array for daysOfWeek). Dates must be YYYY-MM-DD.`;

/**
 * Extract deals from one scraped page.
 * Returns [] on a successful "no deals" result; throws on API failure so the
 * caller can record it as an extract-stage error.
 */
export async function extractDeals(result: ScrapeResult): Promise<ExtractedDeal[]> {
  if (!result.text.trim()) return [];

  const response = await anthropic.messages.parse({
    model: config.anthropic.model,
    max_tokens: 8_000,
    thinking: { type: 'adaptive' },
    system: SYSTEM_PROMPT,
    output_config: {
      effort: 'medium',
      format: zodOutputFormat(ExtractionSchema),
    },
    messages: [
      {
        role: 'user',
        content:
          `Restaurant: ${result.restaurant.name}\n` +
          `Source: ${result.sourceUrl}\n\n` +
          `--- PAGE TEXT ---\n${result.text}`,
      },
    ],
  });

  const parsed = response.parsed_output;
  return parsed ? parsed.deals : [];
}
