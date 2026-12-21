function config() {
  return {
    url:String(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/,""),
    key:String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "")
  };
}
export default {
  async fetch(request) {
    if (request.method!=="GET" && request.method!=="POST") return new Response("Method not allowed.",{status:405});
    const secret = process.env.CRON_SECRET||"";
    if (!secret || request.headers.get("authorization")!=="Bearer "+secret) return new Response("Unauthorized.",{status:401});
    const credentials = config();
    if (!credentials.url || !credentials.key) return Response.json({ok:false,error:"Analytics cleanup is not configured."},{status:503});
    const cutoff = new Date(Date.now()-180*86400000).toISOString();
    const headers = {apikey:credentials.key,Prefer:"return=minimal"};
    if (credentials.key.startsWith("eyJ")) headers.Authorization="Bearer "+credentials.key;
    try {
      const response = await fetch(credentials.url+"/rest/v1/visionhr_analytics_events?created_at=lt."+encodeURIComponent(cutoff),{
        method:"DELETE",headers,cache:"no-store"
      });
      if (!response.ok) throw new Error("Analytics retention cleanup failed.");
      return Response.json({ok:true,cutoff},{headers:{"Cache-Control":"no-store"}});
    } catch (error) {
      console.error("VisionHR analytics retention cleanup failed:",error?.message||"unknown error");
      return Response.json({ok:false,error:"Analytics cleanup failed."},{status:503});
    }
  }
};