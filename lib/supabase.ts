import { createClient, SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabasePublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

export const supabaseBrowser: SupabaseClient = createClient(
    supabaseUrl,
    supabasePublishableKey
);

export function getServiceSupabase(): SupabaseClient {
    const secretKey = process.env.SUPABASE_SECRET_KEY;
    if (!secretKey) {
        throw new Error('Missing SUPABASE_SECRET_KEY on server');
    }
    return createClient(supabaseUrl, secretKey, {
        auth: { persistSession: false, autoRefreshToken: false },
    });
}