import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/+esm";

const $ = (selector, root = document) => root.querySelector(selector);
const all = (selector, root = document) => Array.from(root.querySelectorAll(selector));
function each(items, callback) {
  let list = [];
  if (Array.isArray(items)) list = items;
  else if (items && typeof Symbol !== "undefined" && items[Symbol.iterator]) list = Array.from(items);
  else if (items && typeof items === "object") list = Object.values(items);
  for (let index = 0; index < list.length; index += 1) callback(list[index], index, list);
}
const BUCKET = "visionhr-client-files";
const table = {
  clients: "hr_clients", portalUsers: "hr_client_portal_users", catalog: "hr_service_catalog",
  services: "hr_client_services", tasks: "hr_client_tasks", documents: "hr_client_documents",
  signatures: "hr_document_signatures", tickets: "hr_support_tickets",
  messages: "hr_support_messages", events: "hr_client_events",
  employees: "hr_client_employees", requests: "hr_client_requests",
  requestMessages: "hr_client_request_messages", requestNotes: "hr_client_request_notes",
  calendar: "hr_client_calendar_items", uploads: "hr_client_uploads"
};
const meta = {
  dashboard:["Overview","Your client relationships, service delivery and open support requests.","CLIENT OPERATIONS"],
  clients:["Client accounts","Onboard, support and offboard organizations receiving HR services.","CLIENT MANAGEMENT"],
  lifecycle:["Onboarding & offboarding","Coordinate client setup, ongoing deliverables and orderly service transitions.","SERVICE DELIVERY"],
  documents:["Documents & approvals","Share client-specific files, policies, agreements and signature requests.","DOCUMENT CONTROL"],
  uploads:["Incoming client files","Review files securely submitted by clients through their portal.","SECURE FILE EXCHANGE"],
  support:["Support inbox","Manage client questions, requests and conversations from the client portal.","CLIENT SUPPORT"],
  requests:["Client HR requests","Triage structured client work requests, respond, assign ownership and track delivery.","REQUEST CENTER"],
  employees:["Employee directory","Maintain client employee records used in HR outsourcing services.","WORKFORCE RECORDS"],
  calendar:["HR calendar","Manage client-visible payroll, compliance, renewal and HR service dates.","CLIENT CALENDAR"],
  services:["HR services","Maintain the services and capabilities available to your clients.","SERVICE CATALOG"],
  activity:["Client activity","Review lifecycle events and important client account changes.","ACCOUNT HISTORY"],
  detail:["Client workspace","Manage the service relationship and client portal.","CLIENT WORKSPACE"]
};
let supabase,currentUser,currentProfile,currentView="dashboard",activeClientId=null,clientTab="overview",activeTicketId=null,toastTimer;
let liveChannel=null,liveTimer=null,liveUnread=0,liveNotices=[],liveRefreshPending=false;

