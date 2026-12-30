const reply = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});
function cfg() {
  return {
    url: String(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, ""),
    publicKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || "",
    secret: process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || ""
  };
}
function headers() {
  const c=cfg();
  if(c.secret.startsWith("sb_secret_")) return { apikey:c.secret, "Content-Type":"application/json" };
  if(c.secret.startsWith("eyJ")) return { apikey:c.secret, Authorization:"Bearer "+c.secret, "Content-Type":"application/json" };
  throw new Error("Server-side database access is not configured.");
}
async function db(path,method="GET",body,extra={}) {
  const c=cfg(),r=await fetch(c.url+path,{method,headers:{...headers(),...extra},body:body===undefined?undefined:JSON.stringify(body),cache:"no-store"});
  const t=await r.text();let data=null;try{data=t?JSON.parse(t):null;}catch{}
  if(!r.ok)throw new Error(data?.message||data?.msg||"Database request failed.");
  return data;
}
async function hash(value) {
  const bytes=new TextEncoder().encode(value);
  const digest=await crypto.subtle.digest("SHA-256",bytes);
  return Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,"0")).join("");
}
export default {
  async fetch(request) {
    if(request.method!=="POST")return reply(405,{ok:false,error:"Method not allowed."});
    try {
      const body=await request.json();
      const organizationName=String(body.organizationName||"").trim().slice(0,200);
      const email=String(body.email||"").trim().toLowerCase().slice(0,254);
      if(!organizationName||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        return reply(400,{ok:false,error:"Enter your registered organization name and a valid email address."});
      const forwarded=request.headers.get("x-forwarded-for")||"";
      const ip=(forwarded.split(",")[0].trim()||request.headers.get("x-real-ip")||"unknown").slice(0,120);
      const ipHash=await hash(ip);
      const since=new Date(Date.now()-15*60*1000).toISOString();
      const recent=await db("/rest/v1/hr_client_password_requests?select=id&request_ip_hash=eq."+ipHash+"&requested_at=gte."+encodeURIComponent(since),"GET");
      if(Array.isArray(recent)&&recent.length>=5)
        return reply(200,{ok:true,message:"If the details match a registered client account, your request has been sent to the Admin team for review."});

      const legalQuery=new URLSearchParams({select:"id,legal_name,display_name",legal_name:"ilike."+organizationName,limit:"10"});
      const displayQuery=new URLSearchParams({select:"id,legal_name,display_name",display_name:"ilike."+organizationName,limit:"10"});
      const byLegal=await db("/rest/v1/hr_clients?"+legalQuery.toString(),"GET");
      const byDisplay=await db("/rest/v1/hr_clients?"+displayQuery.toString(),"GET");
      const candidates=[...(Array.isArray(byLegal)?byLegal:[]),...(Array.isArray(byDisplay)?byDisplay:[])];
      const client=candidates.find(c=>[c.legal_name,c.display_name].some(n=>String(n||"").trim().toLowerCase()===organizationName.toLowerCase()))||null;
      let userId=null,clientId=null,matched=false;
      if(client){
        const linkQ=new URLSearchParams({select:"user_id,client_id,email,status",client_id:"eq."+client.id,email:"ilike."+email,status:"eq.active"});
        const links=await db("/rest/v1/hr_client_portal_users?"+linkQ.toString(),"GET");
        const link=Array.isArray(links)?links.find(x=>String(x.email||"").toLowerCase()===email):null;
        if(link){
          const userQ=new URLSearchParams({select:"id,email,role,status",id:"eq."+link.user_id,role:"eq.client",status:"eq.active"});
          const users=await db("/rest/v1/admin_users?"+userQ.toString(),"GET");
          const u=Array.isArray(users)?users.find(x=>String(x.email||"").toLowerCase()===email):null;
          if(u){userId=u.id;clientId=client.id;matched=true;}
        }
      }
      await db("/rest/v1/hr_client_password_requests","POST",{
        organization_name:organizationName,email,client_id:clientId,user_id:userId,
        match_status:matched,status:"new",request_ip_hash:ipHash
      },{Prefer:"return=minimal"});
      return reply(200,{ok:true,message:"If the details match a registered client account, your request has been sent to the Admin team for review."});
    } catch(error) {
      console.error("Client password-help request failed:",error?.message||"unknown");
      return reply(503,{ok:false,error:"Password assistance is temporarily unavailable. Please try again later."});
    }
  }
};
