// This key is designed for browser use. Access to database tables still needs
// the right Row Level Security policies in Supabase.
const SUPABASE_URL = "https://zzuhxgovzfpysxhpzukg.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_QYPxumnMy8iJ9GjOtNUF-g_THTYDnGh";

if (window.supabase && window.supabase.createClient) {
  window.sheetSoftSupabase = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    }
  );
} else {
  window.sheetSoftSupabaseError = "The Supabase client library did not load.";
}