function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function initials(v){return String(v||"VH").trim().split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase();}
function date(v){if(!v)return "—";const d=new Date(v);return Number.isNaN(d.getTime())?"—":d.toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"});}
function dt(v){if(!v)return "—";const d=new Date(v);return Number.isNaN(d.getTime())?"—":d.toLocaleString(undefined,{month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"});}
function dtInput(v){if(!v)return "";const d=new Date(v);return Number.isNaN(d.getTime())?"":new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
function cash(v){return new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0}).format(Number(v||0));}
function badge(v){const c=String(v||"unknown").toLowerCase().replace(/[^a-z0-9_-]/g,"-");return '<span class="pill '+c+'">'+esc(String(v||"unknown").replace(/_/g," "))+'</span>';}
function toast(msg,error=false){const el=$("#toast");el.textContent=msg;el.classList.toggle("error",error);el.classList.add("visible");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("visible"),3800);}

const crmLiveSections = {
 hr_clients:"clients", hr_client_portal_users:"clients", hr_client_services:"services",
 hr_client_tasks:"lifecycle", hr_client_documents:"documents", hr_document_signatures:"documents",
 hr_client_calendar_items:"calendar", hr_client_requests:"requests",
 hr_client_request_messages:"requests", hr_client_request_notes:"requests",
 hr_client_employees:"employees", hr_client_uploads:"uploads", hr_client_events:"activity",
 hr_support_tickets:"support", hr_support_messages:"support", hr_service_catalog:"services"
};
const crmLiveLabels = {
 hr_clients:"client account", hr_client_portal_users:"portal access", hr_client_services:"HR service",
 hr_client_tasks:"HR task", hr_client_documents:"document", hr_document_signatures:"document approval",
 hr_client_calendar_items:"calendar item", hr_client_requests:"HR request",
 hr_client_request_messages:"request message", hr_client_request_notes:"internal request note",
 hr_client_employees:"employee record", hr_client_uploads:"client file",
 hr_client_events:"client activity", hr_support_tickets:"support ticket",
 hr_support_messages:"support message", hr_service_catalog:"service catalogue"
};
function mountCrmLiveTools(){
 const host=$(".topbar-right");
 if(!host||$("#vh-crm-live-tools"))return;
 host.insertAdjacentHTML("beforeend",
  '<div id="vh-crm-live-tools" class="vh-live-tools">'+
   '<span id="vh-crm-live-status" class="vh-live-status is-connecting"><i></i><span>Connecting</span></span>'+
   '<button id="vh-crm-live-toggle" class="vh-live-trigger" type="button" aria-label="Open live notifications" aria-expanded="false">'+
    '<span aria-hidden="true">🔔</span><b id="vh-crm-live-count" class="vh-live-count" hidden>0</b></button>'+
  '</div>');
 document.body.insertAdjacentHTML("beforeend",
  '<aside id="vh-crm-live-panel" class="vh-live-panel" aria-label="Live activity" hidden>'+
   '<div class="vh-live-panel-head"><div><strong>Live activity</strong><small id="vh-crm-live-caption">Client and HR operations updates</small></div>'+
   '<button id="vh-crm-live-clear" type="button">Mark read</button></div>'+
   '<div id="vh-crm-live-list" class="vh-live-list"><p class="vh-live-empty">Waiting for live activity…</p></div>'+
   '<div class="vh-live-panel-foot"><span id="vh-crm-live-footnote">Dashboard updates sync automatically.</span>'+
   '<button id="vh-crm-live-refresh" type="button" data-vh-live-refresh hidden>Refresh now</button></div>'+
  '</aside>');
 $("#vh-crm-live-toggle").addEventListener("click",e=>{
  e.stopPropagation();const panel=$("#vh-crm-live-panel");
  panel.hidden=!panel.hidden;$("#vh-crm-live-toggle").setAttribute("aria-expanded",String(!panel.hidden));
 });
 $("#vh-crm-live-clear").addEventListener("click",()=>{
  liveUnread=0;renderCrmLivePanel();
 });
 $("#vh-crm-live-list").addEventListener("click",async e=>{
  const item=e.target.closest("[data-live-open]");
  if(item){$("#vh-crm-live-panel").hidden=true;await view(item.dataset.liveOpen);}
 });
 $("#vh-crm-live-refresh").addEventListener("click",async()=>{
  $("#vh-crm-live-panel").hidden=true;liveRefreshPending=false;
  await refreshCrmLiveView();
 });
 document.addEventListener("click",e=>{
  if(!e.target.closest("#vh-crm-live-tools")&&!e.target.closest("#vh-crm-live-panel")){
   const panel=$("#vh-crm-live-panel");if(panel)panel.hidden=true;
   const button=$("#vh-crm-live-toggle");if(button)button.setAttribute("aria-expanded","false");
  }
 });
}
function setCrmLiveStatus(label,mode){
 const el=$("#vh-crm-live-status");if(!el)return;
 el.className="vh-live-status "+(mode||"");
 const txt=el.querySelector("span");if(txt)txt.textContent=label;
}
function renderCrmLivePanel(){
 const list=$("#vh-crm-live-list");if(!list)return;
 list.innerHTML=liveNotices.length?liveNotices.map(n=>
  '<button type="button" class="vh-live-item" data-live-open="'+esc(n.section)+'">'+
   '<strong>'+esc(n.title)+'</strong><small>'+esc(n.detail)+' · '+esc(dt(n.at))+'</small></button>'
 ).join(""):'<p class="vh-live-empty">No recent activity yet. New client requests, replies and changes will appear here.</p>';
 const count=$("#vh-crm-live-count");
 if(count){count.textContent=liveUnread>9?"9+":String(liveUnread);count.hidden=liveUnread===0;}
 const clear=$("#vh-crm-live-clear");if(clear)clear.textContent=liveUnread?"Mark read":"Up to date";
 const refresh=$("#vh-crm-live-refresh");if(refresh)refresh.hidden=!liveRefreshPending;
 const foot=$("#vh-crm-live-footnote");if(foot)foot.textContent=liveRefreshPending?"A change is waiting while you finish editing.":"Dashboard updates sync automatically.";
}
function addCrmLiveNotice(title,detail,section){
 liveNotices.unshift({title,detail,section,at:new Date().toISOString()});
 liveNotices=liveNotices.slice(0,16);liveUnread++;renderCrmLivePanel();
}
function markCrmLiveSection(section){
 const nav=$('[data-view="'+section+'"]');if(!nav)return;
 nav.classList.add("vh-live-attention");
 if(!nav.querySelector(".vh-live-dot"))nav.insertAdjacentHTML("beforeend",'<i class="vh-live-dot" aria-label="New activity"></i>');
}
function crmLiveOwnChange(row){
 return ["actor_id","created_by","updated_by","uploaded_by","submitted_by","sender_id","reviewed_by","assigned_to"].some(k=>row&&row[k]&&currentUser&&row[k]===currentUser.id);
}
function crmLiveEditorOpen(){
 const active=document.activeElement;
 return !!($("#modal-root")&&$("#modal-root").childElementCount) ||
  !!(active&&active.closest&&active.closest("#view-content form"));
}
function flashCrmLiveCards(){
 const cards=all("#view-content .stat-card, #view-content .panel-card, #view-content .table-panel");
 each(cards.slice(0,6),el=>{
  el.classList.remove("vh-live-highlight");void el.offsetWidth;el.classList.add("vh-live-highlight");
  setTimeout(()=>el.classList.remove("vh-live-highlight"),2300);
 });
}
async function refreshCrmLiveView(){
 if(!currentView)return;
 liveRefreshPending=false;setCrmLiveStatus("Live","is-live");renderCrmLivePanel();
 try{await view(currentView);flashCrmLiveCards();}
 catch(e){console.warn("Live CRM view refresh failed",e);setCrmLiveStatus("Sync issue","is-warning");}
}
function queueCrmLiveRefresh(section,tableName,row){
 const relevant=currentView==="dashboard"||currentView===section||
  (currentView==="detail"&&(!row.client_id||row.client_id===activeClientId)&&
   ["hr_client_requests","hr_client_request_messages","hr_client_request_notes","hr_support_tickets","hr_support_messages","hr_client_documents","hr_document_signatures","hr_client_tasks","hr_client_services","hr_client_employees","hr_client_calendar_items","hr_client_uploads","hr_client_events"].includes(tableName));
 if(!relevant)return;
 if(crmLiveEditorOpen()){
  liveRefreshPending=true;setCrmLiveStatus("Update waiting","is-warning");renderCrmLivePanel();return;
 }
 clearTimeout(liveTimer);
 liveTimer=setTimeout(()=>{void refreshCrmLiveView();},650);
}
function handleCrmLiveChange(tableName,payload){
 const section=crmLiveSections[tableName];if(!section)return;
 const row=payload.new||payload.old||{};
 markCrmLiveSection(section);
 const own=crmLiveOwnChange(row);
 if(!own){
  const verb=payload.eventType==="INSERT"?"New":payload.eventType==="DELETE"?"Removed":"Updated";
  const label=crmLiveLabels[tableName]||"client record";
  const detail=(row.subject||row.title||row.display_name||row.legal_name||row.file_name||"Client operations")+
   (row.status?" · "+String(row.status).replace(/_/g," "):"");
  addCrmLiveNotice(verb+" "+label,detail,section);
  toast(verb+" "+label.toLowerCase()+".");
 }
 queueCrmLiveRefresh(section,tableName,row);
}
function startCrmLiveUpdates(){
 if(!supabase||!currentUser||!currentProfile)return;
 if(liveChannel){void supabase.removeChannel(liveChannel);liveChannel=null;}
 mountCrmLiveTools();setCrmLiveStatus("Connecting","is-connecting");
 const channel=supabase.channel("visionhr-crm-live-"+currentUser.id);
 each(Object.values(table),name=>channel.on("postgres_changes",{
  event:"*",schema:"public",table:name
 },payload=>handleCrmLiveChange(name,payload)));
 liveChannel=channel.subscribe(status=>{
  if(status==="SUBSCRIBED")setCrmLiveStatus("Live","is-live");
  else if(status==="CHANNEL_ERROR"||status==="TIMED_OUT")setCrmLiveStatus("Reconnecting","is-warning");
  else if(status==="CLOSED")setCrmLiveStatus("Offline","is-warning");
 });
}
function stopCrmLiveUpdates(){
 clearTimeout(liveTimer);liveTimer=null;liveRefreshPending=false;
 if(liveChannel&&supabase){void supabase.removeChannel(liveChannel);liveChannel=null;}
}

function showOnly(id){each(["loading-view","login-view","password-view","workspace-view"],x=>{const el=document.getElementById(x);if(el)el.hidden=x!==id;});}
function heading(view){const m=meta[view]||meta.dashboard;$("#view-title").textContent=m[0];$("#view-description").textContent=m[1];$("#view-kicker").textContent=m[2];$("#current-section").textContent=m[0].toUpperCase();each(all(".nav-item"),x=>x.classList.toggle("active",x.dataset.view===view));const active=$('.nav-item[data-view="'+view+'"]');if(active){active.classList.remove("vh-live-attention");active.querySelector(".vh-live-dot")?.remove();}$("#heading-actions").innerHTML="";}
function f(label,name,value="",type="text",opts={}){return '<div class="form-field'+(opts.full?" full":"")+'"><label for="f-'+name+'">'+esc(label)+'</label><input id="f-'+name+'" name="'+name+'" type="'+type+'" value="'+esc(value)+'"'+(opts.required?" required":"")+(opts.placeholder?' placeholder="'+esc(opts.placeholder)+'"':'')+'></div>';}
function ta(label,name,value="",full=true){return '<div class="form-field'+(full?" full":"")+'"><label for="f-'+name+'">'+esc(label)+'</label><textarea id="f-'+name+'" name="'+name+'">'+esc(value||"")+'</textarea></div>';}
function sel(label,name,value,opts,full=false){return '<div class="form-field'+(full?" full":"")+'"><label for="f-'+name+'">'+esc(label)+'</label><select id="f-'+name+'" name="'+name+'">'+opts.map(o=>'<option value="'+esc(o.value)+'"'+(String(o.value)===String(value??"")?" selected":"")+'>'+esc(o.label)+'</option>').join("")+'</select></div>';}
function options(items,selected,label=x=>x){return items.map(x=>({value:x,label:label(x)}));}
async function config(){
 const r=await fetch("/api/config",{cache:"no-store"}),d=await r.json();
 if(!r.ok||!d.ok||!d.url||!d.publishableKey)throw new Error(d.error||"VisionHR authentication is not configured.");
 supabase=createClient(d.url,d.publishableKey,{auth:{autoRefreshToken:true,persistSession:true,detectSessionInUrl:false,storageKey:"visionhr-crm-auth"}});
}
async function checkSetup(){const r=await fetch("/api/bootstrap",{cache:"no-store"}),d=await r.json();if(!r.ok||!d.ok)throw new Error(d.error||"Admin setup could not be verified.");if(d.setupRequired)throw new Error("Complete the first Superadmin setup in the Admin Console before using client management.");}
async function adminRequest(method,body,query=""){const s=(await supabase.auth.getSession()).data.session;if(!s?.access_token)throw new Error("Your session has expired.");const r=await fetch("/api/admin-users"+query,{method,headers:{"Content-Type":"application/json",Authorization:"Bearer "+s.access_token,"x-visionhr-app":"crm"},body:body===undefined?undefined:JSON.stringify(body),cache:"no-store"});const d=await r.json();if(!r.ok||!d.ok)throw new Error(d.error||"The request could not be completed.");return d;}
async function loadProfile(){
 const a=await supabase.auth.getUser();if(a.error||!a.data.user)throw new Error("Sign in again to continue.");currentUser=a.data.user;
 const r=await supabase.from("admin_users").select("id,email,full_name,role,status,must_change_password,crm_access").eq("id",currentUser.id).single();
 if(r.error)throw new Error(/crm_access|column/i.test(r.error.message||"")?"The client-management access migration has not been installed in the database.":"Your account could not be verified.");
 if(!r.data||r.data.status!=="active")throw new Error("This VisionHR account is inactive.");
 currentProfile=r.data;
 if(currentProfile.role!=="superadmin"&&currentProfile.crm_access!==true)throw new Error("Client management access has not been assigned to this account. Ask an administrator to enable it under Admin Console → Users & access.");
}
async function log(action,type,id,details={}){try{const s=(await supabase.auth.getSession()).data.session;if(!s?.access_token)return;await fetch("/api/activity",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+s.access_token,"x-visionhr-app":"crm"},body:JSON.stringify({action,entity_type:type,entity_id:String(id||""),details}),cache:"no-store"});}catch(e){console.warn("Client-management activity not recorded",e);}}
async function login(e){e.preventDefault();const b=e.submitter,err=$("#login-error");err.hidden=true;if(b)b.disabled=true;try{const r=await supabase.auth.signInWithPassword({email:$("#login-email").value.trim().toLowerCase(),password:$("#login-password").value});if(r.error)throw r.error;await loadProfile();await log("login","session","client-management",{role:currentProfile.role});if(currentProfile.must_change_password){showOnly("password-view");return;}await enter();}catch(x){await supabase?.auth.signOut().catch(()=>{});err.textContent=x.message||"Sign-in failed.";err.hidden=false;}finally{if(b)b.disabled=false;}}
async function changePassword(e){e.preventDefault();const p=$("#new-password").value,c=$("#confirm-password").value,err=$("#password-error");err.hidden=true;if(p.length<12||p!==c){err.textContent=p.length<12?"Use at least 12 characters.":"The passwords do not match.";err.hidden=false;return;}const b=e.submitter;if(b)b.disabled=true;try{await adminRequest("PATCH",{action:"change_my_password",password:p});await loadProfile();await enter();}catch(x){err.textContent=x.message||"Password change failed.";err.hidden=false;}finally{if(b)b.disabled=false;}}
async function signout(){stopCrmLiveUpdates();await log("logout","session","client-management",{});await supabase.auth.signOut();currentUser=null;currentProfile=null;showOnly("login-view");}
async function rows(t,order="created_at",ascending=false){const r=await supabase.from(t).select("*").order(order,{ascending}).limit(1000);if(r.error)throw r.error;return r.data||[];}
async function byClient(t,id,order="created_at"){let q=supabase.from(t).select("*").eq("client_id",id);if(t===table.portalUsers)q=q.neq("email","client-preview@visionhr-demo.invalid");const r=await q.order(order,{ascending:false}).limit(1000);if(r.error)throw r.error;return r.data||[];}
async function event(clientId,eventType,title,description="",visible=false){const r=await supabase.from(table.events).insert({client_id:clientId,event_type:eventType,title,description,visible_to_client:visible,actor_id:currentUser.id});if(r.error)console.warn("Client event could not be saved",r.error.message);}
const onboardingTasks=[
 ["Client discovery & kickoff","Confirm goals, stakeholders, scope and communication cadence.","high"],
 ["Execute service agreement","Collect signed engagement agreement and approved service scope.","urgent"],
 ["Collect company and workforce details","Gather locations, employee counts, policies and key contacts.","high"],
 ["Confirm service scope and service owners","Assign the HR service owner and confirm included services.","high"],
 ["Collect existing HR policies and handbook","Review current handbook, forms, policies and procedures.","normal"],
 ["Map employee lifecycle workflows","Document recruiting, onboarding, changes, leave and offboarding handoffs.","normal"],
 ["Set up secure document exchange","Confirm client portal users and document access.","high"],
 ["Build compliance and renewal calendar","Record recurring compliance obligations and contract milestones.","normal"],
 ["Confirm escalation and emergency contacts","Agree on who to contact for urgent employee matters.","normal"],
 ["Schedule first service review","Set the first 30-day account review and open action list.","normal"]
];
const offboardingTasks=[
 ["Confirm end date and transition plan","Agree the service end date, deliverables and transition owners.","urgent"],
 ["Notify stakeholders","Coordinate client and internal notifications as appropriate.","high"],
 ["Complete open HR matters handoff","List outstanding employee relations, recruiting, leave and compliance matters.","high"],
 ["Prepare final records package","Organize client-owned records and agreed handoff materials.","high"],
 ["Reconcile service hours and deliverables","Confirm final invoices, included hours and outstanding work.","normal"],
 ["Transfer calendars and pending deadlines","Hand over compliance dates, renewals and other time-sensitive items.","urgent"],
 ["Review portal users and access","Plan portal access changes only after client handoff is complete.","high"],
 ["Close open support requests","Resolve or hand over outstanding support tickets.","normal"],
 ["Confirm final client sign-off","Record receipt of final documents and transition acknowledgement.","normal"],
 ["Archive account and complete exit review","Apply retention rules and record the final account review.","normal"]
];
async function seedLifecycle(clientId,phase){
 const list=phase==="offboarding"?offboardingTasks:onboardingTasks;
 const payload=list.map((x,i)=>({client_id:clientId,phase,title:x[0],description:x[1],priority:x[2],status:"not_started",sort_order:(i+1)*10,created_by:currentUser.id,updated_by:currentUser.id}));
 const r=await supabase.from(table.tasks).insert(payload);if(r.error)throw r.error;
 await event(clientId,phase+"_started",phase==="offboarding"?"Offboarding checklist created":"Onboarding checklist created",list.length+" lifecycle tasks prepared.");
}
async function enter(){const name=currentProfile.full_name||currentUser.email;$("#sidebar-user-name").textContent=name;$("#sidebar-user-role").textContent=currentProfile.role==="superadmin"?"Superadmin":"Client management";$("#topbar-user-name").textContent=name;$("#user-avatar").textContent=initials(name);showOnly("workspace-view");startCrmLiveUpdates();await view("dashboard");}
function crmSkeleton(){
 return '<div class="vh-skeleton" aria-hidden="true"><div class="vh-skeleton-grid">' +
  '<div class="vh-skeleton-card"><div class="vh-skeleton-line short"></div><div class="vh-skeleton-line title"></div><div class="vh-skeleton-line medium"></div></div>' +
  '<div class="vh-skeleton-card"><div class="vh-skeleton-line short"></div><div class="vh-skeleton-line title"></div><div class="vh-skeleton-line medium"></div></div>' +
  '<div class="vh-skeleton-card"><div class="vh-skeleton-line short"></div><div class="vh-skeleton-line title"></div><div class="vh-skeleton-line medium"></div></div>' +
  '</div><div class="vh-skeleton-panel"><div class="vh-skeleton-line title"></div><div class="vh-skeleton-line long"></div><div class="vh-skeleton-line medium"></div><div class="vh-skeleton-line long"></div></div></div>';
}
async function view(v){
 currentView=v;heading(v);
 const content=$("#view-content");content.setAttribute("aria-busy","true");content.innerHTML=crmSkeleton();
 try{
  if(v==="dashboard")await dashboard();
  else if(v==="clients")await clients();
  else if(v==="detail")await clientDetail();
  else if(v==="lifecycle")await lifecycle();
  else if(v==="documents")await documents();
  else if(v==="uploads")await incomingUploads();
  else if(v==="support")await support();
  else if(v==="requests")await clientRequests();
  else if(v==="employees")await employeeDirectory();
  else if(v==="calendar")await clientCalendar();
  else if(v==="services")await serviceCatalog();
  else if(v==="activity")await activity();
 }catch(e){content.innerHTML='<section class="empty-card"><div class="empty-icon">!</div><h3>Could not load this section</h3><p>'+esc(e.message||"An unexpected error occurred.")+'</p><button class="button" data-retry>Try again</button></section>';}
 finally{content.removeAttribute("aria-busy");}
}
async function dashboard(){
 const [cs,ts,tickets,docs]=await Promise.all([
  supabase.from(table.clients).select("id,display_name,legal_name,main_email,status,assigned_manager,updated_at").order("updated_at",{ascending:false}).limit(1000),
  supabase.from(table.tasks).select("id,due_date,status").order("due_date",{ascending:true}).limit(1000),
  supabase.from(table.tickets).select("id,status").limit(1000),
  supabase.from(table.documents).select("id,requires_signature,status").limit(1000)
 ]);
 for(const result of [cs,ts,tickets,docs])if(result.error)throw result.error;
 const clientsData=cs.data||[],tasksData=ts.data||[],ticketsData=tickets.data||[],docsData=docs.data||[];

 const active=clientsData.filter(x=>x.status==="active").length,onboarding=clientsData.filter(x=>x.status==="onboarding").length,offboarding=clientsData.filter(x=>x.status==="offboarding").length;
 const outstanding=ticketsData.filter(x=>!["resolved","closed"].includes(x.status));
 const unsigned=docsData.filter(x=>x.requires_signature&&["shared","viewed"].includes(x.status));
 const overdue=tasksData.filter(x=>x.due_date&&new Date(x.due_date)<new Date()&&x.status!=="completed");
 $("#heading-actions").innerHTML='<button class="button" data-view-link="clients">All clients</button><button class="button primary" data-new-client>＋ Add client</button>';
 const stats=[["Active clients",active,"Accounts currently receiving support","♙"],["Onboarding",onboarding,"Clients being set up","↗"],["Offboarding",offboarding,"Accounts in transition","↘"],["Open support",outstanding.length,"Client requests awaiting action","✉"],["Pending signatures",unsigned.length,"Documents awaiting approval or signature","✎"],["Overdue tasks",overdue.length,"Lifecycle actions past due","◷"]];
 const recent=clientsData.slice(0,6);
 $("#view-content").innerHTML=
 '<div class="stat-grid">'+stats.map(x=>'<article class="stat-card"><div class="stat-top"><span>'+esc(x[0])+'</span><i>'+x[3]+'</i></div><strong>'+x[1]+'</strong><small>'+esc(x[2])+'</small></article>').join("")+'</div>'+
 '<div class="dashboard-grid"><section class="panel-card"><div class="panel-title"><h3>Client lifecycle</h3><span>'+clientsData.length+' accounts</span></div><div class="lifecycle-stats">'+[["Prospects",clientsData.filter(x=>x.status==="prospect").length],["Onboarding",onboarding],["Active",active],["On hold",clientsData.filter(x=>x.status==="on_hold").length],["Offboarding",offboarding],["Offboarded",clientsData.filter(x=>x.status==="offboarded").length]].map(x=>'<div><strong>'+x[1]+'</strong><span>'+x[0]+'</span></div>').join("")+'</div></section>'+
 '<section class="panel-card"><div class="panel-title"><h3>Workspace shortcuts</h3><span>Common actions</span></div><div class="quick-grid">'+
 '<button class="quick-link" data-new-client><i>＋</i><span><strong>New client</strong><small>Create an account and start onboarding</small></span></button>'+
 '<button class="quick-link" data-view-link="documents"><i>▤</i><span><strong>Send a document</strong><small>Share a file or approval request</small></span></button>'+
 '<button class="quick-link" data-view-link="support"><i>✉</i><span><strong>Support inbox</strong><small>Respond to client messages</small></span></button>'+
 '<button class="quick-link" data-view-link="lifecycle"><i>◷</i><span><strong>Lifecycle tasks</strong><small>Review onboarding and offboarding</small></span></button>'+
 '</div></section></div>'+
 '<section class="table-panel"><div class="table-toolbar"><strong>Recently updated client accounts</strong><button class="small-button" data-view-link="clients">View all →</button></div>'+
 (recent.length?'<div class="table-scroll"><table class="data-table"><thead><tr><th>Client</th><th>Lifecycle</th><th>Account manager</th><th>Updated</th><th></th></tr></thead><tbody>'+recent.map(x=>'<tr><td><strong>'+esc(x.display_name||x.legal_name)+'</strong><small>'+esc(x.main_email||"No primary email")+'</small></td><td>'+badge(x.status)+'</td><td>'+esc(x.assigned_manager||"Unassigned")+'</td><td>'+date(x.updated_at)+'</td><td><button class="small-button" data-open-client="'+x.id+'">Open</button></td></tr>').join("")+'</tbody></table></div>':'<div class="mini-empty">No client accounts yet. Add your first client to begin the onboarding workflow.</div>')+'</section>';
}
async function clients(){
 const cs=await rows(table.clients,"updated_at");
 $("#heading-actions").innerHTML='<button class="button primary" data-new-client>＋ Add client</button>';
 $("#view-content").innerHTML='<section class="table-panel"><div class="table-toolbar"><strong>Client database</strong><div class="filter-row"><input type="search" data-search placeholder="Search clients, email or manager"><select data-client-filter><option value="">All lifecycle stages</option>'+["prospect","onboarding","active","on_hold","offboarding","offboarded"].map(x=>'<option value="'+x+'">'+x.replace("_"," ")+'</option>').join("")+'</select><span>'+cs.length+' accounts</span></div></div>'+
 (cs.length?'<div class="table-scroll"><table class="data-table"><thead><tr><th>Client ID</th><th>Organization</th><th>Contact</th><th>Stage</th><th>Service plan</th><th>Contract dates</th><th>Portal</th><th></th></tr></thead><tbody>'+cs.map(x=>'<tr data-client-row data-stage="'+x.status+'" data-search-text="'+esc([x.source_client_id,x.legal_name,x.display_name,x.main_email,x.main_phone,x.industry,x.service_plan].join(" ").toLowerCase())+'"><td><strong>'+esc(x.source_client_id||"—")+'</strong></td><td><strong>'+esc(x.display_name||x.legal_name)+'</strong><small>'+esc(x.legal_name)+'</small></td><td><strong>'+esc(x.main_email||"—")+'</strong><small>'+esc(x.main_phone||"")+'</small></td><td>'+badge(x.status)+'</td><td>'+esc(x.service_plan||"Not assigned")+'</td><td>'+date(x.contract_start)+' – '+date(x.contract_end)+'</td><td>'+(x.portal_enabled?badge("enabled"):badge("not linked"))+'</td><td><button class="small-button" data-open-client="'+x.id+'">Manage</button></td></tr>').join("")+'</tbody></table></div>':'<div class="mini-empty">Your client database is empty. Add a prospect, new client or existing account.</div>')+'</section>';
}
async function clientModal(row=null){
 const title=row?"Edit client account":"Add a client account";
 const statusOpts=["prospect","onboarding","active","on_hold","offboarding","offboarded"].map(x=>({value:x,label:x.replace(/_/g," ").replace(/\b\w/g,c=>c.toUpperCase())}));
 const users=await adminRequest("GET",undefined,"?portalClients=1").catch(()=>({users:[]}));
 const managers=await supabase.from("admin_users").select("id,full_name,email").in("role",["superadmin","admin","maintainer"]).eq("status","active");
 const fields=
  f("Legal / registered business name","legal_name",row?.legal_name||"", "text",{required:true})+
  f("Client display name","display_name",row?.display_name||"")+
  f("Industry","industry",row?.industry||"")+
  f("Website","website",row?.website||"","url")+
  f("Primary contact email","main_email",row?.main_email||"","email")+
  f("Main phone","main_phone",row?.main_phone||"","tel")+
  f("Business address","address",row?.address||"")+
  sel("Lifecycle status","status",row?.status||"prospect",statusOpts)+
  f("Service plan / retainer","service_plan",row?.service_plan||"")+
  f("Contract start","contract_start",row?.contract_start||"","date")+
  f("Contract end / renewal","contract_end",row?.contract_end||"","date")+
  sel("Assigned account manager","assigned_manager",row?.assigned_manager||"",[{value:"",label:"Unassigned"}].concat((managers.data||[]).map(x=>({value:x.id,label:x.full_name||x.email}))),true)+
  ta("Internal account notes (not visible to client)","internal_notes",row?.internal_notes||"");
 $("#modal-root").innerHTML='<div class="modal-backdrop"><section class="modal-card wide" role="dialog" aria-modal="true"><header class="modal-head"><div><p class="eyebrow">CLIENT ACCOUNT</p><h2>'+title+'</h2></div><button class="icon-button" data-close-modal>×</button></header><form id="client-form"><div class="form-grid">'+fields+'</div><div class="form-actions"><button class="button" type="button" data-close-modal>Cancel</button><button class="button primary" type="submit">Save client</button></div></form></section></div>';
 $("#client-form").addEventListener("submit",async e=>{
  e.preventDefault();const b=e.submitter;if(b)b.disabled=true;
  try{
   const v=Object.fromEntries(new FormData(e.currentTarget).entries()),now=new Date().toISOString();
   const payload={...v,display_name:v.display_name||v.legal_name,contract_start:v.contract_start||null,contract_end:v.contract_end||null,assigned_manager:v.assigned_manager||null,portal_enabled:!!row?.portal_enabled&&v.status!=="offboarded",updated_by:currentUser.id,updated_at:now};
   if(!row){payload.created_by=currentUser.id;}
   const result=row?await supabase.from(table.clients).update(payload).eq("id",row.id).select().single():await supabase.from(table.clients).insert(payload).select().single();
   if(result.error)throw result.error;
   const client=result.data;
   if(!row&&client.status==="onboarding")await seedLifecycle(client.id,"onboarding");
   if(row&&row.status!==client.status){
    await event(client.id,"status_changed","Client status updated",row.status+" → "+client.status);
    if(client.status==="onboarding")await seedLifecycle(client.id,"onboarding");
    if(client.status==="offboarding")await seedLifecycle(client.id,"offboarding");
   }else if(!row){await event(client.id,"client_created","Client account created","Client account added to VisionHR.",false);}
   await log(row?"update_client":"create_client","hr_client",client.id,{status:client.status});
   $("#modal-root").innerHTML="";toast(row?"Client account updated.":"Client account created.");
   if(row){activeClientId=client.id;clientTab="overview";await view("detail");}else await view("clients");
  }catch(err){toast(err.message||"Could not save client.",true);if(b)b.disabled=false;}
 });
}
async function clientDetail(){
 if(!activeClientId)return view("clients");
 const r=await supabase.from(table.clients).select("*").eq("id",activeClientId).single();if(r.error)throw r.error;const c=r.data;
 $("#heading-actions").innerHTML='<button class="button" data-client-edit="'+c.id+'">Edit account</button><button class="button primary" data-new-document="'+c.id+'">＋ Share document</button>';
 const tabs=[["overview","Overview"],["services","Services"],["lifecycle","Lifecycle"],["documents","Documents"],["portal","Portal users"],["support","Support"],["timeline","Timeline"]];
 const tabHtml=tabs.map(x=>'<button class="client-tab '+(clientTab===x[0]?"active":"")+'" data-client-tab="'+x[0]+'">'+x[1]+'</button>').join("");
 let content="";
 if(clientTab==="overview"){
  const [services,tasks,tickets,docs,portal]=await Promise.all([byClient(table.services,c.id),byClient(table.tasks,c.id),byClient(table.tickets,c.id),byClient(table.documents,c.id),byClient(table.portalUsers,c.id)]);
  const activeServices=services.filter(x=>x.status==="active").length,openTasks=tasks.filter(x=>x.status!=="completed"&&x.status!=="cancelled").length,openTickets=tickets.filter(x=>!["resolved","closed"].includes(x.status)).length,pending=docs.filter(x=>x.requires_signature&&["shared","viewed"].includes(x.status)).length;
  content='<div class="stat-grid compact">'+[["Active services",activeServices],["Open lifecycle tasks",openTasks],["Open support tickets",openTickets],["Pending approvals",pending]].map(x=>'<article class="stat-card"><div class="stat-top"><span>'+x[0]+'</span></div><strong>'+x[1]+'</strong></article>').join("")+'</div>'+
  '<div class="dashboard-grid"><section class="panel-card"><div class="panel-title"><h3>Account information</h3>'+badge(c.status)+'</div><div class="detail-grid">'+[['Client ID',c.source_client_id],['Legal name',c.legal_name],['Primary name',c.display_name],['Industry',c.industry],['Website',c.website],['Primary email',c.main_email],['Main phone',c.main_phone],['Address',c.address],['Service plan',c.service_plan],['Contract start',date(c.contract_start)],['Contract end',date(c.contract_end)]].map(x=>'<div><small>'+x[0]+'</small><strong>'+esc(x[1]||"—")+'</strong></div>').join("")+'</div></section><section class="panel-card"><div class="panel-title"><h3>Account operations</h3><span>Internal only</span></div><p class="internal-note">'+esc(c.internal_notes||"No internal account notes recorded.")+'</p><div class="portal-state"><span>Client portal</span>'+badge(c.portal_enabled?"enabled":"not linked")+'</div><div class="quick-grid"><button class="quick-link" data-client-tab="portal"><i>♙</i><span><strong>Portal access</strong><small>'+portal.length+' linked users</small></span></button><button class="quick-link" data-client-tab="documents"><i>▤</i><span><strong>Shared documents</strong><small>'+docs.length+' files and approvals</small></span></button></div></section></div>';
 }else if(clientTab==="services"){
  const [catalog,assigned]=await Promise.all([rows(table.catalog,"sort_order",true),byClient(table.services,c.id)]);
  const map=new Map(assigned.map(x=>[x.service_id,x]));
  content='<section class="panel-card"><div class="panel-title"><h3>Services assigned to this client</h3><span>'+assigned.filter(x=>x.status==="active").length+' active</span></div><div class="service-assignment-list">'+catalog.map(s=>{const a=map.get(s.id);return '<div class="service-assignment"><div><strong>'+esc(s.name)+'</strong><small>'+esc(s.category)+' · '+esc(s.description)+'</small></div><div>'+ (a?badge(a.status):badge("not assigned"))+'</div><button class="small-button" data-service-toggle="'+s.id+'" data-assignment="'+(a?.id||"")+'" data-next="'+(a?"remove":"add")+'">'+(a?"Remove":"Assign")+'</button></div>';}).join("")+'</div></section>';
 }else if(clientTab==="lifecycle"){
  const tasks=await byClient(table.tasks,c.id,"due_date");
  content='<section class="table-panel"><div class="table-toolbar"><strong>Client lifecycle checklist</strong><span>'+tasks.filter(x=>x.status==="completed").length+' / '+tasks.length+' complete</span></div>'+(tasks.length?'<div class="table-scroll"><table class="data-table"><thead><tr><th>Phase</th><th>Task</th><th>Due date</th><th>Priority</th><th>Status</th><th></th></tr></thead><tbody>'+tasks.map(x=>'<tr><td>'+badge(x.phase)+'</td><td><strong>'+esc(x.title)+'</strong><small>'+esc(x.description)+'</small></td><td>'+date(x.due_date)+'</td><td>'+badge(x.priority)+'</td><td>'+badge(x.status)+'</td><td><button class="small-button" data-task-status="'+x.id+'">Update</button></td></tr>').join("")+'</tbody></table></div>':'<div class="mini-empty">No lifecycle tasks yet. Set this client to Onboarding or Offboarding to generate a checklist.</div>')+'</section>';
 }else if(clientTab==="documents"){
  const docs=await byClient(table.documents,c.id);
  content='<section class="table-panel"><div class="table-toolbar"><strong>Client documents</strong><button class="button primary" data-new-document="'+c.id+'">＋ Upload document</button></div>'+(docs.length?'<div class="table-scroll"><table class="data-table"><thead><tr><th>Document</th><th>Category</th><th>State</th><th>Signature</th><th>Due</th><th></th></tr></thead><tbody>'+docs.map(x=>'<tr><td><strong>'+esc(x.title)+'</strong><small>'+esc(x.file_name||"No file attached")+'</small></td><td>'+badge(x.category)+'</td><td>'+badge(x.status)+'</td><td>'+(x.requires_signature?badge(x.status==="signed"||x.status==="approved"?"complete":"required"):"Not required")+'</td><td>'+date(x.due_at)+'</td><td><button class="small-button" data-doc-open="'+x.id+'">Open</button></td></tr>').join("")+'</tbody></table></div>':'<div class="mini-empty">No documents have been shared with this client yet.</div>')+'</section>';
 }else if(clientTab==="portal"){
  const linked=await byClient(table.portalUsers,c.id);
  const users=await adminRequest("GET",undefined,"?portalClients=1");
  const available=(users.users||[]).filter(u=>!linked.some(p=>p.user_id===u.id));
  content='<section class="form-panel"><h3>Create client portal login</h3><p>Create a client-only account. The client uses the separate Client Portal; this account does not receive staff CRM access.</p><form id="create-portal-user" class="form-grid">'+f("Full name","fullName","","text",{required:true})+f("Email address","email","","email",{required:true})+f("Temporary password (12+ characters)","password","","password",{required:true})+'<div class="form-field full"><label><input type="checkbox" name="primary"> Make this the primary portal contact</label></div><div class="form-field full form-actions"><button class="button primary" type="submit">Create login and link to client</button></div></form></section>'+
  '<section class="form-panel"><h3>Link an existing client login</h3><p>Link an account already created under Admin Console → Users & access.</p><form id="link-portal-user" class="inline-form"><select name="userId" required><option value="">Choose a client account</option>'+available.map(x=>'<option value="'+x.id+'">'+esc(x.full_name||x.email)+' · '+esc(x.email)+'</option>').join("")+'</select><button class="button" type="submit">Link account</button></form></section>'+
  '<section class="table-panel"><div class="table-toolbar"><strong>Linked portal users</strong><span>'+linked.length+' accounts</span></div>'+(linked.length?'<div class="table-scroll"><table class="data-table"><thead><tr><th>Name</th><th>Email</th><th>Primary</th><th>Status</th><th></th></tr></thead><tbody>'+linked.map(x=>'<tr><td><strong>'+esc(x.contact_name||"Portal user")+'</strong></td><td>'+esc(x.email)+'</td><td>'+(x.is_primary?"Yes":"—")+'</td><td>'+badge(x.status)+'</td><td><button class="small-button danger-text" data-unlink-user="'+x.user_id+'">Unlink</button></td></tr>').join("")+'</tbody></table></div>':'<div class="mini-empty">No client portal accounts are linked yet. Create a login above to provide this organization with secure document and support access.</div>')+'</section>';
  $("#view-content").innerHTML='<section class="panel-card"><div class="client-tabs">'+tabHtml+'</div>'+content+'</section>';
  $("#create-portal-user").addEventListener("submit",async e=>{
   e.preventDefault();const v=Object.fromEntries(new FormData(e.currentTarget).entries());const button=e.submitter;if(button)button.disabled=true;
   try{const d=await adminRequest("POST",{role:"client",clientId:c.id,fullName:v.fullName,email:v.email,password:v.password});if(v.primary)await supabase.from(table.portalUsers).update({is_primary:false}).eq("client_id",c.id);await supabase.from(table.portalUsers).update({is_primary:true}).eq("client_id",c.id).eq("user_id",d.user.id);await event(c.id,"portal_user_added","Client portal login created",v.email,true);await log("create_client_portal_user","hr_client",c.id,{email:v.email});toast("Client login created and linked.");await clientDetail();}catch(x){toast(x.message,true);if(button)button.disabled=false;}
  });
  $("#link-portal-user").addEventListener("submit",async e=>{e.preventDefault();const userId=new FormData(e.currentTarget).get("userId");if(!userId)return;try{await adminRequest("PATCH",{action:"link_client",id:userId,clientId:c.id});await event(c.id,"portal_user_linked","Client portal account linked","Existing login linked to this client.",true);toast("Portal account linked.");await clientDetail();}catch(x){toast(x.message,true);}});
  return;
 }else if(clientTab==="support"){
  const tickets=await byClient(table.tickets,c.id,"last_message_at");
  content='<div class="form-actions"><button class="button primary" data-new-ticket="'+c.id+'">＋ Create support ticket</button></div><section class="ticket-list">'+(tickets.length?tickets.map(x=>'<button class="ticket-card" data-open-ticket="'+x.id+'"><span class="ticket-number">#'+x.ticket_number+'</span><strong>'+esc(x.subject)+'</strong><small>'+esc(x.category)+' · '+date(x.last_message_at)+'</small><span class="ticket-meta">'+badge(x.status)+' '+badge(x.priority)+'</span></button>').join(""):'<div class="mini-empty">No support conversations for this client.</div>')+'</section>';
 }else{
  const events=await byClient(table.events,c.id);
  content='<section class="timeline-list">'+(events.length?events.map(x=>'<article><i></i><div><strong>'+esc(x.title)+'</strong><small>'+esc(x.event_type.replace(/_/g," "))+' · '+dt(x.created_at)+'</small><p>'+esc(x.description||"")+'</p></div></article>').join(""):'<div class="mini-empty">No client events recorded yet.</div>')+'</section>';
 }
 $("#view-content").innerHTML='<section class="panel-card"><div class="client-detail-head"><div><h2>'+esc(c.display_name||c.legal_name)+'</h2><p>'+esc(c.legal_name)+' · '+esc(c.industry||"Industry not set")+'</p></div><div>'+badge(c.status)+'</div></div><div class="client-tabs">'+tabHtml+'</div>'+content+'</section>';
}
async function taskStatus(id){
 const t=await supabase.from(table.tasks).select("*").eq("id",id).single();if(t.error)throw t.error;
 const options=["not_started","in_progress","blocked","completed","cancelled"];
 const status=window.prompt("Set task status: "+options.join(", "),t.data.status);if(!status||!options.includes(status))return;
 const r=await supabase.from(table.tasks).update({status,completed_at:status==="completed"?new Date().toISOString():null,updated_by:currentUser.id,updated_at:new Date().toISOString()}).eq("id",id);
 if(r.error)throw r.error;await event(t.data.client_id,"task_updated",t.data.title,"Task status set to "+status,false);await log("update_client_task","hr_client_task",id,{status});toast("Lifecycle task updated.");await clientDetail();
}
async function toggleService(serviceId,assignmentId,next){
 const current=await supabase.from(table.services).select("id").eq("client_id",activeClientId).eq("service_id",serviceId).maybeSingle();
 if(current.error)throw current.error;
 if(next==="add"){
  const r=await supabase.from(table.services).insert({client_id:activeClientId,service_id:serviceId,status:"active",created_by:currentUser.id,updated_by:currentUser.id});if(r.error)throw r.error;
 }else{
  const r=await supabase.from(table.services).update({status:"paused",updated_by:currentUser.id,updated_at:new Date().toISOString()}).eq("id",assignmentId);if(r.error)throw r.error;
 }
 const c=await supabase.from(table.clients).select("display_name,legal_name").eq("id",activeClientId).single();
 await event(activeClientId,"service_assignment_changed","HR service assignment updated",(c.data?.display_name||c.data?.legal_name||"Client")+" · "+(next==="add"?"Service activated":"Service paused"),true);
 toast(next==="add"?"Service assigned.":"Service paused.");await clientDetail();
}
async function lifecycle(){
 const [cs,ts]=await Promise.all([rows(table.clients,"legal_name",true),rows(table.tasks,"due_date",true)]);
 const map=new Map(cs.map(x=>[x.id,x]));
 const open=ts.filter(x=>!["completed","cancelled"].includes(x.status));
 $("#heading-actions").innerHTML='<button class="button primary" data-new-client>＋ Add client</button>';
 $("#view-content").innerHTML='<div class="filter-row lifecycle-filters"><select data-phase-filter><option value="">All phases</option><option value="onboarding">Onboarding</option><option value="ongoing">Ongoing</option><option value="offboarding">Offboarding</option><option value="compliance">Compliance</option></select><select data-task-filter><option value="">All task statuses</option><option>not_started</option><option>in_progress</option><option>blocked</option><option>completed</option></select></div>'+
 '<section class="table-panel"><div class="table-toolbar"><strong>Client lifecycle tasks</strong><span>'+open.length+' open · '+ts.length+' total</span></div>'+(ts.length?'<div class="table-scroll"><table class="data-table"><thead><tr><th>Client</th><th>Phase</th><th>Task</th><th>Due date</th><th>Priority</th><th>Status</th><th></th></tr></thead><tbody>'+ts.map(x=>'<tr data-phase="'+x.phase+'" data-task-status="'+x.status+'"><td><strong>'+esc(map.get(x.client_id)?.display_name||map.get(x.client_id)?.legal_name||"Unknown")+'</strong></td><td>'+badge(x.phase)+'</td><td><strong>'+esc(x.title)+'</strong><small>'+esc(x.description)+'</small></td><td>'+date(x.due_date)+'</td><td>'+badge(x.priority)+'</td><td>'+badge(x.status)+'</td><td><button class="small-button" data-task-status="'+x.id+'">Update</button></td></tr>').join("")+'</tbody></table></div>':'<div class="mini-empty">No lifecycle tasks yet. Create a client in Onboarding or Offboarding status to generate tasks.</div>')+'</section>';
}
async function documents(){
 const [docs,cs]=await Promise.all([rows(table.documents),rows(table.clients,"legal_name",true)]);
 const cmap=new Map(cs.map(x=>[x.id,x]));
 $("#heading-actions").innerHTML='<button class="button primary" data-new-document-global>＋ Upload document</button>';
 $("#view-content").innerHTML='<section class="table-panel"><div class="table-toolbar"><strong>Client document register</strong><div class="filter-row"><input type="search" data-search placeholder="Search documents or client"><span>'+docs.length+' documents</span></div></div>'+(docs.length?'<div class="table-scroll"><table class="data-table"><thead><tr><th>Document</th><th>Client</th><th>Type</th><th>Status</th><th>Signature</th><th>Uploaded</th><th></th></tr></thead><tbody>'+docs.map(x=>'<tr data-search-text="'+esc((x.title+" "+x.file_name+" "+(cmap.get(x.client_id)?.legal_name||"")).toLowerCase())+'"><td><strong>'+esc(x.title)+'</strong><small>'+esc(x.file_name||"No file")+'</small></td><td>'+esc(cmap.get(x.client_id)?.display_name||cmap.get(x.client_id)?.legal_name||"Unknown")+'</td><td>'+badge(x.category)+'</td><td>'+badge(x.status)+'</td><td>'+(x.requires_signature?badge(x.status==="signed"||x.status==="approved"?"complete":"pending"):"—")+'</td><td>'+date(x.created_at)+'</td><td><button class="small-button" data-doc-open="'+x.id+'">Open</button></td></tr>').join("")+'</tbody></table></div>':'<div class="mini-empty">No client documents have been uploaded or shared.</div>')+'</section>'+
 '<div class="inline-note"><strong>Private storage:</strong> Client files use a dedicated private storage bucket, separate from public website media. Files appear only in the linked client portal and authorized staff workspace.</div>';
}
async function uploadDocument(clientId){
 const c=await supabase.from(table.clients).select("display_name,legal_name").eq("id",clientId).single();if(c.error)throw c.error;
 $("#modal-root").innerHTML='<div class="modal-backdrop"><section class="modal-card wide"><header class="modal-head"><div><p class="eyebrow">CLIENT DOCUMENT DELIVERY</p><h2>Share a file or agreement</h2><p>'+esc(c.data.display_name||c.data.legal_name)+'</p></div><button class="icon-button" data-close-modal>×</button></header><form id="document-form" class="form-grid">'+f("Document title","title","","text",{required:true})+sel("Document category","category","agreement",["agreement","eula","policy","handbook","compliance","onboarding","offboarding","deliverable","other"].map(x=>({value:x,label:x.replace(/_/g," ")})))+f("Due date (optional)","due_at","","date")+f("Choose file","file","","file",{required:true})+ta("Description / instructions for client","description","",true)+'<div class="form-field full"><label class="check-row"><input type="checkbox" name="requires_signature"> Requires client approval or signature</label><label class="check-row"><input type="checkbox" name="share_now" checked> Share in client portal immediately</label></div>'+sel("Signature action","signature_action","signed",[{value:"signed",label:"Sign this document"},{value:"approved",label:"Approve / acknowledge"}])+'<div class="form-actions form-field full"><button class="button" type="button" data-close-modal>Cancel</button><button class="button primary" type="submit">Upload and save</button></div></form></section></div>';
 $("#document-form").addEventListener("submit",async e=>{
  e.preventDefault();const b=e.submitter;if(b)b.disabled=true;let filePath="";
  try{
   const form=e.currentTarget,fd=new FormData(form),file=fd.get("file");if(!(file instanceof File)||!file.size)throw new Error("Choose a file to upload.");
   if(file.size>50*1024*1024)throw new Error("Files must be 50 MB or smaller.");
   const ext=(file.name.split(".").pop()||"file").replace(/[^a-z0-9]/gi,"").toLowerCase();
   const id=crypto.randomUUID();filePath=clientId+"/"+id+"/"+id+"-"+file.name.replace(/[^a-zA-Z0-9._-]/g,"_");
   const up=await supabase.storage.from(BUCKET).upload(filePath,file,{contentType:file.type||"application/octet-stream",upsert:false});if(up.error)throw up.error;
   const shared=fd.get("share_now")==="on",sign=fd.get("requires_signature")==="on";
   const payload={id,client_id:clientId,title:fd.get("title"),description:fd.get("description")||"",category:fd.get("category"),file_path:filePath,file_name:file.name,mime_type:file.type||"application/octet-stream",size_bytes:file.size,status:shared?"shared":"draft",requires_signature:sign,signature_action:fd.get("signature_action"),due_at:fd.get("due_at")||null,shared_at:shared?new Date().toISOString():null,uploaded_by:currentUser.id,created_by:currentUser.id};
   const saved=await supabase.from(table.documents).insert(payload);if(saved.error)throw saved.error;
   await event(clientId,"document_shared",shared?"Document shared":"Document uploaded",payload.title+" · "+(sign?"Signature requested":payload.category),shared);
   await log("upload_client_document","hr_client_document",id,{client_id:clientId,category:payload.category,requires_signature:sign});
   $("#modal-root").innerHTML="";toast(shared?"Document uploaded and shared with client.":"Document saved as a draft.");if(currentView==="detail"){clientTab="documents";await clientDetail();}else await documents();
  }catch(x){if(filePath)await supabase.storage.from(BUCKET).remove([filePath]).catch(()=>{});toast(x.message||"Upload failed.",true);if(b)b.disabled=false;}
 });
}
async function openDocument(id){
 const r=await supabase.from(table.documents).select("*").eq("id",id).single();if(r.error)throw r.error;const d=r.data;
 let link="";
 if(d.file_path){const signed=await supabase.storage.from(BUCKET).createSignedUrl(d.file_path,600);if(signed.error)throw signed.error;link=signed.data.signedUrl;}
 const signatures=await supabase.from(table.signatures).select("*").eq("document_id",id).order("signed_at",{ascending:false});
 const rows=signatures.data||[];
 $("#modal-root").innerHTML='<div class="modal-backdrop"><section class="modal-card"><header class="modal-head"><div><p class="eyebrow">DOCUMENT RECORD</p><h2>'+esc(d.title)+'</h2></div><button class="icon-button" data-close-modal>×</button></header><div class="document-details"><div>'+badge(d.status)+' '+badge(d.category)+'</div><p>'+esc(d.description||"No instructions recorded.")+'</p><p><strong>File:</strong> '+esc(d.file_name||"No file attached")+'</p><p><strong>Client due date:</strong> '+date(d.due_at)+'</p><p><strong>Signature:</strong> '+(d.requires_signature?"Required":"Not required")+'</p>'+(link?'<a class="button primary" target="_blank" rel="noopener" href="'+esc(link)+'">Open secure file ↗</a>':'')+'<h3>Approval history</h3>'+(rows.length?rows.map(x=>'<div class="signature-row"><strong>'+esc(x.signer_name)+'</strong> '+badge(x.action)+'<small>'+dt(x.signed_at)+' · '+esc(x.signer_email)+'</small><p>'+esc(x.consent_text)+'</p></div>').join(""):'<p>No client approval recorded yet.</p>')+'</div></section></div>';
}
async function serviceCatalog(){
 const catalog=await rows(table.catalog,"sort_order",true);
 $("#heading-actions").innerHTML='<button class="button primary" data-add-service>＋ Add service</button>';
 $("#view-content").innerHTML='<section class="panel-card"><div class="panel-title"><h3>HR outsourcing service menu</h3><span>'+catalog.filter(x=>x.is_active).length+' active services</span></div><p class="muted">Use this catalogue to select the HR services offered to each client. Disable or edit services to match your actual service agreements.</p><div class="service-catalog-grid">'+catalog.map(x=>'<article class="catalog-card"><span>'+esc(x.category)+'</span><h3>'+esc(x.name)+'</h3><p>'+esc(x.description)+'</p><div>'+badge(x.is_active?"available":"hidden")+'<button class="small-button" data-service-edit="'+x.id+'">Edit</button></div></article>').join("")+'</div></section>';
}
async function serviceModal(row=null){
 $("#modal-root").innerHTML='<div class="modal-backdrop"><section class="modal-card"><header class="modal-head"><div><p class="eyebrow">HR SERVICE CATALOG</p><h2>'+(row?"Edit service":"Add an HR service")+'</h2></div><button class="icon-button" data-close-modal>×</button></header><form id="service-form" class="form-grid">'+f("Service name","name",row?.name||"","text",{required:true})+f("Service code","service_code",row?.service_code||"") +f("Category","category",row?.category||"HR support")+f("Sort order","sort_order",row?.sort_order??100,"number")+ta("Description","description",row?.description||"")+ '<div class="form-field full"><label class="check-row"><input type="checkbox" name="is_active"'+(row?.is_active===false?"":" checked")+'> Show as available service</label></div><div class="form-actions form-field full"><button type="button" class="button" data-close-modal>Cancel</button><button class="button primary" type="submit">Save service</button></div></form></section></div>';
 $("#service-form").addEventListener("submit",async e=>{e.preventDefault();const v=Object.fromEntries(new FormData(e.currentTarget).entries());const payload={...v,service_code:String(v.service_code||v.name).toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,""),sort_order:Number(v.sort_order||100),is_active:e.currentTarget.elements.is_active.checked,updated_at:new Date().toISOString()};const r=row?await supabase.from(table.catalog).update(payload).eq("id",row.id):await supabase.from(table.catalog).insert(payload);if(r.error){toast(r.error.message,true);return;}$("#modal-root").innerHTML="";toast("Service saved.");await serviceCatalog();});
}
async function lifecycleGlobalSupport(){}
async function support(){
 const [tickets,cs]=await Promise.all([rows(table.tickets,"last_message_at"),rows(table.clients,"legal_name",true)]);
 const cmap=new Map(cs.map(x=>[x.id,x]));
 const open=tickets.filter(x=>!["resolved","closed"].includes(x.status)).length;
 $("#view-content").innerHTML='<section class="table-panel"><div class="table-toolbar"><strong>Client support inbox</strong><div class="filter-row"><input type="search" data-search placeholder="Search tickets or client"><select data-ticket-filter><option value="">All states</option>'+["new","open","waiting_client","resolved","closed"].map(x=>'<option value="'+x+'">'+x.replace("_"," ")+'</option>').join("")+'</select><span>'+open+' open · '+tickets.length+' total</span></div></div>'+(tickets.length?'<div class="table-scroll"><table class="data-table"><thead><tr><th>Ticket</th><th>Client</th><th>Category</th><th>Priority</th><th>Status</th><th>Last update</th><th></th></tr></thead><tbody>'+tickets.map(x=>'<tr data-ticket-status="'+x.status+'" data-search-text="'+esc(("#"+x.ticket_number+" "+x.subject+" "+(cmap.get(x.client_id)?.legal_name||"")).toLowerCase())+'"><td><strong>#'+x.ticket_number+' · '+esc(x.subject)+'</strong></td><td>'+esc(cmap.get(x.client_id)?.display_name||cmap.get(x.client_id)?.legal_name||"Unknown")+'</td><td>'+esc(x.category)+'</td><td>'+badge(x.priority)+'</td><td>'+badge(x.status)+'</td><td>'+dt(x.last_message_at)+'</td><td><button class="small-button" data-open-ticket="'+x.id+'">Open inbox</button></td></tr>').join("")+'</tbody></table></div>':'<div class="mini-empty">No client support requests yet. New client-portal messages will arrive here.</div>')+'</section>';
}
async function ticketView(id){
 activeTicketId=id;
 const t=await supabase.from(table.tickets).select("*").eq("id",id).single();if(t.error)throw t.error;
 const client=await supabase.from(table.clients).select("legal_name,display_name").eq("id",t.data.client_id).single();
 const msgs=await supabase.from(table.messages).select("*").eq("ticket_id",id).order("created_at");
 if(msgs.error)throw msgs.error;
 $("#modal-root").innerHTML='<div class="modal-backdrop"><section class="modal-card wide ticket-modal"><header class="modal-head"><div><p class="eyebrow">SUPPORT INBOX · #'+t.data.ticket_number+'</p><h2>'+esc(t.data.subject)+'</h2><p>'+esc(client.data?.display_name||client.data?.legal_name||"Client")+'</p></div><button class="icon-button" data-close-modal>×</button></header><div class="ticket-controls">'+sel("Status","status",t.data.status,["new","open","waiting_client","resolved","closed"].map(x=>({value:x,label:x.replace("_"," ")})))+sel("Priority","priority",t.data.priority,["low","normal","high","urgent"].map(x=>({value:x,label:x})))+'</div><div class="message-thread">'+(msgs.data||[]).map(x=>'<article class="message '+(x.is_internal?"internal":"")+'"><div><strong>'+esc(x.sender_name||"User")+'</strong><span>'+dt(x.created_at)+'</span>'+ (x.is_internal?badge("internal note"):"")+'</div><p>'+esc(x.body)+'</p></article>').join("")+'</div><form id="ticket-reply" class="ticket-reply"><textarea name="body" placeholder="Write a reply to the client…" required></textarea><label class="check-row"><input name="is_internal" type="checkbox"> Internal note (client will not see this)</label><div class="form-actions"><button class="button" type="button" data-close-modal>Close</button><button class="button primary" type="submit">Send reply</button></div></form></section></div>';
 $("#ticket-reply").addEventListener("submit",async e=>{e.preventDefault();const v=Object.fromEntries(new FormData(e.currentTarget).entries());const internal=e.currentTarget.elements.is_internal.checked;const b=e.submitter;if(b)b.disabled=true;try{const r=await supabase.from(table.messages).insert({ticket_id:id,sender_id:currentUser.id,sender_name:currentProfile.full_name||currentUser.email,body:v.body,is_internal:internal});if(r.error)throw r.error;await supabase.from(table.tickets).update({status:internal?t.data.status:"waiting_client",updated_at:new Date().toISOString(),last_message_at:new Date().toISOString()}).eq("id",id);await log("reply_support_ticket","hr_support_ticket",id,{internal});toast(internal?"Internal note saved.":"Reply sent.");await ticketView(id);}catch(x){toast(x.message,true);if(b)b.disabled=false;}});
 each(all(".ticket-controls select"),select=>select.addEventListener("change",async e=>{const payload={updated_at:new Date().toISOString(),[e.target.name]:e.target.value};const u=await supabase.from(table.tickets).update(payload).eq("id",id);if(u.error)toast(u.error.message,true);else{toast("Ticket updated.");await ticketView(id);}}));
}
async function createTicket(clientId){
 const clients=await supabase.from(table.clients).select("display_name,legal_name").eq("id",clientId).single();
 const subject=window.prompt("Support request title");if(!subject)return;
 const category=window.prompt("Category (general, compliance, employee_relations, payroll, recruiting, onboarding, documents, urgent)", "general")||"general";
 const r=await supabase.from(table.tickets).insert({client_id:clientId,subject,category,priority:"normal",status:"open",created_by:currentUser.id,assigned_to:currentUser.id}).select().single();if(r.error)throw r.error;
 await event(clientId,"support_ticket_created","Support request opened",subject,true);
 const body=window.prompt("Add the first internal note (optional)","");if(body){await supabase.from(table.messages).insert({ticket_id:r.data.id,sender_id:currentUser.id,sender_name:currentProfile.full_name||currentUser.email,body,is_internal:true});}
 toast("Support request created.");await ticketView(r.data.id);
}


