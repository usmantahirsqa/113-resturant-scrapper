// Supabase Edge Function: get-deals
// Public read API over the deals table (Deno runtime).
//
// Deploy:  supabase functions deploy get-deals
// Invoke:  GET /functions/v1/get-deals?minScore=50&limit=20&restaurant=<uuid>
//
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are injected automatically by the
// Supabase platform — you don't set them yourself.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, content-type',
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const url = new URL(req.url);
    const minScore = Number(url.searchParams.get('minScore') ?? '0');
    const limit = Math.min(Number(url.searchParams.get('limit') ?? '50'), 200);
    const restaurantId = url.searchParams.get('restaurant');

    let query = supabase
      .from('deals')
      .select('id, restaurant_id, title, description, deal_type, price, discount_percent, valid_until, score, source_url')
      .eq('status', 'active')
      .gte('score', Number.isFinite(minScore) ? minScore : 0)
      .order('score', { ascending: false })
      .limit(Number.isFinite(limit) ? limit : 50);

    if (restaurantId) query = query.eq('restaurant_id', restaurantId);

    const { data, error } = await query;
    if (error) throw error;

    return new Response(JSON.stringify({ deals: data }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
