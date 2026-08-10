/**
 * Central, validated configuration. Everything reads env vars from here so the
 * rest of the code never touches process.env directly.
 */
import 'dotenv/config';

function required(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === '') {
    throw new Error(
      `Missing required environment variable: ${name}. ` +
        `Copy .env.example to .env and fill it in (see README).`,
    );
  }
  return value;
}

function optionalNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function optionalBool(name: string, fallback: boolean): boolean {
  const raw = process.env[name]?.toLowerCase();
  if (raw === undefined) return fallback;
  return raw === 'true' || raw === '1' || raw === 'yes';
}

// CLI flags override env where it makes sense.
const argv = process.argv.slice(2);
const dryRunFlag = argv.includes('--dry-run');

export const config = {
  anthropic: {
    apiKey: required('ANTHROPIC_API_KEY'),
    model: process.env.ANTHROPIC_MODEL ?? 'claude-opus-4-8',
  },
  supabase: {
    url: required('SUPABASE_URL'),
    serviceRoleKey: required('SUPABASE_SERVICE_ROLE_KEY'),
  },
  scrape: {
    concurrency: optionalNumber('SCRAPE_CONCURRENCY', 5),
    timeoutMs: optionalNumber('SCRAPE_TIMEOUT_MS', 30_000),
  },
  scoring: {
    minScore: optionalNumber('MIN_DEAL_SCORE', 40),
  },
  dryRun: dryRunFlag || optionalBool('DRY_RUN', false),
} as const;

export type AppConfig = typeof config;
