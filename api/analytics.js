import { authenticateVisionHrRequest, jsonReply } from "./_lib/auth.js";
function config() {
  return {
    url:String(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/,""),
    key:String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "")
  };
}
async function supabaseFetch(path, method, payload, prefer) {
  const credentials = config();
  if (!credentials.url || !credentials.key) throw new Error("Analytics database access is not configured.");
  const headers = {apikey:credentials.key,"Content-Type":"application/json"};
  if (credentials.key.startsWith("eyJ")) headers.Authorization = "Bearer " + credentials.key;
  if (prefer) headers.Prefer = prefer;
  const response = await fetch(credentials.url + path,{method,headers,body:payload===undefined?undefined:JSON.stringify(payload),cache:"no-store"});
  const raw = await response.text(); let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch (_) {}
  if (!response.ok) throw new Error(data?.message || "Analytics request failed.");
  return data;
}
function clean(value,max) { return String(value==null?"":value).replace(/[\u0000-\u001f\u007f]/g,"").trim().slice(0,max); }
function uuid(value) { return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value||"")); }
function headerText(value,max) {
  const result = clean(value,max);
  try { return decodeURIComponent(result); } catch (_) { return result; }
}
function sameOrigin(request) {
  const url = new URL(request.url), origin = request.headers.get("origin"), referer = request.headers.get("referer");
  if ((request.headers.get("sec-fetch-site")||"").toLowerCase()==="cross-site") return false;
  if (origin) { try { return new URL(origin).origin===url.origin; } catch (_) { return false; } }
  if (referer) { try { return new URL(referer).origin===url.origin; } catch (_) { return false; } }
  return false;
}
function normalize(body,request) {
  const eventTypes = new Set(["page_view","session_start","heartbeat","outbound_click","form_submit"]);
  const devices = new Set(["desktop","mobile","tablet","unknown"]);
  const browsers = new Set(["chrome","edge","safari","firefox","other"]);
  const eventType = clean(body.event_type,32);
  if (!eventTypes.has(eventType)) throw new Error("Invalid analytics event.");
  if (!uuid(body.visitor_id) || !uuid(body.session_id)) throw new Error("Invalid visitor or session identifier.");
  let pagePath = clean(body.page_path,500);
  try {
    const parsed = new URL(pagePath,"https://visionhr.invalid");
    if (!pagePath.startsWith("/")) throw new Error("Invalid page path.");
    pagePath = parsed.pathname.slice(0,300) || "/";
  } catch (_) { throw new Error("Invalid page path."); }
  const source = clean(body.traffic_source,48).toLowerCase().replace(/[^a-z0-9_-]/g,"");
  let referrerHost = "";
  if (body.referrer_host) {
    try { referrerHost = new URL("https://" + clean(body.referrer_host,200)).hostname.slice(0,160); } catch (_) {}
  }
  let outboundHost = "";
  if (eventType==="outbound_click" && body.outbound_host) {
    const value = clean(body.outbound_host,180).toLowerCase();
    if (value==="email" || value==="phone") outboundHost=value;
    else if (/^[a-z0-9.-]+$/.test(value)) outboundHost=value;
  }
  const environment = ["production","preview","development"].includes(process.env.VERCEL_ENV) ? process.env.VERCEL_ENV : "production";
  return {
    event_type:eventType,visitor_id:body.visitor_id,session_id:body.session_id,
    page_path:pagePath,page_title:clean(body.page_title,160),traffic_source:source||"direct",
    referrer_host:referrerHost,device_type:devices.has(body.device_type)?body.device_type:"unknown",
    browser:browsers.has(body.browser)?body.browser:"other",
    country_code:clean(request.headers.get("x-vercel-ip-country"),8).toUpperCase(),
    country_region:headerText(request.headers.get("x-vercel-ip-country-region"),80),
    city:headerText(request.headers.get("x-vercel-ip-city"),100),
    outbound_host:outboundHost,environment
  };
}
function fromDate(days) {
  const local = new Date(Date.now()+8*60*60*1000);
  return new Date(Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate()-days+1)).toISOString().slice(0,10);
}
export default {
  async fetch(request) {
    if (request.method==="POST") {
      if (!sameOrigin(request)) return jsonReply(403,{ok:false,error:"Cross-site analytics requests are not allowed."});
      const size = Number(request.headers.get("content-length")||0);
      if (size>4096) return jsonReply(413,{ok:false,error:"Analytics event is too large."});
      try {
        const raw = await request.text();
        if (raw.length>4096) return jsonReply(413,{ok:false,error:"Analytics event is too large."});
        const record = normalize(JSON.parse(raw||"{}"),request);
        await supabaseFetch("/rest/v1/visionhr_analytics_events","POST",record,"return=minimal");
        return jsonReply(202,{ok:true});
      } catch (error) {
        if (/invalid/i.test(error.message)) return jsonReply(400,{ok:false,error:error.message});
        console.error("VisionHR analytics ingestion error:",error?.message||"unknown error");
        return jsonReply(503,{ok:false,error:"Analytics event could not be recorded."});
      }
    }
    if (request.method!=="GET") return jsonReply(405,{ok:false,error:"Method not allowed."});
    const cronSecret = process.env.CRON_SECRET || "";
    if (cronSecret && request.headers.get("authorization") === "Bearer " + cronSecret) {
      const credentials = config();
      if (!credentials.url || !credentials.key) return jsonReply(503, { ok: false, error: "Analytics cleanup is not configured." });
      const cutoff = new Date(Date.now() - 180 * 86400000).toISOString();
      const headers = { apikey: credentials.key, Prefer: "return=minimal" };
      if (credentials.key.startsWith("eyJ")) headers.Authorization = "Bearer " + credentials.key;
      try {
        const response = await fetch(credentials.url + "/rest/v1/visionhr_analytics_events?created_at=lt." + encodeURIComponent(cutoff), {
          method: "DELETE", headers, cache: "no-store"
        });
        if (!response.ok) throw new Error("Analytics retention cleanup failed.");
        return jsonReply(200, { ok: true, cutoff });
      } catch (error) {
        console.error("VisionHR analytics retention cleanup failed:", error?.message || "unknown error");
        return jsonReply(503, { ok: false, error: "Analytics cleanup failed." });
      }
    }
    try {
      const auth = await authenticateVisionHrRequest(request);
      if (!auth.actor) return auth.response;
      if (auth.actor.profile.role!=="superadmin") return jsonReply(403,{ok:false,error:"Only the superadmin can view website analytics."});
      const url = new URL(request.url);
      const ranges = {"7d":7,"30d":30,"90d":90};
      const range = url.searchParams.get("range")||"30d", days = ranges[range];
      const environment = url.searchParams.get("environment")||"production";
      if (!days || !["production","preview"].includes(environment)) return jsonReply(400,{ok:false,error:"Choose a valid reporting period and environment."});
      const report = await supabaseFetch("/rest/v1/rpc/visionhr_analytics_report","POST",{
        p_from:fromDate(days),p_environment:environment,p_live_since:new Date(Date.now()-5*60*1000).toISOString()
      });
      return jsonReply(200,{ok:true,report:report||{}});
    } catch (error) {
      console.error("VisionHR analytics report error:",error?.message||"unknown error");
      return jsonReply(503,{ok:false,error:"The analytics report could not be loaded."});
    }
  }
};