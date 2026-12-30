import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/+esm";
const $=s=>document.querySelector(s);
const all=s=>Array.from(document.querySelectorAll(s));
function each(items, callback) {
  let list = [];
  if (Array.isArray(items)) list = items;
  else if (items && typeof Symbol !== "undefined" && items[Symbol.iterator]) list = Array.from(items);
  else if (items && typeof items === "object") list = Object.values(items);
  for (let index = 0; index < list.length; index += 1) callback(list[index], index, list);
}
const bucket="visionhr-client-files";
let supabase,user,profile,client,clientLinks=[],previewClients=[],activeView="overview",activeTicketId=null,activeRequestId=null,toastTimer;
let liveChannel=null,liveTimer=null,liveUnread=0,liveNotices=[],liveRefreshPending=false;
const sectionMeta={
 overview:["Overview","YOUR ACCOUNT","Your HR service relationship at a glance."],
 company:["Company profile","YOUR ORGANIZATION","Review your organization details and request changes."],
 people:["Employee directory","YOUR PEOPLE","A shared directory of employees covered by your HR services."],
 requests:["HR requests","REQUEST CENTER","Submit and track onboarding, payroll, recruiting and other HR work."],
 services:["HR services","YOUR SERVICES","The HR support services currently assigned to your organization."],
 calendar:["HR calendar","IMPORTANT DATES","Upcoming payroll, compliance, renewal and HR service dates."],
 documents:["Documents & approvals","SECURE DOCUMENTS","Files, agreements, policies and items awaiting your approval."],
 uploads:["Send files to HR","SECURE FILE EXCHANGE","Send records and documents directly to your Visions HR team."],
 support:["Support inbox","CLIENT SUPPORT","Ask a question, send a request and follow the conversation."],
 updates:["Tasks & updates","SERVICE UPDATES","Client-visible onboarding tasks, actions and account updates."]
};
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function date(v){if(!v)return "—";const d=new Date(v);return Number.isNaN(d.getTime())?"—":d.toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"});}
function dt(v){if(!v)return "—";const d=new Date(v);return Number.isNaN(d.getTime())?"—":d.toLocaleString(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});}
function badge(v){const c=String(v||"unknown").toLowerCase().replace(/[^a-z0-9_-]/g,"-");return '<span class="client-pill '+c+'">'+esc(String(v||"unknown").replace(/_/g," "))+'</span>';}
function show(id){each(["client-login-view","client-preview-view","client-workspace","client-password-view"],n=>{const el=document.getElementById(n);if(el)el.hidden=n!==id;});}
function errorMessage(selector,msg){const el=$(selector);if(el){el.textContent=msg;el.hidden=!msg;}}
function toast(msg,error=false){const el=$("#client-toast");el.textContent=msg;el.classList.toggle("error",error);el.classList.add("visible");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("visible"),3600);}

/* Client workspaces must not expose internal administration or staff CRM portals. */
function isRestrictedInternalPortalUrl(value) {
  let target;
  try { target = new URL(value, window.location.href); } catch (_) { return false; }
  const host = target.hostname.toLowerCase();
  const isVisionHrHost = host === window.location.hostname.toLowerCase() ||
    host === "modern-website-live.vercel.app" ||
    host === "modern-website-live-rp-test.vercel.app" ||
    (host.startsWith("modern-website-live-") && host.endsWith(".vercel.app"));
  if (!isVisionHrHost) return false;
  const path = target.pathname.replace(/\/+$/, "") || "/";
  return path === "/admin" || path.startsWith("/admin/") ||
    path === "/crm" || path.startsWith("/crm/") ||
    path === "/visionhr-crm" || path.startsWith("/visionhr-crm/");
}
function stripRestrictedInternalPortalLinks(root) {
  if (!root) return;
  if (root.matches && root.matches("a[href]") && isRestrictedInternalPortalUrl(root.getAttribute("href"))) {
    const item = root.closest("li");
    if (item) item.remove();
    else root.remove();
  }
  if (!root.querySelectorAll) return;
  root.querySelectorAll("a[href]").forEach(link => {
    if (!isRestrictedInternalPortalUrl(link.getAttribute("href"))) return;
    const item = link.closest("li");
    if (item) item.remove();
    else link.remove();
  });
}
document.addEventListener("click", event => {
  const link = event.target.closest && event.target.closest("a[href]");
  if (!link || !isRestrictedInternalPortalUrl(link.getAttribute("href"))) return;
  event.preventDefault();
  event.stopImmediatePropagation();
}, true);
stripRestrictedInternalPortalLinks(document);
if (typeof MutationObserver !== "undefined" && document.documentElement) {
  const portalLinkGuard = new MutationObserver(records => {
    records.forEach(record => record.addedNodes.forEach(node => {
      if (node.nodeType === 1) stripRestrictedInternalPortalLinks(node);
    }));
  });
  portalLinkGuard.observe(document.documentElement, { childList: true, subtree: true });
}