const clientRequestTypes=[
 ["new_hire","New hire / onboarding"],["offboarding","Offboarding"],["employee_change","Employee change"],
 ["recruiting","Recruiting"],["payroll","Payroll"],["timekeeping","Timekeeping"],
 ["leave_accommodation","Leave / accommodation"],["benefits","Benefits"],["employee_relations","Employee relations"],
 ["policy_handbook","Policy / handbook"],["compliance","Compliance"],["training","Training"],
 ["service_change","Service change"],["company_profile","Company profile"],["general","General"]
];
const clientRequestStatuses=["received","triaged","in_progress","waiting_on_client","completed","cancelled"];
async function clientRequests(){
 const [requestResult,clients]=await Promise.all([
  supabase.from(table.requests).select("id,client_id,request_number,request_type,subject,priority,status,employee_name,employee_email,requested_for_date,created_at").order("created_at",{ascending:false}).limit(500),
  rows(table.clients,"legal_name",true)
 ]);
 if(requestResult.error)throw requestResult.error;
 const items=requestResult.data||[];
 const cmap=new Map(clients.map(x=>[x.id,x]));
 const open=items.filter(x=>!["completed","cancelled"].includes(x.status)).length;
 $("#heading-actions").innerHTML='<button class="button" data-view-link="clients">Client database</button>';
 $("#view-content").innerHTML='<section class="table-panel"><div class="table-toolbar"><strong>Client HR request queue</strong><div class="filter-row"><input type="search" data-search placeholder="Search request, client or employee"><select data-client-request-filter><option value="">All statuses</option>'+clientRequestStatuses.map(x=>'<option value="'+x+'">'+x.replace(/_/g," ")+'</option>').join("")+'</select><span>'+open+' active · '+items.length+' total</span></div></div>'+(items.length?'<div class="table-scroll"><table class="data-table"><thead><tr><th>Request</th><th>Client</th><th>Category</th><th>Employee</th><th>Requested date</th><th>Priority</th><th>Status</th><th></th></tr></thead><tbody>'+items.map(x=>'<tr data-client-request-row data-request-status="'+esc(x.status)+'" data-search-text="'+esc([x.request_number,x.subject,cmap.get(x.client_id)?.legal_name,cmap.get(x.client_id)?.display_name,x.employee_name,x.employee_email].join(" ").toLowerCase())+'"><td><strong>#'+esc(x.request_number)+' · '+esc(x.subject)+'</strong><small>'+date(x.created_at)+'</small></td><td>'+esc(cmap.get(x.client_id)?.display_name||cmap.get(x.client_id)?.legal_name||"Unknown")+'</td><td>'+esc(clientRequestTypes.find(t=>t[0]===x.request_type)?.[1]||x.request_type)+'</td><td>'+esc(x.employee_name||"—")+'</td><td>'+date(x.requested_for_date)+'</td><td>'+badge(x.priority)+'</td><td>'+badge(x.status)+'</td><td><button class="small-button" data-open-client-request="'+x.id+'">Review</button></td></tr>').join("")+'</tbody></table></div>':'<div class="mini-empty">No client HR requests yet. New hire, offboarding, payroll, recruiting and other client submissions will appear here.</div>')+'</section>';
}
async function clientRequestView(id){
 const result=await supabase.from(table.requests).select("*").eq("id",id).single();if(result.error)throw result.error;
 const request=result.data;
 const [client,messages,notes,files]=await Promise.all([
  supabase.from(table.clients).select("id,legal_name,display_name").eq("id",request.client_id).single(),
  supabase.from(table.requestMessages).select("*").eq("request_id",id).order("created_at",{ascending:true}),
  supabase.from(table.requestNotes).select("*").eq("request_id",id).order("created_at",{ascending:false}),
  supabase.from(table.uploads).select("id,file_name,mime_type,size_bytes,review_status,created_at").eq("request_id",id).order("created_at",{ascending:false})
 ]);
 if(messages.error)throw messages.error;if(notes.error)throw notes.error;if(files.error)throw files.error;
 const payload=request.payload||{};
 const payloadHtml=Object.entries(payload).filter(([,v])=>v!==null&&v!==undefined&&String(v).trim()!=="").map(([k,v])=>'<div><small>'+esc(k.replace(/_/g," "))+'</small><strong>'+esc(v)+'</strong></div>').join("");
 $("#modal-root").innerHTML='<div class="modal-backdrop"><section class="modal-card wide ticket-modal"><header class="modal-head"><div><p class="eyebrow">CLIENT HR REQUEST · #'+esc(request.request_number)+'</p><h2>'+esc(request.subject)+'</h2><p>'+esc(client.data?.display_name||client.data?.legal_name||"Client")+' · '+esc(clientRequestTypes.find(t=>t[0]===request.request_type)?.[1]||request.request_type)+'</p></div><button class="icon-button" data-close-modal>×</button></header><div class="ticket-controls">'+sel("Workflow status","status",request.status,clientRequestStatuses.map(x=>({value:x,label:x.replace(/_/g," ")})))+'<div class="form-field"><label>Priority</label><div>'+badge(request.priority)+'</div></div><div class="form-field"><label>Submitted</label><div>'+dt(request.created_at)+'</div></div></div><div class="request-payload-grid">'+payloadHtml+'</div><section class="request-staff-section"><h3>Client details</h3><p>'+esc(request.description||"No additional description.")+'</p><p><strong>Employee:</strong> '+esc(request.employee_name||"—")+' · '+esc(request.employee_email||"")+'</p><p><strong>Requested date:</strong> '+date(request.requested_for_date)+'</p><div class="form-actions"><button class="button primary" data-save-request-status="'+id+'">Save workflow status</button></div></section><section class="request-staff-section"><h3>Files attached to this request</h3>'+(files.data?.length?files.data.map(x=>'<div class="request-attachment"><span>'+esc(x.file_name)+'</span><small>'+esc(x.mime_type||"")+' · '+badge(x.review_status)+'</small><button class="small-button" data-client-upload-open="'+x.id+'">Open file</button></div>').join(""):'<p class="muted">No files attached.</p>')+'</section><section class="request-staff-section"><h3>Client-visible conversation</h3><div class="message-thread">'+(messages.data||[]).map(x=>'<article class="message"><div><strong>'+esc(x.sender_name||"Client / HR")+'</strong><span>'+dt(x.created_at)+'</span></div><p>'+esc(x.body)+'</p></article>').join("")+'</div><form id="crm-request-public-reply" class="ticket-reply"><textarea name="body" placeholder="Write an update visible to the client…" required></textarea><div class="form-actions"><button type="submit" class="button primary">Send client update</button></div></form></section><section class="request-staff-section"><h3>Internal staff notes · not visible to client</h3><div class="internal-request-notes">'+(notes.data||[]).map(x=>'<article><p>'+esc(x.note)+'</p><small>'+dt(x.created_at)+'</small></article>').join("")+'</div><form id="crm-request-internal-note" class="ticket-reply"><textarea name="note" placeholder="Add internal triage notes, handoff details or work log…" required></textarea><div class="form-actions"><button type="submit" class="button">Save internal note</button></div></form></section></section></div>';
 $("[data-save-request-status]")?.addEventListener("click",async()=>{
  const status=$("#f-status")?.value;if(!clientRequestStatuses.includes(status))return;
  const update=await supabase.from(table.requests).update({status,assigned_to:currentUser.id,completed_at:status==="completed"?new Date().toISOString():null,updated_at:new Date().toISOString()}).eq("id",id);
  if(update.error){toast(update.error.message,true);return;}
  await log("update_client_hr_request","hr_client_request",id,{status});
  toast("HR request workflow updated.");await clientRequestView(id);
 });
 $("#crm-request-public-reply").addEventListener("submit",async e=>{
  e.preventDefault();const b=e.submitter;if(b)b.disabled=true;
  try{
   const body=new FormData(e.currentTarget).get("body").trim();
   const insert=await supabase.from(table.requestMessages).insert({request_id:id,sender_id:currentUser.id,sender_name:currentProfile.full_name||currentUser.email,body});
   if(insert.error)throw insert.error;
   await supabase.from(table.requests).update({status:"in_progress",assigned_to:currentUser.id,updated_at:new Date().toISOString()}).eq("id",id);
   await event(request.client_id,"client_request_update","HR team responded",request.subject,true);
   await log("reply_client_hr_request","hr_client_request",id,{});
   toast("Client update sent.");await clientRequestView(id);
  }catch(e2){toast(e2.message,true);if(b)b.disabled=false;}
 });
 $("#crm-request-internal-note").addEventListener("submit",async e=>{
  e.preventDefault();const b=e.submitter;if(b)b.disabled=true;
  try{
   const note=new FormData(e.currentTarget).get("note").trim();
   const insert=await supabase.from(table.requestNotes).insert({request_id:id,author_id:currentUser.id,note});
   if(insert.error)throw insert.error;
   await log("add_internal_client_request_note","hr_client_request",id,{});
   toast("Internal note saved.");await clientRequestView(id);
  }catch(e2){toast(e2.message,true);if(b)b.disabled=false;}
 });
}
async function employeeDirectory(){
 const [people,clients]=await Promise.all([rows(table.employees,"last_name",true),rows(table.clients,"legal_name",true)]);
 const cmap=new Map(clients.map(x=>[x.id,x]));
 $("#heading-actions").innerHTML='<button class="button primary" data-new-employee>＋ Add employee</button>';
 $("#view-content").innerHTML='<section class="table-panel"><div class="table-toolbar"><strong>Client employee directory</strong><div class="filter-row"><input type="search" data-search placeholder="Search employee, client, department"><select data-employee-filter><option value="">All statuses</option><option value="active">Active</option><option value="on_leave">On leave</option><option value="onboarding">Onboarding</option><option value="separated">Separated</option></select><span>'+people.length+' records</span></div></div>'+(people.length?'<div class="table-scroll"><table class="data-table"><thead><tr><th>Employee</th><th>Client</th><th>Department / role</th><th>Employment</th><th>Hire date</th><th></th></tr></thead><tbody>'+people.map(x=>'<tr data-employee-row data-employee-status="'+x.employment_status+'" data-search-text="'+esc([x.first_name,x.last_name,x.work_email,x.department,x.job_title,cmap.get(x.client_id)?.legal_name,cmap.get(x.client_id)?.display_name].join(" ").toLowerCase())+'"><td><strong>'+esc(x.first_name+" "+x.last_name)+'</strong><small>'+esc(x.work_email||"No work email")+'</small></td><td>'+esc(cmap.get(x.client_id)?.display_name||cmap.get(x.client_id)?.legal_name||"Unknown")+'</td><td>'+esc(x.department||"—")+'<small>'+esc(x.job_title||"")+'</small></td><td>'+badge(x.employment_status)+' '+badge(x.employment_type)+'</td><td>'+date(x.hire_date)+'</td><td><button class="small-button" data-edit-employee="'+x.id+'">Edit</button></td></tr>').join("")+'</tbody></table></div>':'<div class="mini-empty">No employee records yet. Add an employee record or onboard someone from a client request.</div>')+'</section><div class="inline-note"><strong>Client visibility:</strong> Client users see only their own organization’s shared directory fields. Staff may update records here; sensitive identity, tax and banking information is intentionally excluded.</div>';
}
async function employeeModal(row=null){
 const clients=await rows(table.clients,"legal_name",true);
 if(!clients.length)throw new Error("Create a client account before adding an employee.");
 const fields=sel("Client organization","client_id",row?.client_id||activeClientId||clients[0].id,clients.map(x=>({value:x.id,label:x.display_name||x.legal_name})),true)+
 f("Employee number","employee_number",row?.employee_number||"")+
 f("First name","first_name",row?.first_name||"","text",{required:true})+
 f("Last name","last_name",row?.last_name||"","text",{required:true})+
 f("Work email","work_email",row?.work_email||"","email")+
 f("Department","department",row?.department||"")+
 f("Job title","job_title",row?.job_title||"")+
 sel("Employment type","employment_type",row?.employment_type||"regular",["regular","part_time","temporary","contractor","intern","other"].map(x=>({value:x,label:x.replace(/_/g," ")})))+
 sel("Employment status","employment_status",row?.employment_status||"active",["active","on_leave","onboarding","separated"].map(x=>({value:x,label:x.replace(/_/g," ")})))+
 f("Hire date","hire_date",row?.hire_date||"","date")+
 f("Separation date","separation_date",row?.separation_date||"","date")+
 f("Work location","work_location",row?.work_location||"")+
 f("Manager","manager_name",row?.manager_name||"");
 $("#modal-root").innerHTML='<div class="modal-backdrop"><section class="modal-card wide"><header class="modal-head"><div><p class="eyebrow">WORKFORCE DIRECTORY</p><h2>'+(row?"Update employee record":"Add employee record")+'</h2></div><button class="icon-button" data-close-modal>×</button></header><form id="employee-form" class="form-grid">'+fields+'<div class="form-actions form-field full"><button class="button" type="button" data-close-modal>Cancel</button><button class="button primary" type="submit">Save employee</button></div></form></section></div>';
 $("#employee-form").addEventListener("submit",async e=>{
  e.preventDefault();const b=e.submitter;if(b)b.disabled=true;
  try{
   const v=Object.fromEntries(new FormData(e.currentTarget).entries());
   const payload={...v,hire_date:v.hire_date||null,separation_date:v.separation_date||null,updated_at:new Date().toISOString()};
   const result=row?await supabase.from(table.employees).update(payload).eq("id",row.id):await supabase.from(table.employees).insert({...payload});
   if(result.error)throw result.error;
   await event(v.client_id,row?"employee_record_updated":"employee_record_added",row?"Employee record updated":"Employee added",v.first_name+" "+v.last_name,true);
   await log(row?"update_client_employee":"create_client_employee","hr_client_employee",row?.id||v.work_email,{client_id:v.client_id});
   $("#modal-root").innerHTML="";toast("Employee record saved.");await employeeDirectory();
  }catch(e2){toast(e2.message,true);if(b)b.disabled=false;}
 });
}
async function clientCalendar(){
 const [items,clients]=await Promise.all([rows(table.calendar,"due_at",true),rows(table.clients,"legal_name",true)]);
 const cmap=new Map(clients.map(x=>[x.id,x]));
 $("#heading-actions").innerHTML='<button class="button primary" data-new-calendar>＋ Add HR date</button>';
 $("#view-content").innerHTML='<section class="table-panel"><div class="table-toolbar"><strong>Client HR calendar</strong><div class="filter-row"><input type="search" data-search placeholder="Search event or client"><select data-calendar-filter><option value="">All event types</option>'+["payroll","benefits","compliance","renewal","onboarding","meeting","training","other"].map(x=>'<option value="'+x+'">'+x+'</option>').join("")+'</select><span>'+items.filter(x=>x.status==="scheduled").length+' scheduled · '+items.length+' total</span></div></div>'+(items.length?'<div class="table-scroll"><table class="data-table"><thead><tr><th>Date / time</th><th>Client</th><th>Event</th><th>Type</th><th>Visibility</th><th>Status</th><th></th></tr></thead><tbody>'+items.map(x=>'<tr data-calendar-row data-calendar-type="'+x.event_type+'" data-search-text="'+esc([x.title,cmap.get(x.client_id)?.legal_name,cmap.get(x.client_id)?.display_name].join(" ").toLowerCase())+'"><td>'+dt(x.due_at||x.starts_at)+'</td><td>'+esc(cmap.get(x.client_id)?.display_name||cmap.get(x.client_id)?.legal_name||"Unknown")+'</td><td><strong>'+esc(x.title)+'</strong><small>'+esc(x.description||"")+'</small></td><td>'+badge(x.event_type)+'</td><td>'+badge(x.client_visible?"client visible":"internal")+'</td><td>'+badge(x.status)+'</td><td><button class="small-button" data-edit-calendar="'+x.id+'">Edit</button></td></tr>').join("")+'</tbody></table></div>':'<div class="mini-empty">No calendar items. Add payroll cutoffs, compliance reminders, renewal dates, meetings and training sessions.</div>')+'</section>';
}
async function calendarModal(row=null){
 const clients=await rows(table.clients,"legal_name",true);
 if(!clients.length)throw new Error("Create a client account before scheduling a client event.");
 const fields=sel("Client organization","client_id",row?.client_id||activeClientId||clients[0].id,clients.map(x=>({value:x.id,label:x.display_name||x.legal_name})),true)+
 f("Event title","title",row?.title||"","text",{required:true})+
 sel("Event type","event_type",row?.event_type||"compliance",["payroll","benefits","compliance","renewal","onboarding","meeting","training","other"].map(x=>({value:x,label:x})))+
 f("Start date and time","starts_at",row?.starts_at?dtInput(row.starts_at):"","datetime-local")+
 f("Due date and time","due_at",row?.due_at?dtInput(row.due_at):"","datetime-local")+
 f("Location / meeting link","location",row?.location||"","text")+
 ta("Description / instructions","description",row?.description||"")+
 sel("Status","status",row?.status||"scheduled",["scheduled","completed","cancelled"].map(x=>({value:x,label:x})))+
 '<div class="form-field full"><label class="check-row"><input type="checkbox" name="client_visible"'+(row?.client_visible===false?"":" checked")+'> Show this event in the client portal</label></div>';
 $("#modal-root").innerHTML='<div class="modal-backdrop"><section class="modal-card wide"><header class="modal-head"><div><p class="eyebrow">CLIENT HR CALENDAR</p><h2>'+(row?"Edit HR date":"Schedule an HR date")+'</h2></div><button class="icon-button" data-close-modal>×</button></header><form id="calendar-form" class="form-grid">'+fields+'<div class="form-actions form-field full"><button class="button" type="button" data-close-modal>Cancel</button><button class="button primary" type="submit">Save calendar item</button></div></form></section></div>';
 $("#calendar-form").addEventListener("submit",async e=>{
  e.preventDefault();const b=e.submitter;if(b)b.disabled=true;
  try{
   const form=e.currentTarget,v=Object.fromEntries(new FormData(form).entries());
   const payload={client_id:v.client_id,title:v.title,description:v.description||"",event_type:v.event_type,starts_at:v.starts_at?new Date(v.starts_at).toISOString():null,due_at:v.due_at?new Date(v.due_at).toISOString():null,location:v.location||"",status:v.status,client_visible:form.elements.client_visible.checked,updated_at:new Date().toISOString()};
   const result=row?await supabase.from(table.calendar).update(payload).eq("id",row.id):await supabase.from(table.calendar).insert({...payload,created_by:currentUser.id});
   if(result.error)throw result.error;
   await event(v.client_id,row?"calendar_item_updated":"calendar_item_created",row?"HR date updated":"HR date scheduled",v.title,payload.client_visible);
   await log(row?"update_client_calendar":"create_client_calendar","hr_client_calendar_item",row?.id||v.title,{client_id:v.client_id,visible:payload.client_visible});
   $("#modal-root").innerHTML="";toast("HR calendar item saved.");await clientCalendar();
  }catch(e2){toast(e2.message,true);if(b)b.disabled=false;}
 });
}

