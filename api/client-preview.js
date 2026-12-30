const reply = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});

function config() {
  return {
    url: (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, ""),
    publicKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY || ""
  };
}

function privilegedHeaders() {
  const secret = process.env.SUPABASE_SECRET_KEY || "";
  const legacy = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (secret.startsWith("sb_secret_")) return { apikey: secret, "Content-Type": "application/json" };
  if (legacy.startsWith("eyJ")) {
    return { apikey: legacy, Authorization: "Bearer " + legacy, "Content-Type": "application/json" };
  }
  throw new Error("Server-side Supabase admin key is missing.");
}

async function privilegedFetch(pathName, method = "GET", payload, extraHeaders = {}) {
  const cfg = config();
  const response = await fetch(cfg.url + pathName, {
    method,
    headers: { ...privilegedHeaders(), ...(extraHeaders || {}) },
    body: payload === undefined ? undefined : JSON.stringify(payload)
  });
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch {}
  if (!response.ok) {
    const message = data?.message || data?.msg || data?.error_description || "Supabase rejected the preview request.";
    throw new Error(message);
  }
  return data;
}

async function identifySuperadmin(request) {
  const cfg = config();
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!cfg.url || !cfg.publicKey || !token) return { status: 401, error: "Sign in with your superadmin account first." };

  const authResponse = await fetch(cfg.url + "/auth/v1/user", {
    headers: { apikey: cfg.publicKey, Authorization: "Bearer " + token }
  });
  if (!authResponse.ok) return { status: 401, error: "Your superadmin session is invalid or expired. Sign in again." };
  const user = await authResponse.json();

  const rows = await privilegedFetch(
    "/rest/v1/admin_users?select=id,email,full_name,role,status,must_change_password,is_preview&id=eq." + encodeURIComponent(user.id) + "&limit=1"
  );
  const profile = Array.isArray(rows) ? rows[0] : null;
  if (!profile || profile.role !== "superadmin" || profile.status !== "active") {
    return { status: 403, error: "Only an active superadmin can start a client preview." };
  }
  return { user, profile };
}

async function getOrCreatePreviewUser() {
  const existing = await privilegedFetch(
    "/rest/v1/admin_users?select=id,email,full_name,role,status,is_preview&is_preview=eq.true&limit=2"
  );
  if (Array.isArray(existing) && existing.length > 0) {
    if (existing.length > 1) throw new Error("More than one preview account exists. Ask an administrator to review the client preview setup.");
    const account = existing[0];
    // Reassert the least-privilege client identity every time preview starts.
    await privilegedFetch("/auth/v1/admin/users/" + encodeURIComponent(account.id), "PUT", {
      app_metadata: { role: "client" }
    });
    await privilegedFetch("/rest/v1/admin_users?id=eq." + encodeURIComponent(account.id), "PATCH", {
      role: "client",
      status: "active",
      must_change_password: false,
      crm_access: false,
      is_preview: true
    }, { Prefer: "return=minimal" });
    return { ...account, role: "client", status: "active", is_preview: true };
  }

  const email = "client-preview@visionhr-demo.invalid";
  const password = crypto.randomUUID() + "Aa9!";
  const created = await privilegedFetch("/auth/v1/admin/users", "POST", {
    email,
    password,
    email_confirm: true,
    app_metadata: { role: "client" },
    user_metadata: { full_name: "VisionHR Client Preview" }
  });
  const id = created?.id || created?.user?.id;
  if (!id) throw new Error("Supabase did not return the client preview user ID.");

  await privilegedFetch("/rest/v1/admin_users?on_conflict=id", "POST", {
    id,
    email,
    full_name: "VisionHR Client Preview",
    role: "client",
    status: "active",
    must_change_password: false,
    crm_access: false,
    is_preview: true
  }, { Prefer: "resolution=merge-duplicates,return=minimal" });

  const saved = await privilegedFetch(
    "/rest/v1/admin_users?select=id,email,full_name,role,status,is_preview&id=eq." + encodeURIComponent(id) + "&limit=1"
  );
  if (!Array.isArray(saved) || !saved[0]) throw new Error("The client preview profile could not be created.");
  return saved[0];
}