const clientLiveSections = {
 hr_client_requests:"requests", hr_client_request_messages:"requests",
 hr_client_documents:"documents", hr_document_signatures:"documents",
 hr_client_services:"services", hr_service_catalog:"services",
 hr_client_tasks:"updates", hr_client_events:"updates",
 hr_client_calendar_items:"calendar", hr_client_employees:"people",
 hr_client_uploads:"uploads", hr_client_portal_users:"company"
};
const clientLiveLabels = {
 hr_client_requests:"HR request", hr_client_request_messages:"request message",
 hr_client_documents:"document", hr_document_signatures:"document approval",
 hr_client_services:"HR service", hr_service_catalog:"service catalogue",
 hr_client_tasks:"HR task", hr_client_events:"team update",
 hr_client_calendar_items:"calendar item", hr_client_employees:"employee record",
 hr_client_uploads:"uploaded file", hr_client_portal_users:"portal access"
};
function mountClientLiveTools(){
 const host=$("#header-user-actions");
 if(!host||$("#vh-client-live-tools"))return;
 host.insertAdjacentHTML("afterbegin",
  '<div id="vh-client-live-tools" class="vh-live-tools">'+
   '<span id="vh-client-live-status" class="vh-live-status is-connecting"><i></i><span>Connecting</span></span>'+
   '<button id="vh-client-live-toggle" class="vh-live-trigger" type="button" aria-label="Open live notifications" aria-expanded="false">'+
    '<span aria-hidden="true">🔔</span><b id="vh-client-live-count" class="vh-live-count" hidden>0</b></button>'+
  '</div>');
 document.body.insertAdjacentHTML("beforeend",
  '<aside id="vh-client-live-panel" class="vh-live-panel" aria-label="Live activity" hidden>'+
   '<div class="vh-live-panel-head"><div><strong>Live activity</strong><small id="vh-client-live-caption">Updates from your Visions HR team</small></div>'+
   '<button id="vh-client-live-clear" type="button">Mark read</button></div>'+
   '<div id="vh-client-live-list" class="vh-live-list"><p class="vh-live-empty">You are all caught up.</p></div>'+
   '<div class="vh-live-panel-foot"><span id="vh-client-live-footnote">Changes sync automatically.</span>'+
   '<button id="vh-client-live-refresh" type="button" data-vh-live-refresh hidden>Refresh now</button></div>'+
  '</aside>');
 $("#vh-client-live-toggle").addEventListener("click",e=>{
  e.stopPropagation();const panel=$("#vh-client-live-panel");
  panel.hidden=!panel.hidden;$("#vh-client-live-toggle").setAttribute("aria-expanded",String(!panel.hidden));
 });
 $("#vh-client-live-clear").addEventListener("click",()=>{
  liveUnread=0;renderClientLivePanel();
 });
 $("#vh-client-live-list").addEventListener("click",async e=>{
  const item=e.target.closest("[data-live-open]");
  if(item){$("#vh-client-live-panel").hidden=true;await render(item.dataset.liveOpen);}
 });
 $("#vh-client-live-refresh").addEventListener("click",async()=>{
  $("#vh-client-live-panel").hidden=true;liveRefreshPending=false;
  await refreshClientLiveView();
 });
 document.addEventListener("click",e=>{
  if(!e.target.closest("#vh-client-live-tools")&&!e.target.closest("#vh-client-live-panel")){
   const panel=$("#vh-client-live-panel");if(panel)panel.hidden=true;
   const button=$("#vh-client-live-toggle");if(button)button.setAttribute("aria-expanded","false");
  }
 });
}
function setClientLiveStatus(label,mode){
 const el=$("#vh-client-live-status");if(!el)return;
 el.className="vh-live-status "+(mode||"");
 const txt=el.querySelector("span");if(txt)txt.textContent=label;
}
function renderClientLivePanel(){
 const list=$("#vh-client-live-list");if(!list)return;
 list.innerHTML=liveNotices.length?liveNotices.map(n=>
  '<button type="button" class="vh-live-item" data-live-open="'+esc(n.section)+'">'+
   '<strong>'+esc(n.title)+'</strong><small>'+esc(n.detail)+' · '+esc(dt(n.at))+'</small></button>'
 ).join(""):'<p class="vh-live-empty">You are all caught up. New requests, replies and updates will appear here.</p>';
 const count=$("#vh-client-live-count");
 if(count){count.textContent=liveUnread>9?"9+":String(liveUnread);count.hidden=liveUnread===0;}
 const clear=$("#vh-client-live-clear");if(clear)clear.textContent=liveUnread?"Mark read":"Up to date";
 const refresh=$("#vh-client-live-refresh");if(refresh)refresh.hidden=!liveRefreshPending;
 const foot=$("#vh-client-live-footnote");if(foot)foot.textContent=liveRefreshPending?"A change is waiting while you finish editing.":"Changes sync automatically.";
}
function addClientLiveNotice(title,detail,section){
 liveNotices.unshift({title,detail,section,at:new Date().toISOString()});
 liveNotices=liveNotices.slice(0,12);liveUnread++;renderClientLivePanel();
}
function markClientLiveSection(section){
 const nav=$('[data-client-view="'+section+'"]');if(!nav)return;
 nav.classList.add("vh-live-attention");
 if(!nav.querySelector(".vh-live-dot"))nav.insertAdjacentHTML("beforeend",'<i class="vh-live-dot" aria-label="New activity"></i>');
}
function clearClientLiveSection(section){
 const nav=$('[data-client-view="'+section+'"]');if(!nav)return;
 nav.classList.remove("vh-live-attention");nav.querySelector(".vh-live-dot")?.remove();
}
function clientLiveOwnChange(row){
 return ["actor_id","created_by","updated_by","uploaded_by","submitted_by","sender_id","reviewed_by","signer_user_id"].some(k=>row&&row[k]&&user&&row[k]===user.id);
}
function clientLiveEditorOpen(){
 const active=document.activeElement;
 return !!($("#client-modal-root")&&$("#client-modal-root").childElementCount) ||
  !!(active&&active.closest&&active.closest("#client-view-content form"));
}
function flashClientLiveCards(){
 const cards=all("#client-view-content .client-stats article, #client-view-content .client-panel");
 each(cards.slice(0,5),el=>{
  el.classList.remove("vh-live-highlight");void el.offsetWidth;el.classList.add("vh-live-highlight");
  setTimeout(()=>el.classList.remove("vh-live-highlight"),2300);
 });
}
async function refreshClientLiveView(){
 if(!client||!activeView)return;
 liveRefreshPending=false;setClientLiveStatus("Live","is-live");renderClientLivePanel();
 try{await render(activeView);flashClientLiveCards();}
 catch(e){console.warn("Live client view refresh failed",e);setClientLiveStatus("Sync issue","is-warning");}
}
function queueClientLiveRefresh(section){
 if(activeView!=="overview"&&activeView!==section)return;
 if(clientLiveEditorOpen()){
  liveRefreshPending=true;setClientLiveStatus("Update waiting","is-warning");renderClientLivePanel();return;
 }
 clearTimeout(liveTimer);
 liveTimer=setTimeout(()=>{void refreshClientLiveView();},650);
}
function handleClientLiveChange(tableName,payload){
 const section=clientLiveSections[tableName];if(!section)return;
 const row=payload.new||payload.old||{};
 markClientLiveSection(section);
 const own=clientLiveOwnChange(row);
 if(!own){
  const verb=payload.eventType==="INSERT"?"New":payload.eventType==="DELETE"?"Removed":"Updated";
  const label=clientLiveLabels[tableName]||"account item";
  const detail=(row.subject||row.title||row.file_name||row.sender_name||"Your client workspace")+
   (row.status?" · "+String(row.status).replace(/_/g," "):"");
  addClientLiveNotice(verb+" "+label,detail,section);
  toast(verb+" "+label.toLowerCase()+".");
 }
 queueClientLiveRefresh(section);
}
function startClientLiveUpdates(){
 if(!supabase||!client?.id||!user?.id)return;
 if(liveChannel){void supabase.removeChannel(liveChannel);liveChannel=null;}
 mountClientLiveTools();setClientLiveStatus("Connecting","is-connecting");
 const channel=supabase.channel("visionhr-client-live-"+client.id);
 const scoped=["hr_client_services","hr_client_tasks","hr_client_documents","hr_document_signatures",
  "hr_client_calendar_items","hr_client_requests","hr_client_employees","hr_client_uploads",
  "hr_client_events","hr_support_tickets"];
 each(scoped,name=>channel.on("postgres_changes",{
  event:"*",schema:"public",table:name,filter:"client_id=eq."+client.id
 },payload=>handleClientLiveChange(name,payload)));
 channel.on("postgres_changes",{event:"INSERT",schema:"public",table:"hr_client_request_messages"},
  payload=>handleClientLiveChange("hr_client_request_messages",payload));
 channel.on("postgres_changes",{event:"INSERT",schema:"public",table:"hr_support_messages"},
  payload=>handleClientLiveChange("hr_support_messages",payload));
 each(["INSERT","UPDATE"],op=>channel.on("postgres_changes",{
  event:op,schema:"public",table:"hr_service_catalog"
 },payload=>handleClientLiveChange("hr_service_catalog",payload)));
 channel.on("postgres_changes",{event:"*",schema:"public",table:"hr_client_portal_users",filter:"user_id=eq."+user.id},
  payload=>{
   handleClientLiveChange("hr_client_portal_users",payload);
   const row=payload.new||{};
   if(payload.eventType==="UPDATE"&&row.status!=="active"){
    toast("Your portal access changed. Please sign in again.",true);
    setTimeout(()=>{void signout();},1200);
   }
  });
 liveChannel=channel.subscribe(status=>{
  if(status==="SUBSCRIBED")setClientLiveStatus("Live","is-live");
  else if(status==="CHANNEL_ERROR"||status==="TIMED_OUT")setClientLiveStatus("Reconnecting","is-warning");
  else if(status==="CLOSED")setClientLiveStatus("Offline","is-warning");
 });
}
function stopClientLiveUpdates(){
 clearTimeout(liveTimer);liveTimer=null;liveRefreshPending=false;
 if(liveChannel&&supabase){void supabase.removeChannel(liveChannel);liveChannel=null;}
}

