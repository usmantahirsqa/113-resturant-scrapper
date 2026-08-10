/**
 * Supabase client (service-role). Server-side only — this key bypasses RLS,
 * so it must never reach a browser.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { config } from '../config/env';

export const supabase: SupabaseClient = createClient(
  config.supabase.url,
  config.supabase.serviceRoleKey,
  {
    auth: { persistSession: false },
  },
);
