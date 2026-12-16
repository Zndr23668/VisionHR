import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/+esm";
const $=s=>document.querySelector(s),$$=s=>Array.from(document.querySelectorAll(s));
const bucket="visionhr-client-files";
let supabase,user,profile,client,clientLinks=[],activeView="overview",activeTicketId=null,toastTimer;
const sectionMeta={
 overview:["Overview","YOUR ACCOUNT","Your HR service relationship at a glance."],
 services:["HR services","YOUR SERVICES","The HR support services currently assigned to your organization."],
 documents:["Documents & approvals","SECURE DOCUMENTS","Files, agreements, policies and items awaiting your approval."],
 uploads:["Send files to HR","SECURE FILE EXCHANGE","Send records and documents directly to your Visions HR team."],
 support:["Support inbox","CLIENT SUPPORT","Ask a question, send a request and follow the conversation."],
 updates:["Tasks & updates","SERVICE UPDATES","Client-visible onboarding tasks, actions and account updates."]
};
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function date(v){if(!v)return "—";const d=new Date(v);return Number.isNaN(d.getTime())?"—":d.toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"});}
function dt(v){if(!v)return "—";const d=new Date(v);return Number.isNaN(d.getTime())?"—":d.toLocaleString(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});}
function badge(v){const c=String(v||"unknown").toLowerCase().replace(/[^a-z0-9_-]/g,"-");return '<span class="client-pill '+c+'">'+esc(String(v||"unknown").replace(/_/g," "))+'</span>';}
function show(id){["client-login-view","client-workspace","client-password-view"].forEach(n=>{const el=document.getElementById(n);if(el)el.hidden=n!==id;});}
function errorMessage(selector,msg){const el=$(selector);if(el){el.textContent=msg;el.hidden=!msg;}}
function toast(msg,error=false){const el=$("#client-toast");el.textContent=msg;el.classList.toggle("error",error);el.classList.add("visible");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("visible"),3600);}
async function setup(){
 const r=await fetch("/api/config",{cache:"no-store"}),d=await r.json();
 if(!r.ok||!d.ok||!d.url||!d.publishableKey)throw new Error(d.error||"Client portal configuration is unavailable.");
 supabase=createClient(d.url,d.publishableKey,{auth:{autoRefreshToken:true,persistSession:true,detectSessionInUrl:false}});
}
async function adminRequest(body){const s=(await supabase.auth.getSession()).data.session;if(!s?.access_token)throw new Error("Sign in again.");const r=await fetch("/api/admin-users",{method:"PATCH",headers:{"Content-Type":"application/json",Authorization:"Bearer "+s.access_token,"x-visionhr-app":"client_portal"},body:JSON.stringify(body)});const d=await r.json();if(!r.ok||!d.ok)throw new Error(d.error||"The request could not be completed.");return d;}
async function log(action,type,id,details={}){try{const s=(await supabase.auth.getSession()).data.session;if(!s?.access_token)return;await fetch("/api/activity",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+s.access_token,"x-visionhr-app":"client_portal"},body:JSON.stringify({action,entity_type:type,entity_id:String(id||""),details}),cache:"no-store"});}catch(e){console.warn("Client activity could not be logged",e);}}
async function loadProfile(){
 const auth=await supabase.auth.getUser();if(auth.error||!auth.data.user)throw new Error("Your session has expired. Sign in again.");user=auth.data.user;
 const r=await supabase.from("admin_users").select("id,email,full_name,role,status,must_change_password").eq("id",user.id).single();
 if(r.error||!r.data||r.data.role!=="client"||r.data.status!=="active"){await supabase.auth.signOut();throw new Error("This account is not enabled for client portal access. Contact Visions HR.");}
 profile=r.data;
 const links=await supabase.from("hr_client_portal_users").select("id,client_id,contact_name,email,is_primary,status").eq("user_id",user.id).eq("status","active");
 if(links.error)throw new Error("The client portal database has not been set up yet. Contact Visions HR.");
 clientLinks=links.data||[];if(!clientLinks.length)throw new Error("Your login is not linked to a client account yet. Contact your Visions HR representative.");
 const ids=clientLinks.map(x=>x.client_id);
 const clients=await supabase.from("hr_clients").select("id,legal_name,display_name,status,service_plan,contract_start,contract_end").in("id",ids);
 if(clients.error)throw clients.error;
 const found=clients.data||[];
 if(!found.length)throw new Error("The client account linked to this login could not be found.");
 client=found.find(c=>clientLinks.some(l=>l.client_id===c.id&&l.is_primary))||found[0];
}
function updateHeader(){
 $("#client-user-email").textContent=profile.email;
 $("#client-name").textContent=client.display_name||client.legal_name||profile.full_name||"Client";
 $("#client-company-name").textContent=client.legal_name+(client.service_plan?" · "+client.service_plan:"");
 $("#header-public-links").hidden=true;$("#header-user-actions").hidden=false;
}
async function enter(){
 updateHeader();show("client-workspace");
 if(profile.must_change_password){show("client-password-view");return;}
 await render("overview");
}
async function login(e){
 e.preventDefault();errorMessage("#client-login-error","");const b=e.submitter;if(b)b.disabled=true;
 try{
  const r=await supabase.auth.signInWithPassword({email:$("#client-email").value.trim().toLowerCase(),password:$("#client-password").value});
  if(r.error)throw r.error;
  await loadProfile();await log("login","session","client-portal",{client_id:client.id});await enter();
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
async function signout(){await log("logout","session","client-portal",{client_id:client?.id});await supabase.auth.signOut();user=null;profile=null;client=null;clientLinks=[];$("#header-public-links").hidden=false;$("#header-user-actions").hidden=true;$("#client-login-form").reset();show("client-login-view");}
async function list(table,order="created_at"){const r=await supabase.from(table).select("*").eq("client_id",client.id).order(order,{ascending:false}).limit(500);if(r.error)throw r.error;return r.data||[];}
function setSection(v){activeView=v;const m=sectionMeta[v]||sectionMeta.overview;$("#client-section-title").textContent=m[0];$("#client-section-kicker").textContent=m[1];$("#client-section-description").textContent=m[2];$$("[data-client-view]").forEach(b=>b.classList.toggle("active",b.dataset.clientView===v));}
async function render(v){
 setSection(v);const box=$("#client-view-content");box.innerHTML='<div class="client-loading">Loading…</div>';
 try{
  if(v==="overview")await overview(box);
  else if(v==="services")await services(box);
  else if(v==="documents")await documents(box);
  else if(v==="uploads")await uploads(box);
  else if(v==="support")await support(box);
  else if(v==="updates")await updates(box);
 }catch(e){box.innerHTML='<div class="client-content-card"><span class="empty-symbol">!</span><h2>Could not load this section</h2><p>'+esc(e.message||"Please try again.")+'</p><button class="primary-button" data-retry>Try again</button></div>';}
}
async function overview(box){
 const [sv,docs,tickets,tasks,events,catalogResult]=await Promise.all([
  list("hr_client_services"),list("hr_client_documents"),list("hr_support_tickets","last_message_at"),
  list("hr_client_tasks","due_date"),list("hr_client_events"),
  supabase.from("hr_service_catalog").select("id,name,category").eq("is_active",true)
 ]);
 if(catalogResult.error)throw catalogResult.error;
 const serviceMap=new Map((catalogResult.data||[]).map(x=>[x.id,x]));
 const activeServices=sv.filter(x=>x.status==="active");
 const pending=docs.filter(x=>x.requires_signature&&["shared","viewed"].includes(x.status)).length;
 const open=tickets.filter(x=>!["resolved","closed"].includes(x.status)).length;
 const taskOpen=tasks.filter(x=>x.visible_to_client&&!["completed","cancelled"].includes(x.status)).length;
 $("#pending-doc-count").textContent=String(pending);$("#open-ticket-count").textContent=String(open);
 const recent=events.filter(x=>x.visible_to_client).slice(0,5);
 box.innerHTML='<div class="client-stats"><article><small>Active HR services</small><strong>'+activeServices.length+'</strong></article><article><small>Documents shared</small><strong>'+docs.filter(x=>x.status!=="draft"&&x.status!=="archived").length+'</strong></article><article><small>Needs your approval</small><strong>'+pending+'</strong></article><article><small>Open support requests</small><strong>'+open+'</strong></article></div>'+
 '<div class="client-panel-grid"><section class="client-panel"><div class="client-panel-head"><h3>Your HR services</h3><button data-client-view="services">View all →</button></div>'+(activeServices.length?'<div class="client-service-list">'+activeServices.slice(0,5).map(x=>{const service=serviceMap.get(x.service_id);return '<div><span>✓</span><strong>'+esc(service?.name||"HR service")+'</strong></div>';}).join("")+'</div>':'<p class="client-muted">Your service list will appear here when Visions HR assigns your plan.</p>')+'</section>'+
 '<section class="client-panel"><div class="client-panel-head"><h3>Action required</h3><button data-client-view="documents">Documents →</button></div>'+(pending?'<p class="client-action-note">'+pending+' document(s) need your review or signature.</p>':'<p class="client-muted">No pending document approvals.</p>')+(taskOpen?'<p class="client-action-note">'+taskOpen+' client task(s) or onboarding action(s) are open.</p>':'')+'</section></div>'+
 '<section class="client-panel"><div class="client-panel-head"><h3>Latest updates from your HR team</h3><button data-client-view="updates">See updates →</button></div>'+(recent.length?recent.map(x=>'<div class="client-update"><strong>'+esc(x.title)+'</strong><small>'+new Date(x.created_at).toLocaleString()+'</small><p>'+esc(x.description||"")+'</p></div>').join(""):'<p class="client-muted">Your team updates will appear here.</p>')+'</section>'+
 '<div class="client-help-strip"><div><strong>Need HR support?</strong><p>Send a question or request directly to your Visions HR team.</p></div><button class="primary-button" data-client-view="support">Open support inbox →</button></div>';
}
async function services(box){
 const assigned=await list("hr_client_services");
 const ids=assigned.map(x=>x.service_id);let catalog=[];
 if(ids.length){const r=await supabase.from("hr_service_catalog").select("id,name,category,description").in("id",ids);if(r.error)throw r.error;catalog=r.data||[];}
 const map=new Map(catalog.map(x=>[x.id,x]));
 box.innerHTML='<section class="client-panel"><div class="client-panel-head"><h3>Services provided to your organization</h3>'+badgeClient(client.status)+'</div>'+(assigned.length?'<div class="client-service-cards">'+assigned.map(x=>{const s=map.get(x.service_id)||{};return '<article><small>'+esc(s.category||"HR support")+'</small><h3>'+esc(s.name||"HR service")+'</h3><p>'+esc(s.description||x.service_notes||"Your Visions HR team will coordinate this service with you.")+'</p>'+badgeClient(x.status)+'</article>';}).join("")+'</div>':'<div class="client-content-card compact"><span class="empty-symbol">✧</span><h2>Service details coming soon</h2><p>Your assigned HR services will be listed here once your account manager completes setup.</p></div>')+'</section><p class="client-muted">Questions about your service scope or retainer? Send a message through the support inbox.</p>';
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
 box.innerHTML='<section class="client-panel"><div class="client-panel-head"><h3>Send a file securely to Visions HR</h3><span>Private file exchange</span></div><p class="client-muted">Use this area to send requested employee records, forms, policies, rosters or other HR documents to your service team. Only authorized Visions HR staff and your linked client account can access these uploads.</p><form id="client-upload-form" class="client-upload-form"><label for="client-upload-file">Choose a file</label><input id="client-upload-file" name="file" type="file" required><label for="client-upload-note">What is this file for?</label><textarea id="client-upload-note" name="description" placeholder="Add a short note for your HR representative…"></textarea><button type="submit" class="client-action-button">Upload securely to Visions HR</button></form></section><section class="client-panel"><div class="client-panel-head"><h3>Your upload history</h3><span>'+records.length+' files</span></div>'+(records.length?'<div class="client-doc-list">'+records.map(x=>'<article><div class="client-doc-icon">↑</div><div class="client-doc-main"><strong>'+esc(x.file_name)+'</strong><small>'+esc(x.description||"No note")+' · '+date(x.created_at)+'</small><div>'+badgeClient(x.review_status)+'</div></div></article>').join("")+'</div>':'<p class="client-muted">Your submitted files will be listed here.</p>')+'</section>';
 $("#client-upload-form").addEventListener("submit",uploadFile);
}
async function uploadFile(e){
 e.preventDefault();const form=e.currentTarget,b=e.submitter;if(b)b.disabled=true;let path="";
 try{
  const file=$("#client-upload-file").files[0];if(!file)throw new Error("Choose a file first.");if(file.size>50*1024*1024)throw new Error("Files must be 50 MB or smaller.");
  const id=crypto.randomUUID(),safe=file.name.replace(/[^a-zA-Z0-9._-]/g,"_");
  path=client.id+"/client-uploads/"+id+"-"+safe;
  const up=await supabase.storage.from(bucket).upload(path,file,{contentType:file.type||"application/octet-stream"});if(up.error)throw up.error;
  const result=await supabase.from("hr_client_uploads").insert({client_id:client.id,file_path:path,file_name:file.name,mime_type:file.type||"application/octet-stream",size_bytes:file.size,description:$("#client-upload-note").value.trim(),uploaded_by:user.id});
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
   const v=Object.fromEntries(new FormData(e.currentTarget).entries());
   const t=await supabase.from("hr_support_tickets").insert({client_id:client.id,subject:v.subject,category:v.category,status:"new",priority:"normal",created_by:user.id}).select().single();if(t.error)throw t.error;
   const m=await supabase.from("hr_support_messages").insert({ticket_id:t.data.id,sender_id:user.id,sender_name:profile.full_name||profile.email,body:v.body,is_internal:false});if(m.error)throw m.error;
   await log("create_support_ticket","hr_support_ticket",t.data.id,{category:v.category});$("#client-modal-root").innerHTML="";activeTicketId=t.data.id;toast("Support request sent to your HR team.");await support($("#client-view-content"));
  }catch(x){toast(x.message||"Could not create support request.",true);if(b)b.disabled=false;}
 });
}
async function replyToTicket(e){
 e.preventDefault();const b=e.submitter;if(b)b.disabled=true;try{
  const body=new FormData(e.currentTarget).get("body");
  const r=await supabase.from("hr_support_messages").insert({ticket_id:activeTicketId,sender_id:user.id,sender_name:profile.full_name||profile.email,body,is_internal:false});if(r.error)throw r.error;
  await log("reply_support_ticket","hr_support_ticket",activeTicketId,{});
  toast("Message sent.");await support($("#client-view-content"));
 }catch(x){toast(x.message||"Message could not be sent.",true);if(b)b.disabled=false;}
}
async function updates(box){
 const [tasks,events]=await Promise.all([list("hr_client_tasks","due_date"),list("hr_client_events")]);
 const visibleTasks=tasks.filter(x=>x.visible_to_client),visibleEvents=events.filter(x=>x.visible_to_client);
 box.innerHTML='<section class="client-panel"><div class="client-panel-head"><h3>Shared action items</h3><span>'+visibleTasks.filter(x=>x.status!=="completed").length+' open</span></div>'+(visibleTasks.length?'<div class="client-task-list">'+visibleTasks.map(t=>'<article><div><strong>'+esc(t.title)+'</strong><small>'+esc(t.description||"")+'</small></div><div>'+badgeClient(t.status)+'<small>'+(t.due_date?"Due "+date(t.due_date):"")+'</small></div></article>').join("")+'</div>':'<p class="client-muted">No action items have been shared with your organization.</p>')+'</section><section class="client-panel"><div class="client-panel-head"><h3>Updates from Visions HR</h3></div>'+(visibleEvents.length?visibleEvents.map(x=>'<div class="client-update"><strong>'+esc(x.title)+'</strong><small>'+dt(x.created_at)+'</small><p>'+esc(x.description||"")+'</p></div>').join(""):'<p class="client-muted">No new updates at this time.</p>')+'</section>';
}
document.addEventListener("click",async e=>{
 try{
  const nav=e.target.closest("[data-client-view]");if(nav){await render(nav.dataset.clientView);return;}
  if(e.target.closest("[data-client-modal-close]")){$("#client-modal-root").innerHTML="";return;}
  const download=e.target.closest("[data-download-doc]");if(download){await downloadDoc(download.dataset.downloadDoc);return;}
  const sign=e.target.closest("[data-sign-doc]");if(sign){await signDoc(sign.dataset.signDoc);return;}
  const ticket=e.target.closest("[data-select-ticket]");if(ticket){activeTicketId=ticket.dataset.selectTicket;await support($("#client-view-content"));return;}
  if(e.target.closest("[data-new-support]")){await newSupport();return;}
  if(e.target.closest("[data-retry]"))await render(activeView);
 }catch(x){toast(x.message||"Could not complete the action.",true);}
});
$("#client-login-form").addEventListener("submit",login);
$("#client-password-form").addEventListener("submit",changePassword);
$("#client-signout").addEventListener("click",signout);
async function init(){
 $("#client-year").textContent=String(new Date().getFullYear());
 try{
  await setup();const s=(await supabase.auth.getSession()).data.session;
  if(s){try{await loadProfile();if(profile.must_change_password){show("client-password-view");}else await enter();return;}catch(e){await supabase.auth.signOut();show("client-login-view");errorMessage("#client-login-error",e.message);return;}}
  show("client-login-view");
 }catch(e){show("client-login-view");errorMessage("#client-login-error",e.message||"Could not connect to client access.");}
}
init();
