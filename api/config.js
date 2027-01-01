export default {
  async fetch() {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "").replace(/\/$/, "");
    const publishableKey =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      "";
    if (!url || !publishableKey) {
      return Response.json({ ok: false, error: "Supabase public configuration is missing." }, {
        status: 503, headers: { "Cache-Control": "no-store" }
      });
    }
    return Response.json({
      ok: true,
      url,
      publishableKey,
      loginMode: "email_password",
      selfSignup: false,
      emailDelivery: false,
      passwordResetMode: "manual_admin_reset"
    }, { headers: { "Cache-Control": "no-store" } });
  }
};