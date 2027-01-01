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

async function privilegedFetch(pathName, method, payload, extraHeaders) {
  const cfg = config();
  const response = await fetch(cfg.url + pathName, {
    method,
    headers: { ...privilegedHeaders(), ...(extraHeaders || {}) },
    body: payload === undefined ? undefined : JSON.stringify(payload)
  });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch {}
  if (!response.ok) {
    const message = data?.message || data?.msg || data?.error_description || "Supabase rejected the request.";
    throw new Error(message);
  }
  return data;
}

async function identifyCaller(request) {
  const cfg = config();
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!cfg.url || !cfg.publicKey || !token) return { status: 401, error: "Sign in is required." };

  const authResponse = await fetch(cfg.url + "/auth/v1/user", {
    headers: { apikey: cfg.publicKey, Authorization: "Bearer " + token }
  });
  if (!authResponse.ok) return { status: 401, error: "Your session is invalid or expired. Sign in again." };
  const user = await authResponse.json();

  const rows = await privilegedFetch(
    "/rest/v1/admin_users?select=id,email,full_name,role,status,must_change_password,crm_access&id=eq." + encodeURIComponent(user.id),
    "GET"
  );
  const profile = Array.isArray(rows) ? rows[0] : null;
  if (!profile || profile.status !== "active") {
    return { status: 403, error: "This account does not have active access." };
  }
  return { user, profile, token };
}

async function audit(request, actor, action, entityType, entityId, details) {
  try {
    const forwarded = request.headers.get("x-forwarded-for") || "";
    const requestDetails = {
      ip_address: (forwarded.split(",")[0].trim() || request.headers.get("x-real-ip") || "").slice(0, 80),
      user_agent: (request.headers.get("user-agent") || "").slice(0, 500),
      country: (request.headers.get("x-vercel-ip-country") || "").slice(0, 8),
      city: (request.headers.get("x-vercel-ip-city") || "").slice(0, 120)
    };
    await privilegedFetch("/rest/v1/admin_audit_log", "POST", {
      actor_id: actor.user.id,
      actor_email: actor.user.email || actor.profile.email,
      action,
      entity_type: entityType,
      entity_id: String(entityId || ""),
      details: { ...(details || {}), source_app: request.headers.get("x-visionhr-app") || "admin", request: requestDetails }
    }, { Prefer: "return=minimal" });
  } catch (error) {
    console.error("VisionHR audit log write failed:", error?.message || "unknown error");
  }
}

async function createAuthUser(email, password, fullName, role) {
  return privilegedFetch("/auth/v1/admin/users", "POST", {
    email,
    password,
    email_confirm: true,
    app_metadata: { role },
    user_metadata: { full_name: fullName }
  });
}

async function updateAuthUser(id, data) {
  return privilegedFetch("/auth/v1/admin/users/" + encodeURIComponent(id), "PUT", data);
}