async function incomingUploads(){
 const [files,cs]=await Promise.all([rows("hr_client_uploads"),rows(table.clients,"legal_name",true)]);
 const cmap=new Map(cs.map(x=>[x.id,x]));
 $("#heading-actions").innerHTML='<button class="button" data-view-link="clients">Open client database</button>';
 $("#view-content").innerHTML='<section class="table-panel"><div class="table-toolbar"><strong>Files submitted by clients</strong><div class="filter-row"><input type="search" data-search placeholder="Search client or file name"><select data-upload-filter><option value="">All review states</option><option value="pending">Pending review</option><option value="reviewed">Reviewed</option><option value="accepted">Accepted</option><option value="rejected">Rejected</option></select><span>'+files.filter(x=>x.review_status==="pending").length+' pending · '+files.length+' total</span></div></div>'+(files.length?'<div class="table-scroll"><table class="data-table"><thead><tr><th>Client</th><th>File</th><th>Description</th><th>Uploaded</th><th>Review state</th><th>Actions</th></tr></thead><tbody>'+files.map(x=>'<tr data-upload-row data-review="'+x.review_status+'" data-search-text="'+esc((x.file_name+" "+(cmap.get(x.client_id)?.legal_name||"")).toLowerCase())+'"><td><strong>'+esc(cmap.get(x.client_id)?.display_name||cmap.get(x.client_id)?.legal_name||"Unknown")+'</strong></td><td><strong>'+esc(x.file_name)+'</strong><small>'+esc(x.mime_type||"")+' · '+(x.size_bytes?Math.round(x.size_bytes/1024)+" KB":"size unknown")+'</small></td><td>'+esc(x.description||"—")+'</td><td>'+date(x.created_at)+'</td><td>'+badge(x.review_status)+'</td><td><div class="table-actions"><button class="small-button" data-client-upload-open="'+x.id+'">Open file</button><button class="small-button" data-client-upload-review="'+x.id+'" data-status="reviewed">Reviewed</button><button class="small-button" data-client-upload-review="'+x.id+'" data-status="accepted">Accept</button></div></td></tr>').join("")+'</tbody></table></div>':'<div class="mini-empty">No files have been submitted by clients. Client uploads will appear here for review.</div>')+'</section><div class="inline-note"><strong>Security:</strong> Files are stored in a private bucket. Only staff with client-management access and users linked to the relevant client account can retrieve them.</div>';
}
async function openClientUpload(id){
 const r=await supabase.from("hr_client_uploads").select("*").eq("id",id).single();if(r.error)throw r.error;
 const signed=await supabase.storage.from(BUCKET).createSignedUrl(r.data.file_path,600);if(signed.error)throw signed.error;
 window.open(signed.data.signedUrl,"_blank","noopener");
}
async function reviewClientUpload(id,status){
 const r=await supabase.from("hr_client_uploads").update({review_status:status,reviewed_by:currentUser.id,reviewed_at:new Date().toISOString()}).eq("id",id);
 if(r.error)throw r.error;
 await log("review_client_upload","hr_client_upload",id,{status});
 toast("Client file marked "+status+".");
 await incomingUploads();
}