async function setup(){
 const r=await fetch("/api/config",{cache:"no-store"}),d=await r.json();
 if(!r.ok||!d.ok||!d.url||!d.publishableKey)throw new Error(d.error||"Client portal configuration is unavailable.");
 supabase=createClient(d.url,d.publishableKey,{auth:{autoRefreshToken:true,persistSession:true,detectSessionInUrl:true,storageKey:"visionhr-client-portal-auth"}});
}
async function adminRequest(body){const s=(await supabase.auth.getSession()).data.session;if(!s?.access_token)throw new Error("Sign in again.");const r=await fetch("/api/admin-users",{method:"PATCH",headers:{"Content-Type":"application/json",Authorization:"Bearer "+s.access_token,"x-visionhr-app":"client_portal"},body:JSON.stringify(body)});const d=await r.json();if(!r.ok||!d.ok)throw new Error(d.error||"The request could not be completed.");return d;}
async function log(action,type,id,details={}){try{const s=(await supabase.auth.getSession()).data.session;if(!s?.access_token)return;await fetch("/api/activity",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+s.access_token,"x-visionhr-app":"client_portal"},body:JSON.stringify({action,entity_type:type,entity_id:String(id||""),details}),cache:"no-store"});}catch(e){console.warn("Client activity could not be logged",e);}}
async function assertClientSession(){
 const current=await supabase.auth.getUser();
 if(current.error||!current.data.user)throw new Error("Your Client Portal sign-in has expired. Sign in again.");
 if(!user||current.data.user.id!==user.id)throw new Error("Your Client Portal session changed before the message was sent. Please sign out and sign in to the Client Portal again.");
 return current.data.user;
}
async function loadProfile(){
 const auth=await supabase.auth.getUser();if(auth.error||!auth.data.user)throw new Error("Your session has expired. Sign in again.");user=auth.data.user;
 const session=(await supabase.auth.getSession()).data.session;
 const previewContext=async()=>{
  if(!session?.access_token)throw new Error("Your session has expired. Sign in again.");
  const response=await fetch("/api/client-preview",{method:"GET",headers:{Authorization:"Bearer "+session.access_token,"x-visionhr-app":"client_portal_preview"},cache:"no-store"});
  const data=await response.json();
  if(!response.ok||!data.ok)throw new Error(data.error||"Superadmin client preview access could not be verified.");
  return data;
 };
 const r=await supabase.from("admin_users").select("id,email,full_name,role,status,must_change_password,is_preview").eq("id",user.id).single();
 if(r.error||!r.data||r.data.status!=="active"){
  // If browser RLS blocks the profile read, ask the server to verify the
  // bearer token and superadmin role using its private key.
  try{
   const context=await previewContext();
   profile=context.profile;previewClients=context.clients||[];client=null;clientLinks=[];return;
  }catch(previewError){
   // Keep the server's actual reason visible so configuration, role and RLS
   // failures can be diagnosed instead of disguising every failure as access denied.
   const reason=previewError?.message||"The server could not verify this account.";
   console.error("Superadmin client portal verification failed:",reason);
   await supabase.auth.signOut();
   throw new Error("Superadmin access verification failed: "+reason);
  }
 }
 profile=r.data;
 if(profile.role==="superadmin"&&!profile.is_preview){
  const context=await previewContext();
  previewClients=context.clients||[];
  if(!previewClients.length)throw new Error("There are no client organizations available to preview yet.");
  client=null;clientLinks=[];return;
 }
 if(profile.role!=="client"){await supabase.auth.signOut();throw new Error("This account is not enabled for client portal access. Contact Visions HR.");}
 const links=await supabase.from("hr_client_portal_users").select("id,client_id,contact_name,email,is_primary,status").eq("user_id",user.id).eq("status","active");
 if(links.error)throw new Error("The client portal database has not been set up yet. Contact Visions HR.");
 clientLinks=links.data||[];if(!clientLinks.length)throw new Error("Your login is not linked to a client account yet. Contact your Visions HR representative.");
 const ids=clientLinks.map(x=>x.client_id);
 const clients=await supabase.from("hr_clients").select("id,legal_name,display_name,industry,website,main_phone,main_email,address,status,service_plan,contract_start,contract_end,is_demo").in("id",ids);
 if(clients.error)throw clients.error;
 const found=clients.data||[];
 if(!found.length)throw new Error("The client account linked to this login could not be found.");
 client=found.find(c=>clientLinks.some(l=>l.client_id===c.id&&l.is_primary))||found[0];
}
function updateHeader(){
 $("#client-user-email").textContent=profile.is_preview?"Client preview account":profile.email;
 $("#client-name").textContent=client.display_name||client.legal_name||profile.full_name||"Client";
 $("#client-company-name").textContent=(client.legal_name||client.display_name)+(client.service_plan?" · "+client.service_plan:"");
 $("#header-public-links").hidden=true;$("#header-user-actions").hidden=false;
 $("#client-preview-banner").hidden=!profile.is_preview;
}
function renderPreviewSelector(){
 const select=$("#client-preview-client-select");
 select.innerHTML=previewClients.map(x=>'<option value="'+esc(x.id)+'">'+(x.is_demo?"DEMO · ":"")+esc(x.display_name||x.legal_name)+" · "+esc(x.status)+'</option>').join("");
}
async function startClientPreview(e){
 e.preventDefault();errorMessage("#client-preview-error","");
 const button=e.submitter;if(button)button.disabled=true;
 try{
  const session=(await supabase.auth.getSession()).data.session;
  if(!session?.access_token)throw new Error("Sign in again with your superadmin account.");
  const clientId=$("#client-preview-client-select").value;
  const response=await fetch("/api/client-preview",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token,"x-visionhr-app":"client_portal_preview"},body:JSON.stringify({client_id:clientId}),cache:"no-store"});
  const data=await response.json();
  if(!response.ok||!data.ok||!data.token_hash)throw new Error(data.error||"The client preview session could not be created.");
  await supabase.auth.signOut();
  const verified=await supabase.auth.verifyOtp({token_hash:data.token_hash,type:data.verification_type||"magiclink"});
  if(verified.error)throw verified.error;
  await loadProfile();
  if(profile.role!=="client"||profile.is_preview!==true)throw new Error("The preview did not enter a restricted client account.");
  await log("enter_client_preview","hr_client",client.id,{client_name:client.display_name||client.legal_name});
  await enter();
 }catch(x){errorMessage("#client-preview-error",x.message||"Could not start client preview.");}
 finally{if(button)button.disabled=false;}
}
async function enter(){
 if(profile.must_change_password){show("client-password-view");return;}
 if(profile.role==="superadmin"&&!profile.is_preview){
  $("#client-user-email").textContent="Superadmin · client preview";
  $("#header-public-links").hidden=true;$("#header-user-actions").hidden=false;
  $("#client-preview-banner").hidden=true;renderPreviewSelector();show("client-preview-view");return;
 }
 updateHeader();show("client-workspace");
 startClientLiveUpdates();
 await render("overview");
}
async function login(e){
 e.preventDefault();errorMessage("#client-login-error","");const b=e.submitter;if(b)b.disabled=true;
 try{
  const r=await supabase.auth.signInWithPassword({email:$("#client-email").value.trim().toLowerCase(),password:$("#client-password").value});
  if(r.error)throw r.error;
  await loadProfile();
  if(profile.role==="client")await log("login","session","client-portal",{client_id:client.id,is_preview:profile.is_preview===true});
  await enter();
 }catch(x){await supabase?.auth.signOut().catch(()=>{});errorMessage("#client-login-error",x.message||"Could not sign in.");}
 finally{if(b)b.disabled=false;}
}
async function changePassword(e){
 e.preventDefault();errorMessage("#client-password-error","");const p=$("#client-new-password").value,c=$("#client-confirm-password").value;
 if(p.length<12)return errorMessage("#client-password-error","Choose a password with at least 12 characters.");
 if(p!==c)return errorMessage("#client-password-error","The passwords do not match.");
 const b=e.submitter;if(b)b.disabled=true;
 try{await adminRequest({action:"change_my_password",password:p});await loadProfile();toast("Password updated.");await enter();}
 catch(x){errorMessage("#client-password-error",x.message||"Password could not be changed.");}
 finally{if(b)b.disabled=false;}
}
async function signout(){stopClientLiveUpdates();await log("logout","session","client-portal",{client_id:client?.id,is_preview:profile?.is_preview===true});await supabase.auth.signOut();user=null;profile=null;client=null;clientLinks=[];previewClients=[];activeRequestId=null;activeTicketId=null;$("#client-preview-banner").hidden=true;$("#header-public-links").hidden=false;$("#header-user-actions").hidden=true;$("#client-login-form").reset();show("client-login-view");}
async function list(table,order="created_at"){const r=await supabase.from(table).select("*").eq("client_id",client.id).order(order,{ascending:false}).limit(500);if(r.error)throw r.error;return r.data||[];}
function setSection(v){activeView=v;const m=sectionMeta[v]||sectionMeta.overview;$("#client-section-title").textContent=m[0];$("#client-section-kicker").textContent=m[1];$("#client-section-description").textContent=m[2];each(all("[data-client-view]"),b=>b.classList.toggle("active",b.dataset.clientView===v));clearClientLiveSection(v);}
function clientSkeleton() {
 return '<div class="vh-skeleton" aria-hidden="true"><div class="vh-skeleton-grid">' +
  '<div class="vh-skeleton-card"><div class="vh-skeleton-line short"></div><div class="vh-skeleton-line title"></div><div class="vh-skeleton-line medium"></div></div>' +
  '<div class="vh-skeleton-card"><div class="vh-skeleton-line short"></div><div class="vh-skeleton-line title"></div><div class="vh-skeleton-line medium"></div></div>' +
  '<div class="vh-skeleton-card"><div class="vh-skeleton-line short"></div><div class="vh-skeleton-line title"></div><div class="vh-skeleton-line medium"></div></div>' +
  '<div class="vh-skeleton-card"><div class="vh-skeleton-line short"></div><div class="vh-skeleton-line title"></div><div class="vh-skeleton-line medium"></div></div>' +
  '</div><div class="vh-skeleton-panel"><div class="vh-skeleton-line title"></div><div class="vh-skeleton-line long"></div><div class="vh-skeleton-line medium"></div><div class="vh-skeleton-line long"></div></div></div>';
}
async function render(v){
 setSection(v);const box=$("#client-view-content");box.setAttribute("aria-busy","true");box.innerHTML=clientSkeleton();
 try{
  if(v==="overview")await overview(box);
  else if(v==="company")await companyProfile(box);
  else if(v==="people")await people(box);
  else if(v==="requests")await requests(box);
  else if(v==="services")await services(box);
  else if(v==="calendar")await calendar(box);
  else if(v==="documents")await documents(box);
  else if(v==="uploads")await uploads(box);
  else if(v==="support")await support(box);
  else if(v==="updates")await updates(box);
 }catch(e){box.innerHTML='<div class="client-content-card"><span class="empty-symbol">!</span><h2>Could not load this section</h2><p>'+esc(e.message||"Please try again.")+'</p><button class="primary-button" data-retry>Try again</button></div>';}
 finally{box.removeAttribute("aria-busy");}
}
function responseRows(result, label) {
 if(!result)throw new Error(label+" could not be loaded. Please refresh and try again.");
 if(result.error)throw result.error;
 if(Array.isArray(result.data))return result.data;
 if(result.data==null)return [];
 throw new Error(label+" returned an unexpected response. Please contact Visions HR.");
}
async function overview(box){
 const [svResult,docsResult,ticketsResult,tasksResult,eventsResult,catalogResult]=await Promise.all([
  supabase.from("hr_client_services").select("service_id,status").eq("client_id",client.id).order("created_at",{ascending:false}).limit(50),
  supabase.from("hr_client_documents").select("id,requires_signature,status").eq("client_id",client.id).order("created_at",{ascending:false}).limit(100),
  supabase.from("hr_support_tickets").select("id,status").eq("client_id",client.id).order("last_message_at",{ascending:false}).limit(100),
  supabase.from("hr_client_tasks").select("id,status,visible_to_client").eq("client_id",client.id).eq("visible_to_client",true).order("due_date",{ascending:true}).limit(100),
  supabase.from("hr_client_events").select("title,description,created_at").eq("client_id",client.id).eq("visible_to_client",true).order("created_at",{ascending:false}).limit(5),
  supabase.from("hr_service_catalog").select("id,name,category").eq("is_active",true).limit(100)
 ]);
 const sv=responseRows(svResult,"Your HR services");
 const docs=responseRows(docsResult,"Your documents");
 const tickets=responseRows(ticketsResult,"Your support requests");
 const tasks=responseRows(tasksResult,"Your HR tasks");
 const events=responseRows(eventsResult,"Your latest updates");
 const catalog=responseRows(catalogResult,"The HR service catalogue");
 const serviceMap=new Map(catalog.map(x=>[x.id,x]));
 const activeServices=sv.filter(x=>x.status==="active");
 const pending=docs.filter(x=>x.requires_signature&&["shared","viewed"].includes(x.status)).length;
 const open=tickets.filter(x=>!["resolved","closed"].includes(x.status)).length;
 const taskOpen=tasks.filter(x=>!["completed","cancelled"].includes(x.status)).length;
 $("#pending-doc-count").textContent=String(pending);$("#open-ticket-count").textContent=String(open);
 $("#open-request-count").textContent=String(tickets.filter(x=>!["resolved","closed"].includes(x.status)).length);
 const recent=events;
 box.innerHTML='<div class="client-stats"><article><small>Active HR services</small><strong>'+activeServices.length+'</strong></article><article><small>Documents shared</small><strong>'+docs.filter(x=>x.status!=="draft"&&x.status!=="archived").length+'</strong></article><article><small>Needs your approval</small><strong>'+pending+'</strong></article><article><small>Open support requests</small><strong>'+open+'</strong></article></div>'+
 '<div class="client-panel-grid"><section class="client-panel"><div class="client-panel-head"><h3>Your HR services</h3><button data-client-view="services">View all →</button></div>'+(activeServices.length?'<div class="client-service-list">'+activeServices.slice(0,5).map(x=>{const service=serviceMap.get(x.service_id);return '<div><span>✓</span><strong>'+esc(service?.name||"HR service")+'</strong></div>';}).join("")+'</div>':'<p class="client-muted">Your service list will appear here when Visions HR assigns your plan.</p>')+'</section>'+
 '<section class="client-panel"><div class="client-panel-head"><h3>Action required</h3><button data-client-view="documents">Documents →</button></div>'+(pending?'<p class="client-action-note">'+pending+' document(s) need your review or signature.</p>':'<p class="client-muted">No pending document approvals.</p>')+(taskOpen?'<p class="client-action-note">'+taskOpen+' client task(s) or onboarding action(s) are open.</p>':'')+'</section></div>'+
 '<section class="client-panel"><div class="client-panel-head"><h3>Latest updates from your HR team</h3><button data-client-view="updates">See updates →</button></div>'+(recent.length?recent.map(x=>'<div class="client-update"><strong>'+esc(x.title)+'</strong><small>'+new Date(x.created_at).toLocaleString()+'</small><p>'+esc(x.description||"")+'</p></div>').join(""):'<p class="client-muted">Your team updates will appear here.</p>')+'</section>'+
 '';
}
async function services(box){
 const assigned=await list("hr_client_services");
 const ids=assigned.map(x=>x.service_id);let catalog=[];
 if(ids.length){const r=await supabase.from("hr_service_catalog").select("id,service_code,name,category,description,is_active").in("id",ids);if(r.error)throw r.error;catalog=r.data||[];}
 const allowed=new Set(["compliance-audit","compliance-calendar","hr-audit-remediation","employment-practices-risk","regulatory-monitoring","recruiting","recruitment_process_design","candidate_screening","interview_coordination","offer_administration","recruitment_reporting","background_check_coordination","training","learning_needs","supervisor_training","employee_training","harassment_prevention","manager-coaching","investigations","grievance_case_management","handbooks","employee_handbook_refresh","policy_library","policy_rollout","remote_hybrid_policy"]);
 const map=new Map(catalog.map(x=>[x.id,x]));
 const visibleAssigned=assigned.filter(x=>{const service=map.get(x.service_id);return service&&service.is_active!==false&&allowed.has(service.service_code);});
 box.innerHTML='<section class="client-panel"><div class="client-panel-head"><div><h3>Services provided to your organization</h3><small>'+badgeClient(client.status)+'</small></div><button class="client-action-button small" data-new-request="service_change">＋ Request a service</button></div>'+(visibleAssigned.length?'<div class="client-service-cards">'+visibleAssigned.map(x=>{const s=map.get(x.service_id)||{};return '<article><small>'+esc(s.category||"HR support")+'</small><h3>'+esc(s.name||"HR service")+'</h3><p>'+esc(s.description||x.service_notes||"Your Visions HR team will coordinate this service with you.")+'</p>'+badgeClient(x.status)+'</article>';}).join("")+'</div>':'<div class="client-content-card compact"><span class="empty-symbol">✧</span><h2>Service details coming soon</h2><p>Your assigned HR services will be listed here once your account manager completes setup.</p></div>')+'</section><p class="client-muted">Questions about your service scope or retainer? Contact your Visions HR representative.</p>';
}
function badgeClient(v){const c=String(v||"unknown").toLowerCase().replace(/[^a-z0-9_-]/g,"-");return '<span class="client-pill '+c+'">'+esc(String(v||"unknown").replace(/_/g," "))+'</span>';}
async function documents(box){
 const docs=await list("hr_client_documents");const signatures=await supabase.from("hr_document_signatures").select("document_id,action").eq("client_id",client.id).eq("signer_user_id",user.id);
 if(signatures.error)throw signatures.error;const signed=new Set((signatures.data||[]).map(x=>x.document_id));
 const visible=docs.filter(x=>x.status!=="draft"&&x.status!=="archived");
 $("#pending-doc-count").textContent=String(visible.filter(x=>x.requires_signature&&["shared","viewed"].includes(x.status)&&!signed.has(x.id)).length);
 box.innerHTML='<section class="client-panel"><div class="client-panel-head"><h3>Documents shared with your organization</h3><span>'+visible.length+' records</span></div>'+(visible.length?'<div class="client-doc-list">'+visible.map(d=>'<article><div class="client-doc-icon">▤</div><div class="client-doc-main"><strong>'+esc(d.title)+'</strong><small>'+esc(d.description||d.file_name||"Shared by Visions HR")+'</small><div class="client-doc-meta">'+badgeClient(d.category)+' '+badgeClient(d.status)+(d.due_at?'<small>Due '+date(d.due_at)+'</small>':"")+'</div></div><div class="client-doc-actions"><button class="client-outline-button" data-download-doc="'+d.id+'">Open file</button>'+(d.requires_signature&&!signed.has(d.id)&&["shared","viewed"].includes(d.status)?'<button class="client-action-button" data-sign-doc="'+d.id+'">'+(d.signature_action==="approved"?"Review & approve":"Review & sign")+'</button>':(signed.has(d.id)?'<span class="client-signed-state">✓ Recorded</span>':""))+'</div></article>').join("")+'</div>':'<div class="client-content-card compact"><span class="empty-symbol">▤</span><h2>No documents shared yet</h2><p>Files, agreements, policies and HR resources shared by your Visions HR team will be available here.</p></div>')+'</section><p class="client-muted">Signed or approved records are retained in your document history. Contact your representative if a document needs to be corrected or reissued.</p>';
}
async function downloadDoc(id){
 const r=await supabase.from("hr_client_documents").select("*").eq("id",id).single();if(r.error)throw r.error;
 const d=r.data;if(!d.file_path)throw new Error("This document has no file attached.");
 const s=await supabase.storage.from(bucket).createSignedUrl(d.file_path,600);if(s.error)throw s.error;
 window.open(s.data.signedUrl,"_blank","noopener");
 if(d.status==="shared")await supabase.from("hr_client_documents").update({status:"viewed"}).eq("id",d.id);
 await log("open_client_document","hr_client_document",d.id,{title:d.title});
}
async function signDoc(id){
 const r=await supabase.from("hr_client_documents").select("*").eq("id",id).single();if(r.error)throw r.error;const d=r.data;
 const verb=d.signature_action==="approved"?"approve and acknowledge":"sign";
 $("#client-modal-root").innerHTML='<div class="client-modal-backdrop"><section class="client-modal"><header><div><p class="eyebrow">DOCUMENT APPROVAL</p><h2>'+esc(d.title)+'</h2></div><button data-client-modal-close>×</button></header><p>'+esc(d.description||"Please review this document before confirming.")+'</p><div class="client-consent-text">By selecting the confirmation below, I confirm that I have reviewed the document and intend to '+verb+' it on behalf of my organization, subject to my authority to do so.</div><form id="sign-form"><label for="signer-name">Your full legal name</label><input id="signer-name" name="name" value="'+esc(profile.full_name||"")+'" required><label class="client-check"><input type="checkbox" name="consent" required> I have reviewed this document and agree to '+verb+' it.</label><p class="client-muted">The portal records your name, account, action and timestamp. Keep a copy of the document for your records.</p><div class="client-modal-actions"><button type="button" data-client-modal-close class="client-outline-button">Cancel</button><button type="submit" class="client-action-button">Confirm '+(d.signature_action==="approved"?"approval":"signature")+'</button></div></form></section></div>';
 $("#sign-form").addEventListener("submit",async e=>{
  e.preventDefault();const b=e.submitter;if(b)b.disabled=true;
  try{
   const name=new FormData(e.currentTarget).get("name").trim();
   const action=d.signature_action==="approved"?"approved":"signed";
   const consent="I have reviewed "+d.title+" and confirm that I "+(action==="approved"?"approve and acknowledge":"sign and agree to")+" this document.";
   const saved=await supabase.from("hr_document_signatures").insert({document_id:d.id,client_id:client.id,signer_user_id:user.id,signer_name:name,action,consent_text:consent,signer_email:profile.email});
   if(saved.error)throw saved.error;
   await log(action==="approved"?"approve_client_document":"sign_client_document","hr_client_document",d.id,{action});
   $("#client-modal-root").innerHTML="";toast(action==="approved"?"Approval recorded.":"Signature recorded.");await documents($("#client-view-content"));
  }catch(x){toast(x.message||"Your approval could not be saved.",true);if(b)b.disabled=false;}
 });
}
async function uploads(box){
 const records=await list("hr_client_uploads");
 const requestRows=await supabase.from("hr_client_requests").select("id,request_number,subject,status").eq("client_id",client.id).not("status","in","(completed,cancelled)").order("created_at",{ascending:false}).limit(100);
 if(requestRows.error)throw requestRows.error;
 box.innerHTML='<section class="client-panel"><div class="client-panel-head"><h3>Send a file securely to Visions HR</h3><span>Private file exchange</span></div><p class="client-muted">Use this area to send employee records, forms, policies, rosters or other HR documents. You can attach a file to an open HR request so your service team can find it quickly.</p><form id="client-upload-form" class="client-upload-form"><label for="client-upload-file">Choose a file</label><input id="client-upload-file" name="file" type="file" required><label for="client-upload-request">Attach to an HR request (optional)</label><select id="client-upload-request" name="request_id"><option value="">General file submission</option>'+(requestRows.data||[]).map(x=>'<option value="'+esc(x.id)+'">#'+esc(x.request_number)+' · '+esc(x.subject)+'</option>').join("")+'</select><label for="client-upload-note">What is this file for?</label><textarea id="client-upload-note" name="description" placeholder="Add a short note for your HR representative…"></textarea><button type="submit" class="client-action-button">Upload securely to Visions HR</button></form></section><section class="client-panel"><div class="client-panel-head"><h3>Your upload history</h3><span>'+records.length+' files</span></div>'+(records.length?'<div class="client-doc-list">'+records.map(x=>'<article><div class="client-doc-icon">↑</div><div class="client-doc-main"><strong>'+esc(x.file_name)+'</strong><small>'+esc(x.description||"No note")+' · '+date(x.created_at)+'</small><div>'+badgeClient(x.review_status)+'</div></div></article>').join("")+'</div>':'<p class="client-muted">Your submitted files will be listed here.</p>')+'</section>';
 $("#client-upload-form").addEventListener("submit",uploadFile);
}
async function uploadFile(e){
 e.preventDefault();const form=e.currentTarget,b=e.submitter;if(b)b.disabled=true;let path="";
 try{
  const file=$("#client-upload-file").files[0];if(!file)throw new Error("Choose a file first.");if(file.size>50*1024*1024)throw new Error("Files must be 50 MB or smaller.");
  const id=crypto.randomUUID(),safe=file.name.replace(/[^a-zA-Z0-9._-]/g,"_");
  path=client.id+"/client-uploads/"+id+"-"+safe;
  const up=await supabase.storage.from(bucket).upload(path,file,{contentType:file.type||"application/octet-stream"});if(up.error)throw up.error;
  const result=await supabase.from("hr_client_uploads").insert({client_id:client.id,request_id:$("#client-upload-request")?.value||null,file_path:path,file_name:file.name,mime_type:file.type||"application/octet-stream",size_bytes:file.size,description:$("#client-upload-note").value.trim(),uploaded_by:user.id});
  if(result.error)throw result.error;
  await log("upload_file_to_hr","hr_client_upload",id,{file_name:file.name});
  toast("File securely sent to your Visions HR team.");await uploads($("#client-view-content"));
 }catch(x){if(path)await supabase.storage.from(bucket).remove([path]);toast(x.message||"Upload failed.",true);if(b)b.disabled=false;}
}
async function support(box){
 const tickets=await list("hr_support_tickets","last_message_at");
 $("#open-ticket-count").textContent=String(tickets.filter(x=>!["resolved","closed"].includes(x.status)).length);
 const selected=tickets.find(x=>x.id===activeTicketId)||tickets[0]||null;activeTicketId=selected?.id||null;
 box.innerHTML='<section class="client-support-layout"><div class="client-panel client-ticket-list"><div class="client-panel-head"><h3>Your requests</h3><button class="client-action-button small" data-new-support>＋ New request</button></div>'+(tickets.length?tickets.map(t=>'<button class="client-ticket '+(selected?.id===t.id?"selected":"")+'" data-select-ticket="'+t.id+'"><strong>#'+t.ticket_number+' · '+esc(t.subject)+'</strong><small>'+dt(t.last_message_at)+'</small>'+badgeClient(t.status)+'</button>').join(""):'<p class="client-muted">You have not sent a support request yet.</p>')+'</div><div class="client-panel client-ticket-thread">'+(selected?await threadHtml(selected):'<div class="client-content-card compact"><span class="empty-symbol">✉</span><h2>How can we help?</h2><p>Open a support request and your Visions HR team will respond here.</p><button class="client-action-button" data-new-support>Start a conversation</button></div>')+'</div></section>';
 if(selected)$("#client-reply-form")?.addEventListener("submit",replyToTicket);
}
async function threadHtml(ticket){
 const r=await supabase.from("hr_support_messages").select("*").eq("ticket_id",ticket.id).order("created_at");if(r.error)throw r.error;
 const messages=r.data||[];
 return '<div class="client-panel-head"><div><p class="eyebrow">REQUEST #'+ticket.ticket_number+'</p><h3>'+esc(ticket.subject)+'</h3><small>'+esc(ticket.category)+' · '+badgeClient(ticket.status)+'</small></div></div><div class="client-message-list">'+messages.map(m=>'<article class="'+(m.sender_id===user.id?"mine":"theirs")+'"><div><strong>'+esc(m.sender_id===user.id?"You":m.sender_name||"Visions HR")+'</strong><small>'+dt(m.created_at)+'</small></div><p>'+esc(m.body)+'</p></article>').join("")+'</div>'+(["resolved","closed"].includes(ticket.status)?'<div class="client-muted">This request is marked '+esc(ticket.status)+'. Start a new request if you need further assistance.</div>':'<form id="client-reply-form"><textarea name="body" placeholder="Write a message to your HR team…" required></textarea><button type="submit" class="client-action-button">Send message</button></form>');
}
async function newSupport(){
 $("#client-modal-root").innerHTML='<div class="client-modal-backdrop"><section class="client-modal"><header><div><p class="eyebrow">VISIONS HR SUPPORT</p><h2>Start a support request</h2></div><button data-client-modal-close>×</button></header><form id="new-support-form"><label>Subject</label><input name="subject" required placeholder="How can we help?"><label>What is this about?</label><select name="category"><option value="general">General HR question</option><option value="compliance">HR compliance</option><option value="employee_relations">Employee relations</option><option value="recruiting">Recruiting and hiring</option><option value="onboarding">Employee onboarding</option><option value="offboarding">Employee separation / offboarding</option><option value="policies">Policies and handbook</option><option value="payroll_benefits">Payroll or benefits coordination</option><option value="documents">Documents and approvals</option><option value="other">Other</option></select><label>Details</label><textarea name="body" required placeholder="Describe your question or request…"></textarea><div class="client-modal-actions"><button type="button" data-client-modal-close class="client-outline-button">Cancel</button><button type="submit" class="client-action-button">Send request</button></div></form></section></div>';
 $("#new-support-form").addEventListener("submit",async e=>{
  e.preventDefault();const b=e.submitter;if(b)b.disabled=true;try{
   const sessionUser=await assertClientSession();
   const v=Object.fromEntries(new FormData(e.currentTarget).entries());
   const t=await supabase.from("hr_support_tickets").insert({client_id:client.id,subject:v.subject,category:v.category,status:"new",priority:"normal",created_by:sessionUser.id}).select().single();if(t.error)throw t.error;
   const m=await supabase.from("hr_support_messages").insert({ticket_id:t.data.id,sender_id:sessionUser.id,sender_name:profile.full_name||profile.email,body:v.body,is_internal:false});if(m.error)throw m.error;
   await log("create_support_ticket","hr_support_ticket",t.data.id,{category:v.category});$("#client-modal-root").innerHTML="";activeTicketId=t.data.id;toast("Support request sent to your HR team.");await support($("#client-view-content"));
  }catch(x){toast(x.message||"Could not create support request.",true);if(b)b.disabled=false;}
 });
}
async function replyToTicket(e){
 e.preventDefault();const b=e.submitter;if(b)b.disabled=true;try{
  const sessionUser=await assertClientSession();
  const body=new FormData(e.currentTarget).get("body");
  const r=await supabase.from("hr_support_messages").insert({ticket_id:activeTicketId,sender_id:sessionUser.id,sender_name:profile.full_name||profile.email,body,is_internal:false});if(r.error)throw r.error;
  await log("reply_support_ticket","hr_support_ticket",activeTicketId,{});
  toast("Message sent.");await support($("#client-view-content"));
 }catch(x){toast(x.message||"Message could not be sent.",true);if(b)b.disabled=false;}
}
async function updates(box){
 const [tasks,events]=await Promise.all([list("hr_client_tasks","due_date"),list("hr_client_events")]);
 const visibleTasks=tasks.filter(x=>x.visible_to_client),visibleEvents=events.filter(x=>x.visible_to_client);
 box.innerHTML='<section class="client-panel"><div class="client-panel-head"><h3>Shared action items</h3><span>'+visibleTasks.filter(x=>x.status!=="completed").length+' open</span></div>'+(visibleTasks.length?'<div class="client-task-list">'+visibleTasks.map(t=>'<article><div><strong>'+esc(t.title)+'</strong><small>'+esc(t.description||"")+'</small></div><div>'+badgeClient(t.status)+'<small>'+(t.due_date?"Due "+date(t.due_date):"")+'</small></div></article>').join("")+'</div>':'<p class="client-muted">No action items have been shared with your organization.</p>')+'</section><section class="client-panel"><div class="client-panel-head"><h3>Updates from Visions HR</h3></div>'+(visibleEvents.length?visibleEvents.map(x=>'<div class="client-update"><strong>'+esc(x.title)+'</strong><small>'+dt(x.created_at)+'</small><p>'+esc(x.description||"")+'</p></div>').join(""):'<p class="client-muted">No new updates at this time.</p>')+'</section>';
}