async function handlePublicPasswordHelp(request) {
  try {
    const body=await request.json();
    const organizationName=String(body.organizationName||"").trim().slice(0,200);
    const email=String(body.email||"").trim().toLowerCase().slice(0,254);
    if(!organizationName||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return reply(400,{ok:false,error:"Enter your registered organization name and a valid email address."});
    const forwarded=request.headers.get("x-forwarded-for")||"";
    const ip=(forwarded.split(",")[0].trim()||request.headers.get("x-real-ip")||"unknown").slice(0,120);
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(ip));
    const ipHash=Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,"0")).join("");
    const since=new Date(Date.now()-15*60*1000).toISOString();
    const recent=await privilegedFetch("/rest/v1/hr_client_password_requests?select=id&request_ip_hash=eq."+ipHash+"&requested_at=gte."+encodeURIComponent(since),"GET");
    const generic="If the details match a registered client account, your request has been sent to the Admin team for review.";
    if(Array.isArray(recent)&&recent.length>=5)return reply(200,{ok:true,message:generic});
    const legalQuery=new URLSearchParams({select:"id,legal_name,display_name",legal_name:"ilike."+organizationName,limit:"10"});
    const displayQuery=new URLSearchParams({select:"id,legal_name,display_name",display_name:"ilike."+organizationName,limit:"10"});
    const [byLegal,byDisplay]=await Promise.all([
      privilegedFetch("/rest/v1/hr_clients?"+legalQuery.toString(),"GET"),
      privilegedFetch("/rest/v1/hr_clients?"+displayQuery.toString(),"GET")
    ]);
    const candidates=[...(Array.isArray(byLegal)?byLegal:[]),...(Array.isArray(byDisplay)?byDisplay:[])];
    const client=candidates.find(c=>[c.legal_name,c.display_name].some(n=>String(n||"").trim().toLowerCase()===organizationName.toLowerCase()))||null;
    let userId=null,clientId=null,matched=false;
    if(client){
      const linkQuery=new URLSearchParams({select:"user_id,client_id,email,status",client_id:"eq."+client.id,email:"ilike."+email,status:"eq.active"});
      const links=await privilegedFetch("/rest/v1/hr_client_portal_users?"+linkQuery.toString(),"GET");
      const link=Array.isArray(links)?links.find(x=>String(x.email||"").toLowerCase()===email):null;
      if(link){
        const userQuery=new URLSearchParams({select:"id,email,role,status",id:"eq."+link.user_id,role:"eq.client",status:"eq.active"});
        const users=await privilegedFetch("/rest/v1/admin_users?"+userQuery.toString(),"GET");
        const user=Array.isArray(users)?users.find(x=>String(x.email||"").toLowerCase()===email):null;
        if(user){userId=user.id;clientId=client.id;matched=true;}
      }
    }
    await privilegedFetch("/rest/v1/hr_client_password_requests","POST",{
      organization_name:organizationName,email,client_id:clientId,user_id:userId,
      match_status:matched,status:"new",request_ip_hash:ipHash
    },{Prefer:"return=minimal"});
    return reply(200,{ok:true,message:generic});
  } catch(error) {
    console.error("Client password-help request failed:",error?.message||"unknown");
    return reply(503,{ok:false,error:"Password assistance is temporarily unavailable. Please try again later."});
  }
}

