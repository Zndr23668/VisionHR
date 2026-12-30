function reply(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function supabaseConfig() {
  return {
    url: String(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, ""),
    publicKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY || "",
    secretKey: process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || ""
  };
}

export async function authenticateVisionHrRequest(request) {
  const config = supabaseConfig();
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!config.url || !config.publicKey || !config.secretKey || !token) {
    return { response: reply(401, { ok: false, error: "Sign in with an active VisionHR account." }) };
  }

  const authResponse = await fetch(config.url + "/auth/v1/user", {
    headers: { apikey: config.publicKey, Authorization: "Bearer " + token },
    cache: "no-store"
  });
  if (!authResponse.ok) {
    return { response: reply(401, { ok: false, error: "Your session is invalid or expired. Sign in again." }) };
  }
  const user = await authResponse.json();
  const query = new URLSearchParams({
    select: "id,email,full_name,role,status,crm_access",
    id: "eq." + user.id,
    limit: "1"
  });
  const profileResponse = await fetch(config.url + "/rest/v1/admin_users?" + query.toString(), {
    headers: {
      apikey: config.secretKey,
      "Content-Type": "application/json"
    },
    cache: "no-store"
  });
  if (!profileResponse.ok) {
    return { response: reply(503, { ok: false, error: "VisionHR access could not be verified." }) };
  }
  const profiles = await profileResponse.json();
  const profile = Array.isArray(profiles) ? profiles[0] : null;
  if (!profile || profile.status !== "active") {
    return { response: reply(403, { ok: false, error: "This account does not have active VisionHR access." }) };
  }
  return { actor: { user, profile } };
}

export function jsonReply(status, body) {
  return reply(status, body);
}

export function isContentManager(role) {
  return ["superadmin", "admin", "maintainer", "editor"].includes(role);
}

export function isMediaManager(role) {
  return ["superadmin", "admin", "maintainer", "editor"].includes(role);
}