async function seedDemoWorkspace(preview, client) {
  if (!client.is_demo) return;

  const existingRequests = await privilegedFetch(
    "/rest/v1/hr_client_requests?select=id&client_id=eq." + encodeURIComponent(client.id) + "&limit=1"
  );
  if (!Array.isArray(existingRequests) || existingRequests.length === 0) {
    const created = await privilegedFetch("/rest/v1/hr_client_requests", "POST", [
      {
        client_id: client.id,
        request_type: "new_hire",
        subject: "DEMO · New hire onboarding for Jordan Lee",
        description: "Example client request: please coordinate the onboarding checklist, required forms, orientation and first-day details for a new team member.",
        priority: "normal",
        status: "in_progress",
        employee_name: "Jordan Lee",
        employee_email: "jordan.lee@example.com",
        payload: { department: "Operations", job_title: "Operations Associate", work_location: "New York" },
        submitted_by: preview.id,
        assigned_to: null
      },
      {
        client_id: client.id,
        request_type: "payroll",
        subject: "DEMO · Review payroll input changes",
        description: "Example client request: confirm the next payroll inputs and review the timekeeping changes before the cutoff date.",
        priority: "high",
        status: "received",
        employee_name: "Jamie Rivera",
        employee_email: "jamie.rivera@example.com",
        payload: { department: "People", requested_action: "Review next payroll input file" },
        submitted_by: preview.id,
        assigned_to: null
      }
    ], { Prefer: "return=representation" });

    const requestRows = Array.isArray(created) ? created : [];
    if (requestRows.length) {
      await privilegedFetch("/rest/v1/hr_client_request_messages", "POST",
        requestRows.map(row => ({
          request_id: row.id,
          sender_id: preview.id,
          sender_name: "Demo Client Contact",
          body: row.description
        })),
        { Prefer: "return=minimal" }
      );
    }
  }

  const existingTickets = await privilegedFetch(
    "/rest/v1/hr_support_tickets?select=id&client_id=eq." + encodeURIComponent(client.id) + "&limit=1"
  );
  if (!Array.isArray(existingTickets) || existingTickets.length === 0) {
    const ticket = await privilegedFetch("/rest/v1/hr_support_tickets", "POST", {
      client_id: client.id,
      subject: "DEMO · Question about payroll cutoff",
      category: "payroll_benefits",
      priority: "normal",
      status: "open",
      created_by: preview.id,
      assigned_to: null
    }, { Prefer: "return=representation" });
    const ticketRow = Array.isArray(ticket) ? ticket[0] : null;
    if (ticketRow?.id) {
      await privilegedFetch("/rest/v1/hr_support_messages", "POST", {
        ticket_id: ticketRow.id,
        sender_id: preview.id,
        sender_name: "Demo Client Contact",
        body: "This is a sample support conversation. Please confirm the payroll input deadline for the next cycle.",
        attachment_path: "",
        is_internal: false
      }, { Prefer: "return=minimal" });
    }
  }
}

async function audit(actor, action, clientId, details = {}) {
  try {
    await privilegedFetch("/rest/v1/admin_audit_log", "POST", {
      actor_id: actor.user.id,
      actor_email: actor.user.email || actor.profile.email,
      action,
      entity_type: "hr_client",
      entity_id: String(clientId || ""),
      details: { ...details, source_app: "client_portal_preview" }
    }, { Prefer: "return=minimal" });
  } catch (error) {
    console.error("Client preview audit failed:", error?.message || "unknown error");
  }
}