async function companyProfile(box){
 const c=client;
 box.innerHTML='<section class="client-panel"><div class="client-panel-head"><h3>Organization details</h3><span>'+badgeClient(c.status)+'</span></div><div class="client-profile-grid">'+[
  ["Legal name",c.legal_name],["Display name",c.display_name],["Industry",c.industry],["Website",c.website],["Main phone",c.main_phone],["Main email",c.main_email],["Business address",c.address],["Service plan",c.service_plan],["Contract start",date(c.contract_start)],["Contract end",date(c.contract_end)]
 ].map(([label,value])=>'<div><small>'+esc(label)+'</small><strong>'+esc(value||"Not provided")+'</strong></div>').join("")+'</div><div class="client-form-actions"><button class="client-action-button" data-new-request="company_profile">Request a company profile change</button></div></section><section class="client-panel"><div class="client-panel-head"><h3>Portal access contacts</h3><span>'+clientLinks.filter(x=>x.email!=="client-preview@visionhr-demo.invalid").length+' linked contact(s)</span></div><p class="client-muted">Your organization’s portal access is managed by Visions HR. Ask your account representative to add or remove authorized contacts.</p>'+clientLinks.filter(x=>x.email!=="client-preview@visionhr-demo.invalid").map(x=>'<div class="client-contact-row"><strong>'+esc(x.contact_name||x.email||"Portal contact")+'</strong><small>'+esc(x.email||"")+'</small>'+(x.is_primary?'<span class="client-pill active">Primary contact</span>':"")+'</div>').join("")+'</section><p class="client-muted">For your security, company details are read-only in the portal. Submit a request to change legal, billing or contact information so your HR team can verify and update the client record.</p>';
}
async function people(box){
 const r=await supabase.from("hr_client_employees").select("id,employee_number,first_name,last_name,work_email,department,job_title,employment_type,employment_status,hire_date,separation_date,work_location,manager_name").eq("client_id",client.id).order("last_name",{ascending:true}).limit(500);
 if(r.error)throw r.error;const rows=r.data||[];
 box.innerHTML='<section class="client-panel"><div class="client-panel-head"><div><h3>Employee directory</h3><small>'+rows.length+' employee record(s) · '+rows.filter(x=>x.employment_status==="active").length+' active</small></div><button class="client-action-button small" data-new-request="new_hire">＋ Request new hire</button></div><input id="employee-directory-search" class="client-search" type="search" placeholder="Search name, department or job title"><div class="client-employee-list" id="client-employee-list">'+(rows.length?rows.map(x=>'<article data-employee-search="'+esc([x.first_name,x.last_name,x.employee_number,x.work_email,x.department,x.job_title].join(" ").toLowerCase())+'"><div class="client-employee-avatar">'+esc((x.first_name||"?").slice(0,1)+(x.last_name||"").slice(0,1))+'</div><div class="client-employee-info"><strong>'+esc(x.first_name+" "+x.last_name)+'</strong><small>'+esc(x.job_title||"Role not set")+' · '+esc(x.department||"Unassigned department")+'</small><small>'+esc(x.work_email||"No work email")+(x.employee_number?" · ID "+esc(x.employee_number):"")+'</small></div><div class="client-employee-status">'+badgeClient(x.employment_status)+'<small>'+esc(x.employment_type||"")+'</small></div></article>').join(""):'<div class="client-content-card compact"><span class="empty-symbol">♙</span><h2>No employee records yet</h2><p>Your Visions HR team will populate this directory as employee records are onboarded. Submit a new-hire request to get started.</p><button class="client-action-button" data-new-request="new_hire">Request a new hire</button></div>')+'</div><div class="client-form-actions"><button class="client-outline-button" data-new-request="employee_change">Request employee record change</button><button class="client-outline-button" data-new-request="offboarding">Start offboarding</button></div></section><p class="client-muted">This directory contains work-related records shared for HR service delivery. Sensitive personal identifiers and confidential employee case files are not displayed here.</p>';
 $("#employee-directory-search")?.addEventListener("input",e=>{$each(all("#client-employee-list [data-employee-search]"),row=>{row.hidden=!row.dataset.employeeSearch.includes(e.target.value.trim().toLowerCase());});});
}
const requestTypes=[
 ["new_hire","New hire / employee onboarding"],["offboarding","Employee separation / offboarding"],["employee_change","Employee data or job change"],
 ["recruiting","Recruitment / job requisition"],["payroll","Payroll change or payroll support"],["timekeeping","Timekeeping / attendance"],
 ["leave_accommodation","Leave / accommodation request"],["benefits","Benefits administration"],["employee_relations","Employee relations / workplace issue"],
 ["policy_handbook","Policy / employee handbook"],["compliance","Compliance / audit support"],["training","Training / manager coaching"],
 ["service_change","Add or change an HR service"],["company_profile","Company profile / authorized contact change"],["general","General HR request"]
];
async function requests(box){
 const r=await supabase.from("hr_client_requests").select("id,request_number,request_type,subject,description,priority,status,requested_for_date,employee_name,employee_email,created_at,updated_at").eq("client_id",client.id).order("created_at",{ascending:false}).limit(250);
 if(r.error)throw r.error;const rows=r.data||[];
 const open=rows.filter(x=>!["completed","cancelled"].includes(x.status)).length;$("#open-request-count").textContent=String(open);
 const selected=rows.find(x=>x.id===activeRequestId)||null;
 box.innerHTML='<section class="client-panel"><div class="client-panel-head"><div><h3>Your HR requests</h3><small>'+rows.length+' request(s) · '+open+' active</small></div><button class="client-action-button" data-new-request>＋ New HR request</button></div>'+(rows.length?'<div class="client-request-list">'+rows.map(x=>'<button class="client-request-row '+(selected?.id===x.id?"selected":"")+'" data-select-request="'+x.id+'"><div><strong>#'+esc(x.request_number)+' · '+esc(x.subject)+'</strong><small>'+esc(requestTypes.find(t=>t[0]===x.request_type)?.[1]||x.request_type)+' · '+date(x.created_at)+'</small></div><div>'+badgeClient(x.status)+' '+badgeClient(x.priority)+'</div></button>').join("")+'</div>':'<div class="client-content-card compact"><span class="empty-symbol">↗</span><h2>No HR requests yet</h2><p>Submit onboarding, offboarding, recruiting, payroll, leave, benefits or other HR requests here. Your team will track progress in this workspace.</p><button class="client-action-button" data-new-request>Start your first request</button></div>')+'</section>'+(selected?'<section class="client-panel">'+await requestThreadHtml(selected)+'</section>':"");
}
async function requestThreadHtml(row){
 const messages=await supabase.from("hr_client_request_messages").select("id,sender_id,sender_name,body,created_at").eq("request_id",row.id).order("created_at",{ascending:true});
 if(messages.error)throw messages.error;
 return '<div class="client-request-detail-head"><div><p class="eyebrow">REQUEST #'+esc(row.request_number)+'</p><h3>'+esc(row.subject)+'</h3><small>'+esc(requestTypes.find(t=>t[0]===row.request_type)?.[1]||row.request_type)+' · '+badgeClient(row.status)+' '+badgeClient(row.priority)+'</small></div><span class="client-muted">Submitted '+date(row.created_at)+'</span></div><p class="client-request-description">'+esc(row.description||"No additional details.")+'</p>'+(row.employee_name?'<p class="client-muted">Employee: '+esc(row.employee_name)+(row.employee_email?" · "+esc(row.employee_email):"")+'</p>':"")+(row.requested_for_date?'<p class="client-muted">Requested date: '+date(row.requested_for_date)+'</p>':"")+'<div class="client-message-list">'+(messages.data||[]).map(m=>'<article class="'+(m.sender_id===user.id?"mine":"theirs")+'"><div><strong>'+esc(m.sender_id===user.id?"You":m.sender_name||"Visions HR")+'</strong><small>'+dt(m.created_at)+'</small></div><p>'+esc(m.body)+'</p></article>').join("")+'</div>'+(!["completed","cancelled"].includes(row.status)?'<form id="client-request-reply-form"><textarea name="body" placeholder="Add information or reply to your HR team…" required></textarea><button type="submit" class="client-action-button">Send update</button></form>':'<p class="client-muted">This request is '+esc(row.status)+'. Create a new request if further work is needed.</p>');
}
function openRequestForm(prefillType="general"){
 const types=requestTypes.map(([value,label])=>'<option value="'+value+'"'+(prefillType===value?" selected":"")+'>'+esc(label)+'</option>').join("");
 $("#client-modal-root").innerHTML='<div class="client-modal-backdrop"><section class="client-modal"><header><div><p class="eyebrow">VISIONS HR REQUEST CENTER</p><h2>Submit an HR request</h2></div><button data-client-modal-close>×</button></header><p>Send a structured request to your HR service team. Your request number and status will be available in the portal.</p><form id="new-client-request-form"><label for="request-type">Request category</label><select id="request-type" name="request_type">'+types+'</select><label for="request-subject">Request subject</label><input id="request-subject" name="subject" required maxlength="180" placeholder="Give this request a clear title"><div class="client-form-grid"><div><label for="request-employee">Employee name (if applicable)</label><input id="request-employee" name="employee_name" maxlength="140"></div><div><label for="request-employee-email">Employee work email</label><input id="request-employee-email" name="employee_email" type="email" maxlength="180"></div><div><label for="request-date">Requested effective / due date</label><input id="request-date" name="requested_for_date" type="date"></div><div><label for="request-priority">Priority</label><select id="request-priority" name="priority"><option value="normal">Normal</option><option value="high">High · time-sensitive</option></select></div><div><label for="request-department">Department</label><input id="request-department" name="department"></div><div><label for="request-job-title">Job title / position</label><input id="request-job-title" name="job_title"></div><div><label for="request-location">Work location</label><input id="request-location" name="work_location"></div><div><label for="request-manager">Manager / contact</label><input id="request-manager" name="manager_contact"></div></div><label for="request-details">Details and instructions</label><textarea id="request-details" name="description" required placeholder="Describe what you need, relevant dates and any next steps. For sensitive employee matters, share only the minimum necessary information and send supporting documents through secure upload."></textarea><div class="client-modal-actions"><button type="button" data-client-modal-close class="client-outline-button">Cancel</button><button type="submit" class="client-action-button">Submit request</button></div></form></section></div>';
 $("#new-client-request-form").addEventListener("submit",submitClientRequest);
}
async function submitClientRequest(e){
 e.preventDefault();const b=e.submitter;if(b)b.disabled=true;
 try{
  const sessionUser=await assertClientSession();
  const v=Object.fromEntries(new FormData(e.currentTarget).entries());
  const row={client_id:client.id,request_type:v.request_type,subject:v.subject.trim(),description:v.description.trim(),priority:v.priority,requested_for_date:v.requested_for_date||null,employee_name:v.employee_name.trim(),employee_email:v.employee_email.trim(),payload:{department:v.department,job_title:v.job_title,work_location:v.work_location,manager_contact:v.manager_contact},submitted_by:sessionUser.id};
  const saved=await supabase.from("hr_client_requests").insert(row).select("id,request_number").single();if(saved.error)throw saved.error;
  const initialMessage=await supabase.from("hr_client_request_messages").insert({request_id:saved.data.id,sender_id:sessionUser.id,sender_name:profile.full_name||"Client contact",body:v.description.trim()});
  if(initialMessage.error)console.warn("Initial request message could not be added",initialMessage.error.message);
  await log("submit_hr_request","hr_client_request",saved.data.id,{request_type:v.request_type,request_number:saved.data.request_number});
  $("#client-modal-root").innerHTML="";activeRequestId=saved.data.id;toast("HR request submitted. Your request number is #"+saved.data.request_number+".");await requests($("#client-view-content"));
 }catch(x){toast(x.message||"The HR request could not be submitted.",true);if(b)b.disabled=false;}
}
async function replyToClientRequest(e){
 e.preventDefault();const b=e.submitter;if(b)b.disabled=true;
 try{
  const sessionUser=await assertClientSession();
  const body=new FormData(e.currentTarget).get("body").trim();if(!body)throw new Error("Enter a message first.");
  const r=await supabase.from("hr_client_request_messages").insert({request_id:activeRequestId,sender_id:sessionUser.id,sender_name:profile.full_name||"Client contact",body});
  if(r.error)throw r.error;await log("reply_hr_request","hr_client_request",activeRequestId,{});
  toast("Update sent to your HR team.");await requests($("#client-view-content"));
 }catch(x){toast(x.message||"Your update could not be sent.",true);if(b)b.disabled=false;}
}
async function calendar(box){
 const [events,tasks]=await Promise.all([
  supabase.from("hr_client_calendar_items").select("id,title,description,event_type,starts_at,due_at,status,location").eq("client_id",client.id).order("due_at",{ascending:true}).limit(250),
  supabase.from("hr_client_tasks").select("id,title,description,status,phase,priority,due_date").eq("client_id",client.id).eq("visible_to_client",true).order("due_date",{ascending:true}).limit(250)
 ]);
 if(events.error)throw events.error;if(tasks.error)throw tasks.error;
 const items=[...(events.data||[]).map(x=>({...x,kind:"calendar",when:x.due_at||x.starts_at})),...(tasks.data||[]).map(x=>({...x,kind:"task",when:x.due_date}))].sort((a,b)=>new Date(a.when||"2999-12-31")-new Date(b.when||"2999-12-31"));
 box.innerHTML='<section class="client-panel"><div class="client-panel-head"><h3>Upcoming HR dates and shared actions</h3><span>'+items.length+' items</span></div>'+(items.length?'<div class="client-calendar-list">'+items.map(x=>'<article><div class="client-calendar-date"><strong>'+esc(x.when?new Date(x.when).getDate():"—")+'</strong><small>'+esc(x.when?new Date(x.when).toLocaleDateString(undefined,{month:"short"}):"No date")+'</small></div><div class="client-calendar-info"><strong>'+esc(x.title)+'</strong><small>'+esc(x.kind==="task"?"Shared action · "+x.phase:"HR calendar · "+x.event_type)+'</small><p>'+esc(x.description||"")+'</p>'+(x.location?'<small>'+esc(x.location)+'</small>':"")+'</div><div>'+badgeClient(x.status)+(x.kind==="task"?'<small>'+badgeClient(x.priority)+'</small>':"")+'</div></article>').join("")+'</div>':'<div class="client-content-card compact"><span class="empty-symbol">▦</span><h2>No calendar items yet</h2><p>Your HR team will share payroll, compliance, renewal, training and onboarding dates here.</p></div>')+'</section><p class="client-muted">For a new date or a change to an upcoming deadline, send a request through the HR request center.</p>';
}