export default {
  async fetch(request) {
    const routeUrl=new URL(request.url);
    if(routeUrl.searchParams.get("passwordHelpRequest")==="1"){
      if(request.method!=="POST")return reply(405,{ok:false,error:"Method not allowed."});
      return await handlePublicPasswordHelp(request);
    }
    if (!["GET", "POST", "PATCH"].includes(request.method)) {
      return reply(405, { ok: false, error: "Method not allowed." });
    }
    try {
      const actor = await identifyCaller(request);
      if (actor.error) return reply(actor.status, { ok: false, error: actor.error });
      const canManageUsers = ["superadmin", "admin"].includes(actor.profile.role);
      const canManageCrm = actor.profile.role === "superadmin" || actor.profile.crm_access === true;
      if (request.method === "POST" && !canManageUsers && !canManageCrm) {
        return reply(403, { ok: false, error: "You do not have permission to manage this account." });
      }

      if (request.method === "GET") {
        const url = new URL(request.url);
        if (url.searchParams.get("portalClients") === "1") {
          if (!canManageUsers) return reply(403, { ok: false, error: "Administrator access is required." });
          const users = await privilegedFetch("/rest/v1/admin_users?select=id,email,full_name,role,status,must_change_password,created_at&role=eq.client&is_preview=eq.false&order=full_name.asc", "GET");
          const links = await privilegedFetch("/rest/v1/hr_client_portal_users?select=id,client_id,user_id,contact_name,email,status,is_primary", "GET");
          return reply(200, { ok: true, users: users || [], links: links || [] });
        }
        if (url.searchParams.get("passwordHelp") === "1") {
          if (!canManageUsers) return reply(403, { ok: false, error: "Administrator access is required." });
          const requests = await privilegedFetch("/rest/v1/hr_client_password_requests?select=id,organization_name,email,client_id,user_id,match_status,status,requested_at,reviewed_at&order=requested_at.desc&limit=200", "GET");
          return reply(200, { ok: true, requests: requests || [] });
        }
        if (url.searchParams.get("clientDirectory") === "1") {
          if (!canManageUsers) return reply(403, { ok: false, error: "Administrator access is required." });
          const clients = await privilegedFetch("/rest/v1/hr_clients?select=id,source_client_id,legal_name,display_name,main_email,status,portal_enabled,updated_at&order=legal_name.asc", "GET");
          return reply(200, { ok: true, clients: clients || [] });
        }
        if (!canManageUsers) return reply(403, { ok: false, error: "Administrator access is required." });
        const users = await privilegedFetch(
          "/rest/v1/admin_users?select=id,email,full_name,role,status,must_change_password,crm_access,created_at,updated_at&is_preview=eq.false&order=created_at.desc",
          "GET"
        );
        return reply(200, { ok: true, users: users || [] });
      }

      const body = await request.json();
      const action = String(body.action || "");

      if (action === "change_my_password") {
        const password = String(body.password || "");
        if (password.length < 12) return reply(400, { ok: false, error: "Choose a password with at least 12 characters." });
        const cfg = config();
        const changed = await fetch(cfg.url + "/auth/v1/user", {
          method: "PUT",
          headers: {
            apikey: cfg.publicKey,
            Authorization: "Bearer " + actor.token,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ password })
        });
        if (!changed.ok) return reply(400, { ok: false, error: "The password could not be changed. Check the password and try again." });
        await privilegedFetch(
          "/rest/v1/admin_users?id=eq." + encodeURIComponent(actor.user.id),
          "PATCH",
          { must_change_password: false },
          { Prefer: "return=minimal" }
        );
        await audit(request, actor, "change_password", "admin_user", actor.user.id, {});
        return reply(200, { ok: true, message: "Password changed." });
      }

      if (request.method === "POST") {
        const role = String(body.role || "author");
        if (role === "client" ? !(canManageCrm || canManageUsers) : !canManageUsers) return reply(403, { ok: false, error: role === "client" ? "Client management access is required." : "Administrator access is required." });
        const email = String(body.email || "").trim().toLowerCase();
        const fullName = String(body.fullName || "").trim().slice(0, 120);
        const password = String(body.password || "");
        const crmAccess = role === "superadmin" || (role !== "client" && body.crmAccess === true);
        const clientId = String(body.clientId || "");
        if (role === "client" && clientId && !/^[0-9a-f-]{36}$/i.test(clientId)) return reply(400, { ok: false, error: "Invalid client account reference." });
        if (role === "client" && clientId) {
          const clientRows = await privilegedFetch("/rest/v1/hr_clients?select=id&id=eq." + encodeURIComponent(clientId) + "&limit=1", "GET");
          if (!Array.isArray(clientRows) || !clientRows.length) return reply(404, { ok: false, error: "Client record was not found." });
        }
        const allowed = ["admin", "maintainer", "editor", "author", "client"];
        if (!email || email.indexOf("@") < 1 || email.indexOf("@") === email.length - 1 || email.slice(email.indexOf("@") + 1).indexOf(".") < 1 || email.indexOf(" ") !== -1) {
          return reply(400, { ok: false, error: "Enter a valid email address." });
        }
        if (!fullName) return reply(400, { ok: false, error: "Enter the user's full name." });
        if (!allowed.includes(role)) return reply(400, { ok: false, error: "Select a valid role." });
        if (actor.profile.role !== "superadmin" && role === "admin") {
          return reply(403, { ok: false, error: "Only the superadmin can create administrators." });
        }
        if (password.length < 12) return reply(400, { ok: false, error: "Temporary passwords must be at least 12 characters." });

        const created = await createAuthUser(email, password, fullName, role);
        const id = created?.id || created?.user?.id;
        if (!id) throw new Error("Supabase did not return a new user ID.");
        await privilegedFetch("/rest/v1/admin_users?on_conflict=id", "POST", {
          id, email, full_name: fullName, role, status: "active", must_change_password: true, crm_access: crmAccess
        }, { Prefer: "resolution=merge-duplicates,return=minimal" });
        if (role === "client" && clientId) {
          await privilegedFetch("/rest/v1/hr_client_portal_users?on_conflict=client_id,user_id", "POST", {
            client_id: clientId, user_id: id, contact_name: fullName, email,
            is_primary: false, status: "active", created_by: actor.user.id
          }, { Prefer: "resolution=merge-duplicates,return=minimal" });
          await privilegedFetch("/rest/v1/hr_clients?id=eq." + encodeURIComponent(clientId), "PATCH", {
            portal_enabled: true, updated_by: actor.user.id, updated_at: new Date().toISOString()
          }, { Prefer: "return=minimal" });
        }
        await audit(request, actor, "create_user", "admin_user", id, { email, role, client_id: clientId || null });
        return reply(201, {
          ok: true,
          user: { id, email, full_name: fullName, role, status: "active", must_change_password: true, crm_access: crmAccess }
        });
      }

      if (action === "send_password_reset" || action === "dismiss_password_request") {
        if (!canManageUsers) return reply(403, { ok: false, error: "Administrator access is required." });
        const requestId=String(body.requestId||"");
        if(!/^[0-9a-f-]{36}$/i.test(requestId))return reply(400,{ok:false,error:"Invalid password request."});
        const found=await privilegedFetch("/rest/v1/hr_client_password_requests?select=id,email,client_id,user_id,match_status,status&id=eq."+encodeURIComponent(requestId),"GET");
        const item=Array.isArray(found)?found[0]:null;
        if(!item)return reply(404,{ok:false,error:"Password request was not found."});
        if(action==="dismiss_password_request"){
          await privilegedFetch("/rest/v1/hr_client_password_requests?id=eq."+encodeURIComponent(requestId),"PATCH",{status:"dismissed",reviewed_at:new Date().toISOString(),reviewed_by:actor.user.id},{Prefer:"return=minimal"});
          await audit(request,actor,"dismiss_client_password_request","client_password_request",requestId,{});
          return reply(200,{ok:true,message:"Password request dismissed."});
        }
        if(item.match_status!==true||!item.client_id||!item.user_id)return reply(403,{ok:false,error:"This request does not match an active registered client portal account. Do not send credentials."});
        const users=await privilegedFetch("/rest/v1/admin_users?select=id,email,role,status&id=eq."+encodeURIComponent(item.user_id),"GET");
        const user=Array.isArray(users)?users[0]:null;
        const links=await privilegedFetch("/rest/v1/hr_client_portal_users?select=id,user_id,client_id,email,status&user_id=eq."+encodeURIComponent(item.user_id)+"&client_id=eq."+encodeURIComponent(item.client_id)+"&status=eq.active","GET");
        if(!user||user.role!=="client"||user.status!=="active"||String(user.email||"").toLowerCase()!==String(item.email||"").toLowerCase()||!Array.isArray(links)||!links.some(x=>String(x.email||"").toLowerCase()===String(item.email||"").toLowerCase())){
          return reply(403,{ok:false,error:"The registered account or workspace link is no longer active. Verify the client details before sending a reset."});
        }
        const cfg=config();
        const recoveryUrl=cfg.url+"/auth/v1/recover?redirect_to="+encodeURIComponent(new URL("/client-portal/?passwordRecovery=1",request.url).toString());
        const reset=await fetch(recoveryUrl,{
          method:"POST",
          headers:{apikey:cfg.publicKey,"Content-Type":"application/json"},
          body:JSON.stringify({email:user.email})
        });
        if(!reset.ok){
          const detail=await reset.text();
          console.error("Supabase recovery email failed:",detail.slice(0,300));
          return reply(502,{ok:false,error:"Supabase could not send the password-reset email. Check the Auth email/SMTP configuration."});
        }
        await privilegedFetch("/rest/v1/hr_client_password_requests?id=eq."+encodeURIComponent(requestId),"PATCH",{status:"reset_email_sent",reviewed_at:new Date().toISOString(),reviewed_by:actor.user.id},{Prefer:"return=minimal"});
        await audit(request,actor,"send_client_password_reset_email","client_password_request",requestId,{user_id:item.user_id,email:user.email});
        return reply(200,{ok:true,message:"A secure password-reset email was sent to the registered client email address."});
      }

      if (action === "update_client_org") {
        if (!canManageUsers) return reply(403, { ok: false, error: "Administrator access is required." });
        const clientId = String(body.clientId || "");
        const legalName = String(body.legalName || "").trim().slice(0, 200);
        const displayName = String(body.displayName || legalName).trim().slice(0, 200);
        const email = String(body.email || "").trim().toLowerCase();
        if (!/^[0-9a-f-]{36}$/i.test(clientId) || !legalName) return reply(400, { ok: false, error: "A valid client and organization name are required." });
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(400, { ok: false, error: "Enter a valid organization email address." });
        const rows = await privilegedFetch("/rest/v1/hr_clients?id=eq." + encodeURIComponent(clientId) + "&select=id", "GET");
        if (!Array.isArray(rows) || !rows.length) return reply(404, { ok: false, error: "Client organization was not found." });
        await privilegedFetch("/rest/v1/hr_clients?id=eq." + encodeURIComponent(clientId), "PATCH", { legal_name: legalName, display_name: displayName, main_email: email || null, updated_by: actor.user.id, updated_at: new Date().toISOString() }, { Prefer: "return=minimal" });
        await audit(request, actor, "update_client_organization", "hr_client", clientId, { legal_name: legalName, display_name: displayName, main_email: email });
        return reply(200, { ok: true, message: "Client organization updated." });
      }

      if (action === "update_client_portal_user") {
        if (!canManageUsers) return reply(403, { ok: false, error: "Administrator access is required." });
        const id = String(body.id || "");
        const fullName = String(body.fullName || "").trim().slice(0, 120);
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");
        if (!/^[0-9a-f-]{36}$/i.test(id) || !fullName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(400, { ok: false, error: "Enter a valid portal user name and email." });
        if (password && password.length < 12) return reply(400, { ok: false, error: "Temporary passwords must be at least 12 characters." });
        const rows = await privilegedFetch("/rest/v1/admin_users?select=id,email,role,status&id=eq." + encodeURIComponent(id), "GET");
        const existing = Array.isArray(rows) ? rows[0] : null;
        if (!existing || existing.role !== "client") return reply(404, { ok: false, error: "Client portal user was not found." });
        const authUpdate = { email, email_confirm: true, user_metadata: { full_name: fullName } };
        if (password) authUpdate.password = password;
        await updateAuthUser(id, authUpdate);
        await privilegedFetch("/rest/v1/admin_users?id=eq." + encodeURIComponent(id), "PATCH", { email, full_name: fullName, ...(password ? { must_change_password: true } : {}) }, { Prefer: "return=minimal" });
        await privilegedFetch("/rest/v1/hr_client_portal_users?user_id=eq." + encodeURIComponent(id), "PATCH", { email, contact_name: fullName }, { Prefer: "return=minimal" });
        await audit(request, actor, password ? "update_portal_user_and_reset_password" : "update_portal_user", "admin_user", id, { email, full_name: fullName, password_reset: !!password });
        return reply(200, { ok: true, message: password ? "Portal user details updated and temporary password set." : "Portal user details updated." });
      }

      if (action === "link_client" || action === "unlink_client") {
        if (!canManageCrm) return reply(403, { ok: false, error: "Client management access is required." });
        const id = String(body.id || "");
        const clientId = String(body.clientId || "");
        if (!/^[0-9a-f-]{36}$/i.test(id) || !/^[0-9a-f-]{36}$/i.test(clientId)) return reply(400, { ok: false, error: "A valid user and client are required." });
        const existingClientRows = await privilegedFetch("/rest/v1/admin_users?select=id,role,status,email,full_name&id=eq." + encodeURIComponent(id) + "&limit=1", "GET");
        const portalUser = Array.isArray(existingClientRows) ? existingClientRows[0] : null;
        if (!portalUser || portalUser.role !== "client" || portalUser.status !== "active") return reply(400, { ok: false, error: "Only an active client portal account can be linked." });
        const clientRows = await privilegedFetch("/rest/v1/hr_clients?select=id&id=eq." + encodeURIComponent(clientId) + "&limit=1", "GET");
        if (!Array.isArray(clientRows) || !clientRows.length) return reply(404, { ok: false, error: "Client record was not found." });
        if (action === "link_client") {
          await privilegedFetch("/rest/v1/hr_client_portal_users?on_conflict=client_id,user_id", "POST", {
            client_id: clientId, user_id: id, contact_name: portalUser.full_name || "", email: portalUser.email || "",
            status: "active", created_by: actor.user.id
          }, { Prefer: "resolution=merge-duplicates,return=minimal" });
          await privilegedFetch("/rest/v1/hr_clients?id=eq." + encodeURIComponent(clientId), "PATCH", { portal_enabled: true, updated_at: new Date().toISOString() }, { Prefer: "return=minimal" });
        } else {
          await privilegedFetch("/rest/v1/hr_client_portal_users?client_id=eq." + encodeURIComponent(clientId) + "&user_id=eq." + encodeURIComponent(id), "DELETE");
          const links = await privilegedFetch("/rest/v1/hr_client_portal_users?select=id&client_id=eq." + encodeURIComponent(clientId) + "&status=eq.active", "GET");
          if (!links.length) await privilegedFetch("/rest/v1/hr_clients?id=eq." + encodeURIComponent(clientId), "PATCH", { portal_enabled: false, updated_at: new Date().toISOString() }, { Prefer: "return=minimal" });
        }
        await audit(request, actor, action, "hr_client_portal_user", id, { client_id: clientId });
        return reply(200, { ok: true, message: action === "link_client" ? "Client portal account linked." : "Client portal account unlinked." });
      }
      if (!canManageUsers) return reply(403, { ok: false, error: "Administrator access is required." });
      const id = String(body.id || "");
      if (!/^[0-9a-f-]{36}$/i.test(id)) return reply(400, { ok: false, error: "Invalid user ID." });
      if (id === actor.user.id) return reply(400, { ok: false, error: "You cannot change your own access role or status here." });

      const rows = await privilegedFetch(
        "/rest/v1/admin_users?select=id,email,role,status,crm_access&id=eq." + encodeURIComponent(id),
        "GET"
      );
      const existing = Array.isArray(rows) ? rows[0] : null;
      if (!existing) return reply(404, { ok: false, error: "User account was not found." });
      if (existing.role === "superadmin") {
        return reply(400, { ok: false, error: "The initial superadmin account is protected." });
      }

      if (action === "reset_password") {
        const password = String(body.password || "");
        if (password.length < 12) return reply(400, { ok: false, error: "Temporary passwords must be at least 12 characters." });
        await updateAuthUser(id, { password, email_confirm: true });
        await privilegedFetch(
          "/rest/v1/admin_users?id=eq." + encodeURIComponent(id),
          "PATCH",
          { must_change_password: true },
          { Prefer: "return=minimal" }
        );
        await audit(request, actor, "manual_password_reset", "admin_user", id, { email: existing.email });
        return reply(200, { ok: true, message: "Temporary password applied. The user must change it after sign-in." });
      }

      if (action === "update") {
        const role = String(body.role || existing.role);
        const status = String(body.status || existing.status);
        const fullName = String(body.fullName || "").trim().slice(0, 120);
        const crmAccess = role === "superadmin" ? true : (role === "client" ? false : (typeof body.crmAccess === "boolean" ? body.crmAccess : existing.crm_access === true));
        const allowedRoles = ["admin", "maintainer", "editor", "author", "client"];
        if (!allowedRoles.includes(role) || !["active", "suspended"].includes(status)) {
          return reply(400, { ok: false, error: "Select a valid role and account status." });
        }
        if (actor.profile.role !== "superadmin" && role === "admin") {
          return reply(403, { ok: false, error: "Only the superadmin can assign administrator access." });
        }
        await updateAuthUser(id, { app_metadata: { role } });
        await privilegedFetch(
          "/rest/v1/admin_users?id=eq." + encodeURIComponent(id),
          "PATCH",
          { role, status, crm_access: crmAccess, ...(fullName ? { full_name: fullName } : {}) },
          { Prefer: "return=minimal" }
        );
        await audit(request, actor, "update_user", "admin_user", id, { role, status, crm_access: crmAccess });
        return reply(200, { ok: true, message: "User account updated." });
      }

      return reply(400, { ok: false, error: "Unknown user-management action." });
    } catch (error) {
      console.error("VisionHR user management error:", error?.message || "unknown error");
      return reply(500, { ok: false, error: "User management could not complete the request." });
    }
  }
};