export default {
  async fetch(request) {
    if (!["GET", "POST"].includes(request.method)) return reply(405, { ok: false, error: "Method not allowed." });
    try {
      const actor = await identifySuperadmin(request);
      if (actor.error) return reply(actor.status, { ok: false, error: actor.error });

      // Browser-side RLS must not prevent an authorized superadmin from
      // loading the organization selector. The bearer token is verified above.
      if (request.method === "GET") {
        const clients = await privilegedFetch(
          "/rest/v1/hr_clients?select=id,legal_name,display_name,status,service_plan,is_demo&status=neq.offboarded&order=is_demo.desc,display_name.asc"
        );
        return reply(200, {
          ok: true,
          profile: actor.profile,
          clients: Array.isArray(clients) ? clients : []
        });
      }

      const body = await request.json();
      const clientId = String(body.client_id || "");
      if (!/^[0-9a-f-]{36}$/i.test(clientId)) return reply(400, { ok: false, error: "Select a valid client organization." });

      const clients = await privilegedFetch(
        "/rest/v1/hr_clients?select=id,legal_name,display_name,status,is_demo&id=eq." +
        encodeURIComponent(clientId) + "&status=neq.offboarded&limit=1"
      );
      const client = Array.isArray(clients) ? clients[0] : null;
      if (!client) return reply(404, { ok: false, error: "The selected client organization was not found or has been offboarded." });

      const preview = await getOrCreatePreviewUser();

      const oldLinks = await privilegedFetch(
        "/rest/v1/hr_client_portal_users?select=client_id&user_id=eq." + encodeURIComponent(preview.id),
        "GET"
      );
      await privilegedFetch("/rest/v1/hr_client_portal_users?user_id=eq." + encodeURIComponent(preview.id), "DELETE");

      const oldClientIds = [...new Set((Array.isArray(oldLinks) ? oldLinks : []).map(row => row.client_id).filter(id => id && id !== clientId))];
      for (const oldClientId of oldClientIds) {
        const remaining = await privilegedFetch(
          "/rest/v1/hr_client_portal_users?select=id&client_id=eq." +
          encodeURIComponent(oldClientId) + "&status=eq.active&limit=1"
        );
        if (!Array.isArray(remaining) || remaining.length === 0) {
          await privilegedFetch("/rest/v1/hr_clients?id=eq." + encodeURIComponent(oldClientId), "PATCH", {
            portal_enabled: false,
            updated_at: new Date().toISOString()
          }, { Prefer: "return=minimal" });
        }
      }

      await privilegedFetch("/rest/v1/hr_client_portal_users?on_conflict=client_id,user_id", "POST", {
        client_id: clientId,
        user_id: preview.id,
        contact_name: "VisionHR Client Preview",
        email: preview.email,
        contact_title: "Client preview user",
        is_primary: false,
        status: "active",
        created_by: actor.user.id
      }, { Prefer: "resolution=merge-duplicates,return=minimal" });

      await privilegedFetch("/rest/v1/hr_clients?id=eq." + encodeURIComponent(clientId), "PATCH", {
        portal_enabled: true,
        updated_by: actor.user.id,
        updated_at: new Date().toISOString()
      }, { Prefer: "return=minimal" });

      await seedDemoWorkspace(preview, client);

      const link = await privilegedFetch("/auth/v1/admin/generate_link", "POST", {
        type: "magiclink",
        email: preview.email
      });

      const tokenHash = link?.properties?.hashed_token || link?.hashed_token;
      if (!tokenHash) throw new Error("Supabase did not return a one-time client preview token.");

      await audit(actor, "start_client_portal_preview", clientId, {
        client_name: client.display_name || client.legal_name,
        preview_user_id: preview.id
      });

      return reply(200, {
        ok: true,
        token_hash: tokenHash,
        verification_type: "magiclink",
        client: { id: client.id, name: client.display_name || client.legal_name }
      });
    } catch (error) {
      console.error("VisionHR client preview error:", error?.message || "unknown error");
      return reply(500, { ok: false, error: error?.message || "Client preview could not be started." });
    }
  }
};