document.addEventListener("click",async e=>{
 try{
  const nav=e.target.closest("[data-client-view]");if(nav){await render(nav.dataset.clientView);return;}
  const newReq=e.target.closest("[data-new-request]");if(newReq){openRequestForm(newReq.dataset.newRequest||"general");return;}
  const selectReq=e.target.closest("[data-select-request]");if(selectReq){activeRequestId=selectReq.dataset.selectRequest;await requests($("#client-view-content"));return;}
  if(e.target.closest("[data-client-modal-close]")){$("#client-modal-root").innerHTML="";return;}
  const download=e.target.closest("[data-download-doc]");if(download){await downloadDoc(download.dataset.downloadDoc);return;}
  const sign=e.target.closest("[data-sign-doc]");if(sign){await signDoc(sign.dataset.signDoc);return;}
  const ticket=e.target.closest("[data-select-ticket]");if(ticket){activeTicketId=ticket.dataset.selectTicket;await support($("#client-view-content"));return;}
  if(e.target.closest("[data-new-support]")){await newSupport();return;}
  if(e.target.closest("[data-retry]"))await render(activeView);
 }catch(x){toast(x.message||"Could not complete the action.",true);}
});
$("#client-login-form").addEventListener("submit",login);
$("#client-forgot-toggle").addEventListener("click",()=>{$("#client-password-help-form").hidden=false;$("#client-login-form").hidden=true;errorMessage("#client-help-message","");});
$("#client-help-cancel").addEventListener("click",()=>{$("#client-password-help-form").hidden=true;$("#client-login-form").hidden=false;});
$("#client-password-help-form").addEventListener("submit",async e=>{
 e.preventDefault();errorMessage("#client-help-message","");const b=e.submitter;if(b)b.disabled=true;
 try{const response=await fetch("/api/admin-users?passwordHelpRequest=1",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({organizationName:$("#client-help-organization").value.trim(),email:$("#client-help-email").value.trim().toLowerCase()}),cache:"no-store"});
 const data=await response.json();if(!response.ok||!data.ok)throw new Error(data.error||"The request could not be submitted.");
 errorMessage("#client-help-message",data.message||"If the details match a registered client account, your request has been sent to Admin for review.");$("#client-help-message").classList.remove("error-message");$("#client-help-message").classList.add("success-message");e.target.reset();
 }catch(error){errorMessage("#client-help-message",error.message||"Password assistance is unavailable.");}finally{if(b)b.disabled=false;}
});
$("#client-preview-form").addEventListener("submit",startClientPreview);
$("#client-preview-signout").addEventListener("click",signout);
$("#client-password-form").addEventListener("submit",changePassword);
$("#client-signout").addEventListener("click",signout);
$("#client-preview-exit").addEventListener("click",signout);
document.addEventListener("submit",async e=>{
 if(e.target.matches("#client-request-reply-form")){await replyToClientRequest(e);}
});
async function init(){
 $("#client-year").textContent=String(new Date().getFullYear());
 try{
  await setup();const s=(await supabase.auth.getSession()).data.session;
  if(s){try{await loadProfile();if(profile.must_change_password||new URLSearchParams(location.search).get("passwordRecovery")==="1"){show("client-password-view");}else await enter();return;}catch(e){await supabase.auth.signOut();show("client-login-view");errorMessage("#client-login-error",e.message);return;}}
  show("client-login-view");
 }catch(e){show("client-login-view");errorMessage("#client-login-error",e.message||"Could not connect to client access.");}
}
init();