async function activity(){
 const events=await rows(table.events);
 const cs=await rows(table.clients,"legal_name",true),map=new Map(cs.map(x=>[x.id,x]));
 $("#view-content").innerHTML='<section class="table-panel"><div class="table-toolbar"><strong>Client account history</strong><span>'+events.length+' recorded events</span></div>'+(events.length?'<div class="table-scroll"><table class="data-table"><thead><tr><th>Date</th><th>Client</th><th>Event</th><th>Details</th><th>Visibility</th></tr></thead><tbody>'+events.map(x=>'<tr><td>'+dt(x.created_at)+'</td><td><strong>'+esc(map.get(x.client_id)?.display_name||map.get(x.client_id)?.legal_name||"Unknown")+'</strong></td><td>'+esc(x.title)+'</td><td>'+esc(x.description||"")+'</td><td>'+badge(x.visible_to_client?"client visible":"internal")+'</td></tr>').join("")+'</tbody></table></div>':'<div class="mini-empty">No client events recorded yet.</div>')+'</section>';
}
document.addEventListener("click",async e=>{
 try{
  const nav=e.target.closest("[data-view]");if(nav){void log("view_section","crm_section",nav.dataset.view);await view(nav.dataset.view);return;}
  const link=e.target.closest("[data-view-link]");if(link){await view(link.dataset.viewLink);return;}
  if(e.target.closest("[data-close-modal]")){$("#modal-root").innerHTML="";return;}
  if(e.target.closest("[data-new-client]")){await clientModal();return;}
  const open=e.target.closest("[data-open-client]");if(open){activeClientId=open.dataset.openClient;clientTab="overview";await view("detail");return;}
  const edit=e.target.closest("[data-client-edit]");if(edit){const c=await supabase.from(table.clients).select("*").eq("id",edit.dataset.clientEdit).single();if(c.error)throw c.error;await clientModal(c.data);return;}
  const tab=e.target.closest("[data-client-tab]");if(tab){clientTab=tab.dataset.clientTab;await clientDetail();return;}
  const upload=e.target.closest("[data-new-document]");if(upload){await uploadDocument(upload.dataset.newDocument);return;}
  if(e.target.closest("[data-new-document-global]")){const cs=await rows(table.clients,"legal_name",true);if(!cs.length){toast("Add a client before uploading a client document.",true);return;}const choice=window.prompt("Enter the client name or exact client ID:\n"+cs.map(x=>x.display_name||x.legal_name).join("\n"));if(!choice)return;const c=cs.find(x=>x.id===choice||x.legal_name.toLowerCase()===choice.toLowerCase()||String(x.display_name).toLowerCase()===choice.toLowerCase());if(!c){toast("Client not found. Open the client account and upload from its Documents tab.",true);return;}await uploadDocument(c.id);return;}
  const doc=e.target.closest("[data-doc-open]");if(doc){await openDocument(doc.dataset.docOpen);return;}
  const clientFile=e.target.closest("[data-client-upload-open]");if(clientFile){await openClientUpload(clientFile.dataset.clientUploadOpen);return;}
  const fileReview=e.target.closest("[data-client-upload-review]");if(fileReview){await reviewClientUpload(fileReview.dataset.clientUploadReview,fileReview.dataset.status);return;}
  const task=e.target.closest("[data-task-status]");if(task&&task.tagName==="BUTTON"){await taskStatus(task.dataset.taskStatus);return;}
  const svc=e.target.closest("[data-service-toggle]");if(svc){await toggleService(svc.dataset.serviceToggle,svc.dataset.assignment,svc.dataset.next);return;}
  const addService=e.target.closest("[data-add-service]");if(addService){await serviceModal();return;}
  const editService=e.target.closest("[data-service-edit]");if(editService){const r=await supabase.from(table.catalog).select("*").eq("id",editService.dataset.serviceEdit).single();if(r.error)throw r.error;await serviceModal(r.data);return;}
  const clientRequest=e.target.closest("[data-open-client-request]");if(clientRequest){await clientRequestView(clientRequest.dataset.openClientRequest);return;}
  if(e.target.closest("[data-new-employee]")){await employeeModal();return;}
  const editEmployee=e.target.closest("[data-edit-employee]");if(editEmployee){const row=await supabase.from(table.employees).select("*").eq("id",editEmployee.dataset.editEmployee).single();if(row.error)throw row.error;await employeeModal(row.data);return;}
  if(e.target.closest("[data-new-calendar]")){await calendarModal();return;}
  const editCalendar=e.target.closest("[data-edit-calendar]");if(editCalendar){const row=await supabase.from(table.calendar).select("*").eq("id",editCalendar.dataset.editCalendar).single();if(row.error)throw row.error;await calendarModal(row.data);return;}
  const ticket=e.target.closest("[data-open-ticket]");if(ticket){await ticketView(ticket.dataset.openTicket);return;}
  const newTicket=e.target.closest("[data-new-ticket]");if(newTicket){await createTicket(newTicket.dataset.newTicket);return;}
  const unlink=e.target.closest("[data-unlink-user]");if(unlink){if(!confirm("Unlink this client portal login? The user account will remain active but will no longer access this client."))return;await adminRequest("PATCH",{action:"unlink_client",id:unlink.dataset.unlinkUser,clientId:activeClientId});toast("Client portal login unlinked.");await clientDetail();return;}
  if(e.target.closest("[data-retry]"))await view(currentView);
 }catch(err){toast(err.message||"The action could not be completed.",true);}
});
document.addEventListener("change",e=>{
 if(e.target.matches("[data-client-filter]")){const v=e.target.value;each(all("[data-client-row]"),x=>x.hidden=!!v&&x.dataset.stage!==v);}
 if(e.target.matches("[data-phase-filter]")){each(all("[data-phase]"),x=>x.hidden=!!e.target.value&&x.dataset.phase!==e.target.value);}
 if(e.target.matches("[data-task-filter]")){each(all("[data-task-status]").filter(x=>x.tagName==="TR"),x=>x.hidden=!!e.target.value&&x.dataset.taskStatus!==e.target.value);}
 if(e.target.matches("[data-ticket-filter]")){each(all("[data-ticket-status]").filter(x=>x.tagName==="TR"),x=>x.hidden=!!e.target.value&&x.dataset.ticketStatus!==e.target.value);}
 if(e.target.matches("[data-upload-filter]")){each(all("[data-upload-row]"),x=>x.hidden=!!e.target.value&&x.dataset.review!==e.target.value);}
 if(e.target.matches("[data-client-request-filter]")){each(all("[data-client-request-row]"),x=>x.hidden=!!e.target.value&&x.dataset.requestStatus!==e.target.value);}
 if(e.target.matches("[data-employee-filter]")){each(all("[data-employee-row]"),x=>x.hidden=!!e.target.value&&x.dataset.employeeStatus!==e.target.value);}
 if(e.target.matches("[data-calendar-filter]")){each(all("[data-calendar-row]"),x=>x.hidden=!!e.target.value&&x.dataset.calendarType!==e.target.value);}
});
document.addEventListener("input",e=>{
 if(!e.target.matches("[data-search]"))return;const q=e.target.value.toLowerCase().trim();
 each(all("[data-client-row],[data-search-text]"),x=>{if(x.hasAttribute("data-client-row")||x.closest(".data-table"))x.hidden=!!q&&!String(x.dataset.searchText||"").includes(q);});
});
$("#login-form").addEventListener("submit",login);
$("#password-form").addEventListener("submit",changePassword);
$("#signout-button").addEventListener("click",signout);
async function init(){showOnly("loading-view");try{await config();await checkSetup();const s=(await supabase.auth.getSession()).data.session;if(s){try{await loadProfile();if(currentProfile.must_change_password)showOnly("password-view");else await enter();return;}catch(e){await supabase.auth.signOut();showOnly("login-view");$("#login-error").textContent=e.message;$("#login-error").hidden=false;return;}}showOnly("login-view");}catch(e){showOnly("login-view");$("#login-error").textContent=e.message||"VisionHR CRM could not connect.";$("#login-error").hidden=false;}}
init();
