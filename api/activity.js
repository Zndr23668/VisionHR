import { authenticateVisionHrRequest, jsonReply } from "./_lib/auth.js";
import { handleAnalyticsRequest } from "./_lib/analytics.js";

function supabaseConfig() {
  const url = String(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "");
  return { url, key };
}

async function supabaseFetch(path, method, payload, prefer) {
  const { url, key } = supabaseConfig();
  if (!url || !key) throw new Error("Activity logging is not configured.");
  const headers = { apikey: key, "Content-Type": "application/json" };
  if (key.startsWith("eyJ")) headers.Authorization = "Bearer " + key;
  if (prefer) headers.Prefer = prefer;
  const response = await fetch(url + path, {
    method,
    headers,
    body: payload === undefined ? undefined : JSON.stringify(payload),
    cache: "no-store"
  });
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch {}
  if (!response.ok) throw new Error(data?.message || "Activity log could not be saved.");
  return data;
}

function requestContext(request) {
  const forwarded = request.headers.get("x-forwarded-for") || "";
  const ip = forwarded.split(",")[0].trim() ||
    request.headers.get("x-real-ip") ||
    request.headers.get("x-vercel-forwarded-for") ||
    "";
  return {
    ip_address: ip.slice(0, 80),
    user_agent: (request.headers.get("user-agent") || "").slice(0, 500),
    country: (request.headers.get("x-vercel-ip-country") || "").slice(0, 8),
    city: (request.headers.get("x-vercel-ip-city") || "").slice(0, 120)
  };
}

export default {
  async fetch(request) {
    const requestUrl = new URL(request.url);
    const cronSecret = process.env.CRON_SECRET || "";
    if (requestUrl.searchParams.get("module") === "analytics" || (cronSecret && request.headers.get("authorization") === "Bearer " + cronSecret)) {
      return handleAnalyticsRequest(request);
    }
    if (!["GET", "POST"].includes(request.method)) {
      return jsonReply(405, { ok: false, error: "Method not allowed." });
    }
    try {
      const auth = await authenticateVisionHrRequest(request);
      if (!auth.actor) return auth.response;
      const { user, profile } = auth.actor;

      if (request.method === "GET") {
        if (profile.role !== "superadmin") {
          return jsonReply(403, { ok: false, error: "Only the superadmin can view the activity log." });
        }
        const url = new URL(request.url);
        const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit") || 250)));
        const query = new URLSearchParams({
          select: "id,actor_id,actor_email,action,entity_type,entity_id,details,created_at",
          order: "created_at.desc",
          limit: String(limit)
        });
        const action = url.searchParams.get("action");
        if (action) query.set("action", "eq." + action.slice(0, 64));
        const rows = await supabaseFetch("/rest/v1/admin_audit_log?" + query.toString(), "GET");
        return jsonReply(200, { ok: true, activities: rows || [] });
      }

      const body = await request.json();
      const action = String(body.action || "").trim().slice(0, 64);
      if (!/^[a-z][a-z0-9_]{1,63}$/.test(action)) {
        return jsonReply(400, { ok: false, error: "A valid activity action is required." });
      }
      const entityType = String(body.entity_type || "session").slice(0, 80);
      const entityId = String(body.entity_id || "").slice(0, 180);
      const details = body.details && typeof body.details === "object" && !Array.isArray(body.details)
        ? body.details : {};
      const serialized = JSON.stringify(details);
      if (serialized.length > 5000) {
        return jsonReply(400, { ok: false, error: "Activity details are too large." });
      }

      const record = {
        actor_id: user.id,
        actor_email: user.email || profile.email || "",
        action,
        entity_type: entityType,
        entity_id: entityId,
        details: {
          ...details,
          source_app: String(body.source_app || "admin").slice(0, 40),
          request: requestContext(request)
        }
      };
      await supabaseFetch("/rest/v1/admin_audit_log", "POST", record, "return=minimal");
      return jsonReply(201, { ok: true });
    } catch (error) {
      console.error("VisionHR activity API error:", error?.message || "unknown error");
      return jsonReply(503, { ok: false, error: "Activity could not be recorded." });
    }
  }
};
