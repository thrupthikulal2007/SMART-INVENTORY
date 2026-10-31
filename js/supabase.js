
(function () {
  const keyIsValid =
    /^(?:[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|sb_publishable_[A-Za-z0-9_-]+)$/
      .test(SUPABASE_ANON_KEY);

  if (!/^https:\/\/[^/]+\.supabase\.co$/.test(SUPABASE_URL) || !keyIsValid) {
    window.storeWiseSupabaseError =
      "Set the Supabase project URL and anon/publishable key in js/config.js.";
    console.error(window.storeWiseSupabaseError);
    return;
  }

  if (!window.supabase?.createClient) {
    window.storeWiseSupabaseError =
      "The Supabase client library did not load. Check your internet connection and reload.";
    console.error(window.storeWiseSupabaseError);
    return;
  }

  window.storeWiseSupabase =
    window.supabase.createClient(
      SUPABASE_URL,
      SUPABASE_ANON_KEY,
      {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      }
    );
})();
