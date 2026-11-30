import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';

export const isSupabaseConfigured =
  supabaseUrl.startsWith('https://') &&
  supabaseUrl.includes('.supabase.co') &&
  supabaseAnonKey.length > 20 &&
  !supabaseUrl.includes('your-project-ref') &&
  !supabaseAnonKey.includes('your-supabase-anon-key');

export const supabaseConfigStatus = {
  hasUrl: Boolean(supabaseUrl && !supabaseUrl.includes('your-project-ref')),
  hasAnonKey: Boolean(supabaseAnonKey && !supabaseAnonKey.includes('your-supabase-anon-key')),
  url: supabaseUrl,
};

// Safely initialize client with placeholder fallback only to avoid module-load crash before Setup screen renders.
// Protected routes & App guard strictly require `isSupabaseConfigured === true`.
export const supabase: SupabaseClient = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  },
);
