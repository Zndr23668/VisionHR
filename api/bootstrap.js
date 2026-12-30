import postgres from "postgres";
import { readFile } from "node:fs/promises";
import { timingSafeEqual } from "node:crypto";
import path from "node:path";

const ROOT_EMAIL = "superadmin@email.com";
const reply = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});

function serviceKeyHeaders() {
  const secret = process.env.SUPABASE_SECRET_KEY || "";
  const legacy = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (secret.startsWith("sb_secret_")) return { apikey: secret };
  if (legacy.startsWith("eyJ")) return { apikey: legacy, Authorization: "Bearer " + legacy };
  return null;
}

async function createAuthUser(email, password, fullName) {
  const base = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
  const headers = serviceKeyHeaders();
  if (!base || !headers) throw new Error("Server-side Supabase admin credentials are unavailable.");

  const list = await fetch(base + "/auth/v1/admin/users?per_page=1000&page=1", { headers });
  if (!list.ok) throw new Error("Supabase Auth admin access is unavailable.");
  const listed = await list.json();
  const users = Array.isArray(listed) ? listed : (listed.users || []);
  const existing = users.find(user => String(user.email || "").toLowerCase() === email);
  const payload = {
    email,
    password,
    email_confirm: true,
    app_metadata: { role: "superadmin" },
    user_metadata: { full_name: fullName }
  };
  const response = await fetch(
    base + (existing ? "/auth/v1/admin/users/" + encodeURIComponent(existing.id) : "/auth/v1/admin/users"),
    {
      method: existing ? "PUT" : "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    }
  );
  const text = await response.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch {}
  if (!response.ok) throw new Error("Supabase could not create the initial admin account.");
  return data.id || data.user?.id || existing?.id || null;
}

export default {
  async fetch(request) {
    if (request.method !== "GET" && request.method !== "POST") {
      return reply(405, { ok: false, error: "Method not allowed." });
    }
    const connectionString = process.env.POSTGRES_URL || process.env.POSTGRES_URL_NON_POOLING || "";
    const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
    if (!connectionString || !supabaseUrl) {
      return reply(503, { ok: false, error: "The VisionHR database connection is not configured." });
    }

    let sql;
    try {
      sql = postgres(connectionString, {
        max: 1, idle_timeout: 5, connect_timeout: 15, prepare: false, ssl: "require"
      });
      const check = await sql.unsafe("SELECT to_regclass('public.admin_users') AS table_name");

      if (request.method === "GET") {
        if (!check[0]?.table_name) {
          return reply(200, { ok: true, setupRequired: true, initialized: false, email: ROOT_EMAIL });
        }
        const root = await sql.unsafe(
          "SELECT id FROM public.admin_users WHERE lower(email) = $1 AND role = 'superadmin' AND status = 'active' LIMIT 1",
          [ROOT_EMAIL]
        );
        return reply(200, {
          ok: true, setupRequired: root.length === 0, initialized: root.length > 0, email: ROOT_EMAIL
        });
      }

      const body = await request.json();
      const expected = process.env.VISIONHR_BOOTSTRAP_TOKEN || "";
      const suppliedBytes = Buffer.from(String(body.setupCode || ""));
      const expectedBytes = Buffer.from(expected);
      if (!expected || suppliedBytes.length !== expectedBytes.length ||
          !timingSafeEqual(suppliedBytes, expectedBytes)) {
        return reply(403, { ok: false, error: "The one-time setup code is invalid." });
      }
      if (String(body.email || "").trim().toLowerCase() !== ROOT_EMAIL) {
        return reply(400, { ok: false, error: "The initial account must use " + ROOT_EMAIL + "." });
      }
      const fullName = String(body.fullName || "VisionHR Superadmin").trim().slice(0, 120);
      const password = String(body.password || "");
      if (password.length < 12) {
        return reply(400, { ok: false, error: "Choose a password with at least 12 characters." });
      }

      const migrationPath = path.join(process.cwd(), "supabase", "migrations", "20261215000000_visionhr_admin_cms.sql");
      const migrationSql = await readFile(migrationPath, "utf8");
      await sql.unsafe(migrationSql);

      const root = await sql.unsafe(
        "SELECT id FROM public.admin_users WHERE lower(email) = $1 AND role = 'superadmin' AND status = 'active' LIMIT 1",
        [ROOT_EMAIL]
      );
      if (root.length) return reply(409, { ok: false, error: "Initial setup is already complete. Sign in instead." });

      const count = await sql.unsafe("SELECT count(*)::int AS total FROM public.admin_users");
      if ((count[0]?.total || 0) > 0) {
        return reply(409, { ok: false, error: "A staff profile already exists. First-admin setup is locked." });
      }

      const id = await createAuthUser(ROOT_EMAIL, password, fullName);
      if (!id) throw new Error("Supabase did not return an Auth user ID.");

      await sql.unsafe(
        "INSERT INTO public.admin_users (id, email, full_name, role, status, must_change_password) VALUES ($1, $2, $3, 'superadmin', 'active', false) ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, full_name = EXCLUDED.full_name, role = 'superadmin', status = 'active', must_change_password = false, updated_at = now()",
        [id, ROOT_EMAIL, fullName]
      );
      await sql.unsafe(
        "INSERT INTO public.admin_audit_log (actor_id, actor_email, action, entity_type, entity_id, details) VALUES ($1, $2, 'bootstrap_superadmin', 'admin_user', $1, '{\"source\":\"first_run_setup\"}'::jsonb)",
        [id, ROOT_EMAIL]
      );
      return reply(200, { ok: true, initialized: true, email: ROOT_EMAIL, userId: id });
    } catch (error) {
      console.error("VisionHR bootstrap error:", error?.message || "unknown error");
      return reply(503, {
        ok: false,
        error: "First-time setup could not be completed. Review the Vercel function logs for details."
      });
    } finally {
      if (sql) await sql.end({ timeout: 2 }).catch(() => {});
    }
  }
};