import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL || '';
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

if (!url || !key) {
  // Don't crash boot on missing env — use a placeholder so the process starts;
  // DB calls will then fail gracefully (routes return 500) until env is set.
  console.warn('[db] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set — DB calls will fail until configured.');
}

// Service-role client. Bypasses RLS. NEVER expose this key to the frontend.
export const db = createClient(url || 'https://placeholder.supabase.co', key || 'placeholder', {
  auth: { persistSession: false, autoRefreshToken: false },
});
