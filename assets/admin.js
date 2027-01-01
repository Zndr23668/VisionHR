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
const viewIds = ["loading-view", "setup-view", "login-view", "password-view", "workspace-view"];
const roleLabels = {
  superadmin: "Superadmin", admin: "Administrator", maintainer: "Maintainer",
  editor: "Editor", author: "Author", client: "Client"
};
const contentInfo = {
  pages: { type: "page", label: "Website pages", kicker: "CONTENT MANAGEMENT", description: "Manage the page copy and supporting content for the public website." },
  blogs: { type: "blog", label: "Blogs & articles", kicker: "EDITORIAL", description: "Create and maintain articles, news and HR insights." },
  vlogs: { type: "vlog", label: "Vlogs & video", kicker: "VIDEO CONTENT", description: "Organize video posts, descriptions and destination links." },
  social: { type: "social_post", label: "Social media", kicker: "SOCIAL CONTENT", description: "Prepare captions and content records for social platforms." }
};
const integrationChoices = [
  { provider: "wordpress", name: "WordPress", detail: "Website publishing and content sync", icon: "W" },
  { provider: "facebook", name: "Facebook", detail: "Page publishing and social content", icon: "f" },
  { provider: "instagram", name: "Instagram", detail: "Social posts and media publishing", icon: "◎" },
  { provider: "linkedin", name: "LinkedIn", detail: "Company page publishing", icon: "in" },
  { provider: "youtube", name: "YouTube", detail: "Video publishing and channel links", icon: "▷" },
  { provider: "google_analytics", name: "Google Analytics", detail: "Website measurement and reporting", icon: "G" }
];

let supabase;
let currentUser;
let currentProfile;
let currentSession;
let currentView = "overview";
let lastAnalyticsReport = null;
let activeContentType = "page";
let editingContentId = null;
let siteEditor = null;
let siteAutosaveTimer = null;
let siteAutosaving = false;
let toastTimer;

function showOnly(id) {
  each(viewIds, viewId => {
    const element = document.getElementById(viewId);
    if (element) element.hidden = viewId !== id;
  });
}
function toast(message, isError) {
  const element = $("#toast");
  element.textContent = message;
  element.style.background = isError ? "#873c4a" : "#33274b";
  element.classList.add("show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => element.classList.remove("show"), 3400);
}
function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}
function slugify(value) {
  return String(value || "").normalize("NFKD").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120);
}
function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric" });
}
function badge(value) {
  const safe = String(value || "unknown").toLowerCase().replace(/[^a-z0-9-]/g, "-");
  return '<span class="pill ' + safe + '">' + escapeHtml(String(value || "Unknown").replace(/_/g, " ")) + "</span>";
}
function currentUserName() {
  return currentProfile?.full_name || currentUser?.email || "Administrator";
}
function setHeading(title, description, kicker) {
  $("#view-title").textContent = title;
  $("#view-description").textContent = description || "";
  $("#view-kicker").textContent = kicker || "ADMINISTRATION";
  $("#current-section").textContent = kicker === "CONTENT MANAGEMENT" || kicker === "EDITORIAL" ||
    kicker === "VIDEO CONTENT" || kicker === "SOCIAL CONTENT" || kicker === "MEDIA LIBRARY" || kicker === "WEBSITE EDITOR" ? "CONTENTS" :
    kicker === "CLIENT OPERATIONS" ? "CLIENTS" : "ADMIN";
  $("#heading-actions").innerHTML = "";
}
function initials(value) {
  return String(value || "VH").trim().split(/\s+/).slice(0, 2).map(x => x[0] || "").join("").toUpperCase() || "VH";
}
async function loadConfig() {
  const response = await fetch("/api/config", { cache: "no-store" });
  const data = await response.json();
  if (!response.ok || !data.ok) throw new Error(data.error || "Could not load the database settings.");
  if (!data.url || !data.publishableKey) throw new Error("Admin sign-in is not configured. The Supabase project URL or publishable key is missing from the deployment settings.");
  supabase = createClient(data.url, data.publishableKey, {
    auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: false, storageKey: "visionhr-admin-auth" }
  });
}
async function checkSetup() {
  const response = await fetch("/api/bootstrap", { cache: "no-store" });
  const status = await response.json();
  if (!response.ok || !status.ok) throw new Error(status.error || "The setup status could not be checked.");
  return status;
}
async function loadProfile() {
  const auth = await supabase.auth.getUser();
  if (auth.error || !auth.data.user) throw new Error("Your sign-in has expired. Sign in again.");
  currentUser = auth.data.user;
  const result = await supabase.from("admin_users")
    .select("id,email,full_name,role,status,must_change_password,crm_access")
    .eq("id", currentUser.id).single();
  if (result.error || !result.data || result.data.status !== "active") {
    await supabase.auth.signOut();
    throw new Error("This account does not have active VisionHR access.");
  }
  currentProfile = result.data;
  if (currentProfile.role === "client") {
    await supabase.auth.signOut();
    throw new Error("This account is for the client portal. Use the client portal sign-in.");
  }
  currentSession = (await supabase.auth.getSession()).data.session;
  return currentProfile;
}
function setIdentity() {
  const name = currentUserName();
  $("#sidebar-user-name").textContent = name;
  $("#sidebar-user-role").textContent = roleLabels[currentProfile.role] || currentProfile.role;
  $("#topbar-user-name").textContent = name;
  $("#user-avatar").textContent = initials(name);
  const isSuperadmin = currentProfile.role === "superadmin";
  each(all("[data-superadmin-only]"), item => { item.hidden = !isSuperadmin; });
  each(all("[data-crm-only]"), item => { item.hidden = !(isSuperadmin || currentProfile.crm_access === true); });
}
async function enterWorkspace() {
  setIdentity();
  showOnly("workspace-view");
  if (currentProfile.must_change_password) {
    showOnly("password-view");
    return;
  }
  await renderView(currentView);
}
async function handleLogin(event) {
  event.preventDefault();
  if (!supabase || !supabase.auth) {
    const errorEl = $("#login-error");
    errorEl.textContent = "Admin sign-in could not initialize. Refresh the page; if this continues, the deployment Supabase public settings need to be restored.";
    errorEl.hidden = false;
    return;
  }
  const errorEl = $("#login-error");
  errorEl.hidden = true;
  const email = $("#login-email").value.trim().toLowerCase();
  const password = $("#login-password").value;
  const button = event.submitter;
  if (button) button.disabled = true;
  try {
    const result = await supabase.auth.signInWithPassword({ email, password });
    if (result.error) throw result.error;
    await loadProfile();
    await logActivity("login", "session", "admin", { role: currentProfile.role }, "admin");
    await enterWorkspace();
  } catch (error) {
    errorEl.textContent = error.message || "Sign-in failed. Check your email and password.";
    errorEl.hidden = false;
  } finally {
    if (button) button.disabled = false;
  }
}
async function handleSetup(event) {
  event.preventDefault();
  const errorEl = $("#setup-error");
  errorEl.hidden = true;
  const fullName = $("#setup-name").value.trim();
  const setupCode = $("#setup-code").value.trim();
  const password = $("#setup-password").value;
  const confirmPassword = $("#setup-confirm").value;
  if (password.length < 12) {
    errorEl.textContent = "Choose a password with at least 12 characters.";
    errorEl.hidden = false; return;
  }
  if (password !== confirmPassword) {
    errorEl.textContent = "The passwords do not match.";
    errorEl.hidden = false; return;
  }
  const button = event.submitter;
  if (button) button.disabled = true;
  try {
    const response = await fetch("/api/bootstrap", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "superadmin@email.com", fullName, password, setupCode
      })
    });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || "Initial setup failed.");
    $("#setup-form").reset();
    $("#login-email").value = "superadmin@email.com";
    toast("Superadmin account created. Sign in with your new password.");
    showOnly("login-view");
  } catch (error) {
    errorEl.textContent = error.message || "Initial setup failed.";
    errorEl.hidden = false;
  } finally {
    if (button) button.disabled = false;
  }
}
async function apiRequest(method, body, query = "") {
  const session = (await supabase.auth.getSession()).data.session;
  if (!session?.access_token) throw new Error("Please sign in again.");
  const response = await fetch("/api/admin-users" + query, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + session.access_token
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store"
  });
  const data = await response.json();
  if (!response.ok || !data.ok) throw new Error(data.error || "The admin action failed.");
  return data;
}

async function storageRequest(endpoint, method = "GET", body) {
  const session = (await supabase.auth.getSession()).data.session;
  if (!session?.access_token) throw new Error("Please sign in again.");
  const response = await fetch("/api/" + endpoint, {
    method,
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      Authorization: "Bearer " + session.access_token
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store"
  });
  let data;
  try { data = await response.json(); }
  catch { throw new Error("The storage service returned an unreadable response."); }
  if (!response.ok || !data.ok) throw new Error(data.error || "The storage action failed.");
  return data;
}
async function signOut() {
  try { await logActivity("logout", "session", "admin", {}, "admin"); } catch {}
  await supabase.auth.signOut();
  currentUser = null; currentProfile = null; currentSession = null;
  showOnly("login-view");
}
async function submitPasswordChange(event) {
  event.preventDefault();
  const errorEl = $("#password-error");
  errorEl.hidden = true;
  const password = $("#new-password").value;
  const confirm = $("#confirm-new-password").value;
  if (password.length < 12) {
    errorEl.textContent = "Choose a password with at least 12 characters.";
    errorEl.hidden = false; return;
  }
  if (password !== confirm) {
    errorEl.textContent = "The passwords do not match.";
    errorEl.hidden = false; return;
  }
  try {
    await apiRequest("PATCH", { action: "change_my_password", password });
    const profile = await loadProfile();
    profile.must_change_password = false;
    currentProfile = profile;
    toast("Your password has been changed.");
    await enterWorkspace();
  } catch (error) {
    errorEl.textContent = error.message || "Password could not be changed.";
    errorEl.hidden = false;
  }
}
function setActiveNav(view) {
  each(all(".nav-item"), item => item.classList.toggle("active", item.dataset.view === view));
}
function adminSkeleton() {
  return '<div class="vh-skeleton" aria-hidden="true">' +
    '<div class="vh-skeleton-grid">' +
      '<div class="vh-skeleton-card"><div class="vh-skeleton-line short"></div><div class="vh-skeleton-line title"></div><div class="vh-skeleton-line medium"></div></div>' +
      '<div class="vh-skeleton-card"><div class="vh-skeleton-line short"></div><div class="vh-skeleton-line title"></div><div class="vh-skeleton-line medium"></div></div>' +
      '<div class="vh-skeleton-card"><div class="vh-skeleton-line short"></div><div class="vh-skeleton-line title"></div><div class="vh-skeleton-line medium"></div></div>' +
    '</div><div class="vh-skeleton-panel"><div class="vh-skeleton-line title"></div><div class="vh-skeleton-line long"></div><div class="vh-skeleton-line medium"></div><div class="vh-skeleton-line long"></div><div class="vh-skeleton-line short"></div></div></div>';
}
async function renderView(view) {
  currentView = view;
  setActiveNav(view);
  const allowedAdmin = ["superadmin", "admin"].includes(currentProfile.role);
  const allowedSettings = ["superadmin", "admin", "maintainer"].includes(currentProfile.role);
  const allowedClientImport = currentProfile.role === "superadmin" || currentProfile.crm_access === true;
  if (view === "client-import" && !allowedClientImport) view = "overview";
  if (view === "users" && !allowedAdmin) view = "overview";
  if (view === "client-access" && !allowedAdmin) view = "overview";
  if ((view === "settings" || view === "integrations") && !allowedSettings) view = "overview";
  if (["audit", "analytics", "backups", "time-machine"].includes(view) && currentProfile.role !== "superadmin") view = "overview";
  if (view === "media" && !["superadmin", "admin", "maintainer", "editor"].includes(currentProfile.role)) view = "overview";
  currentView = view;
  setActiveNav(view);
  const content = $("#view-content");
  content.setAttribute("aria-busy", "true");
  content.innerHTML = adminSkeleton();
  try {
    if (view === "client-import") return await renderClientImport();
    if (view === "overview") return await renderOverview();
    if (view === "users") return await renderUsers();
    if (view === "client-access") return await renderClientAccess();
    if (view === "settings") return await renderSettings();
    if (view === "integrations") return await renderIntegrations();
    if (view === "audit") return await renderAudit();
    if (view === "analytics") return await renderAnalytics();
    if (view === "backups") return await renderBackups();
    if (view === "time-machine") return await renderTimeMachine();
    if (view === "media") return await renderMedia();
    if (view === "pages") return await renderWebsitePages();
    if (contentInfo[view]) return await renderContent(view);
    return await renderOverview();
  } catch (error) {
    content.innerHTML = '<div class="empty-card"><div class="empty-icon">!</div><h3>Could not load this section</h3><p>' + escapeHtml(error.message) + '</p><button class="button" data-retry-view="' + escapeHtml(view) + '">Try again</button></div>';
  } finally {
    content.removeAttribute("aria-busy");
  }
}


async function loadClientImportXlsx() {
  if (window.XLSX) return window.XLSX;
  let script = document.querySelector('script[data-client-import-xlsx]');
  if (!script) {
    script = document.createElement("script");
    script.src = "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js";
    script.async = true;
    script.dataset.clientImportXlsx = "true";
    document.head.appendChild(script);
  }
  await new Promise((resolve, reject) => {
    if (window.XLSX) return resolve();
    script.addEventListener("load", resolve, { once: true });
    script.addEventListener("error", () => reject(new Error("The Excel reader could not be loaded. Check your connection and try again.")), { once: true });
  });
  if (!window.XLSX) throw new Error("The Excel reader did not initialize.");
  return window.XLSX;
}

function clientImportText(value) {
  return String(value == null ? "" : value).replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}
function clientImportHeader(value) {
  return clientImportText(value).toLowerCase().replace(/[^a-z0-9]/g, "");
}
function clientImportJoin(first, second, separator = ", ") {
  const a = clientImportText(first), b = clientImportText(second);
  if (!a) return b;
  if (!b || a.toLowerCase().includes(b.toLowerCase())) return a;
  return a + separator + b;
}
function parseClientImportSheet(grid) {
  const aliases = {
    id: ["id", "clientid", "clientnumber", "clientno", "clientcode"],
    name: ["description", "clientorganization", "organization", "company", "companyname", "clientname", "legalname"],
    address: ["primaryaddress", "clientaddress", "address"],
    phone: ["primaryphone", "clientphonenumber", "phonenumber", "phone", "telephone"],
    email: ["email", "clientemail", "primaryemail", "emailaddress"]
  };
  let headerRow = -1, columns = {};
  for (let rowIndex = 0; rowIndex < Math.min(grid.length, 80); rowIndex += 1) {
    const normalized = (grid[rowIndex] || []).map(clientImportHeader);
    const candidate = {};
    for (const [key, names] of Object.entries(aliases)) {
      candidate[key] = normalized.findIndex(value => names.includes(value));
    }
    if (candidate.id >= 0 && candidate.name >= 0) {
      headerRow = rowIndex;
      columns = candidate;
      break;
    }
  }
  if (headerRow < 0) {
    throw new Error("I could not identify the client table headers. Expected ID / Client ID and Description / Client Organization columns.");
  }

  const records = [], invalidRows = [];
  let previous = null;
  for (let index = headerRow + 1; index < grid.length; index += 1) {
    const row = grid[index] || [];
    const cell = key => columns[key] >= 0 ? clientImportText(row[columns[key]]) : "";
    const sourceId = cell("id");
    const name = cell("name");
    const address = cell("address");
    const phone = cell("phone");
    let email = cell("email").replace(/^mailto:/i, "").replace(/^<|>$/g, "").trim();

    if (!sourceId) {
      if (previous && name && !address && !phone && !email) {
        previous.legal_name = clientImportJoin(previous.legal_name, name, " ");
      }
      if (previous && address) previous.address = clientImportJoin(previous.address, address);
      continue;
    }
    if (!name) {
      invalidRows.push({ rowNumber: index + 1, source_client_id: sourceId, legal_name: "", reason: "Organization name is missing." });
      previous = null;
      continue;
    }
    if (sourceId === "99999" && name.toLowerCase() === "miscellaneous") {
      previous = null;
      continue;
    }
    const record = {
      source_client_id: sourceId,
      legal_name: name,
      display_name: name,
      address,
      main_phone: phone,
      main_email: email,
      source_row: index + 1,
      duplicate: false,
      duplicateReason: ""
    };
    records.push(record);
    previous = record;
  }

  const seen = new Set();
  for (const record of records) {
    const key = record.source_client_id.toLowerCase();
    if (seen.has(key)) {
      record.duplicate = true;
      record.duplicateReason = "Repeated ID in this workbook";
    } else seen.add(key);
  }
  const header = grid[headerRow] || [];
  const fieldMappings = [
    { label: "Client ID", target: "CRM source_client_id", source: columns.id >= 0 ? clientImportText(header[columns.id]) : "Not found" },
    { label: "Client Organization", target: "CRM legal_name + display_name", source: columns.name >= 0 ? clientImportText(header[columns.name]) : "Not found" },
    { label: "Client Address", target: "CRM address", source: columns.address >= 0 ? clientImportText(header[columns.address]) : "Not found" },
    { label: "Client Phone Number", target: "CRM main_phone", source: columns.phone >= 0 ? clientImportText(header[columns.phone]) : "Not found" },
    { label: "Client Email", target: "CRM main_email", source: columns.email >= 0 ? clientImportText(header[columns.email]) : "Not found" }
  ];
  return { records, invalidRows, headerRow: headerRow + 1, fieldMappings };
}

async function renderClientImport() {
  if (!(currentProfile.role === "superadmin" || currentProfile.crm_access === true)) {
    throw new Error("Client database import is available only to users with CRM access.");
  }
  setHeading("Client database import", "Upload a VisionHR client register and import organizations directly into the CRM client database.", "CLIENT OPERATIONS");
  $("#view-content").innerHTML =
    '<section class="client-import-intro panel-card">' +
      '<div><p class="eyebrow">CRM DATABASE · BULK IMPORT</p><h2>Bring your client register into VisionHR.</h2>' +
      '<p>Upload an Excel workbook, review the detected fields and duplicates, then import the approved rows into the existing CRM client records.</p></div>' +
      '<div class="client-import-filetype"><span> XLSX </span><small>Excel workbook</small></div>' +
    '</section>' +
    '<section class="form-panel client-import-panel">' +
      '<div class="client-import-section-head"><div><h3>1. Select your workbook</h3><p>The importer recognizes both the cleaned template and the original VisionHR worksheet headings.</p></div><span class="client-import-step">01 / 03</span></div>' +
      '<label class="client-import-dropzone" for="client-import-file"><span class="client-import-upload-icon">↑</span><strong>Choose an Excel file</strong><small>Browse for an .xlsx workbook · the file is read in your browser</small><span class="button">Choose file</span><input id="client-import-file" type="file" accept=".xlsx,.xls,.xlsm" /></label>' +
      '<p id="client-import-file-name" class="client-import-filename">No workbook selected.</p>' +
      '<div class="client-import-columns"><strong>Expected fields</strong><div><span>Client ID</span><span>Client Organization</span><span>Client Address</span><span>Client Phone Number</span><span>Client Email</span></div><small>Original aliases such as ID, Description, Primary Address, Primary Phone and E-mail are also detected automatically.</small></div>' +
    '</section>' +
    '<section id="client-import-review" class="form-panel" hidden></section>' +
    '<section id="client-import-result" class="form-panel client-import-result" hidden aria-live="polite"></section>';

  let parsed = null;
  let existing = [];
  const fileInput = $("#client-import-file");
  const review = $("#client-import-review");
  const result = $("#client-import-result");
  const fileName = $("#client-import-file-name");

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files && fileInput.files[0];
    parsed = null;
    existing = [];
    review.hidden = true;
    result.hidden = true;
    if (!file) {
      fileName.textContent = "No workbook selected.";
      return;
    }
    fileName.textContent = file.name + " · " + Math.max(1, Math.round(file.size / 1024)) + " KB";
    if (!/\.(xlsx|xls|xlsm)$/i.test(file.name)) {
      toast("Please select an Excel workbook (.xlsx, .xls or .xlsm).", true);
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      toast("The workbook must be 15 MB or smaller.", true);
      return;
    }
    fileName.textContent += " · Reading workbook…";
    try {
      const XLSX = await loadClientImportXlsx();
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: false });
      const firstSheet = workbook.SheetNames[0];
      if (!firstSheet) throw new Error("The workbook does not contain a worksheet.");
      const grid = XLSX.utils.sheet_to_json(workbook.Sheets[firstSheet], { header: 1, defval: "", raw: false });
      parsed = parseClientImportSheet(grid);
      if (!parsed.records.length) throw new Error("No client records with a client ID and organization name were found.");
      const db = await supabase.from("hr_clients")
        .select("source_client_id,legal_name,main_email,is_demo")
        .limit(5000);
      if (db.error) throw new Error("Could not check existing CRM clients for duplicates: " + db.error.message);
      existing = (db.data || []).filter(item => item.is_demo !== true);
      for (const record of parsed.records) {
        if (record.duplicate) continue;
        const byId = existing.find(item => clientImportText(item.source_client_id).toLowerCase() === record.source_client_id.toLowerCase());
        const recordEmail = clientImportText(record.main_email).toLowerCase();
        const recordName = clientImportText(record.legal_name).toLowerCase();
        const byNameAndEmail = recordEmail ? existing.find(item =>
          clientImportText(item.legal_name).toLowerCase() === recordName &&
          clientImportText(item.main_email).toLowerCase() === recordEmail
        ) : null;
        if (byId || byNameAndEmail) {
          record.duplicate = true;
          record.duplicateReason = byId ? "Client ID already exists in CRM" : "Organization and email already exist in CRM";
        }
      }
      renderClientImportPreview();
    } catch (error) {
      parsed = null;
      review.hidden = false;
      review.innerHTML = '<div class="client-import-error"><strong>Workbook could not be prepared.</strong><p>' + escapeHtml(error.message || "Check the file and try again.") + '</p></div>';
    }
  });

  function renderClientImportPreview() {
    if (!parsed) return;
    const records = parsed.records;
    const newRows = records.filter(item => !item.duplicate);
    const duplicates = records.filter(item => item.duplicate);
    const invalid = parsed.invalidRows.length;
    const rows = records.slice(0, 60).map(item =>
      '<tr><td>' + escapeHtml(item.source_client_id) + '</td><td><strong>' + escapeHtml(item.legal_name) + '</strong><small>' + escapeHtml(item.address || "Address not provided") + '</small></td><td>' + escapeHtml(item.main_phone || "—") + '</td><td>' + escapeHtml(item.main_email || "—") + '</td><td>' +
      (item.duplicate ? '<span class="pill suspended">Skip · duplicate</span><small>' + escapeHtml(item.duplicateReason) + '</small>' : '<span class="pill active">Ready to import</span>') + '</td></tr>'
    ).join("");
    review.hidden = false;
    result.hidden = true;
    review.innerHTML =
      '<div class="client-import-section-head"><div><h3>2. Review the import</h3><p>Confirm the detected client fields and decide the lifecycle status for new CRM records.</p></div><span class="client-import-step">02 / 03</span></div>' +
      '<div class="client-import-stats">' +
        '<article><small>Workbook clients</small><strong>' + records.length + '</strong></article>' +
        '<article><small>New records</small><strong>' + newRows.length + '</strong></article>' +
        '<article><small>Duplicates to skip</small><strong>' + duplicates.length + '</strong></article>' +
        '<article><small>Incomplete rows skipped</small><strong>' + invalid + '</strong></article>' +
      '</div>' +
      '<div class="client-import-mapping"><strong>Detected column mapping</strong><div>' +
        parsed.fieldMappings.map(item => '<span><small>' + escapeHtml(item.label) + '</small><b>' + escapeHtml(item.source || "Not found") + '</b><i>→</i><small>' + escapeHtml(item.target) + '</small></span>').join("") +
      '</div></div>' +
      '<div class="client-import-status-row"><label for="client-import-status">Status for imported clients</label><select id="client-import-status"><option value="active" selected>Active</option><option value="prospect">Prospect</option><option value="onboarding">Onboarding</option><option value="on_hold">On hold</option><option value="offboarding">Offboarding</option><option value="offboarded">Offboarded</option></select></div>' +
      '<div class="client-import-note"><strong>Duplicate protection:</strong> Existing source IDs are skipped. Existing records are never overwritten. The workbook does not contain lifecycle status, so new records default to Active; change the selection above before importing if needed.</div>' +
      '<div class="client-import-table-wrap"><table class="data-table"><thead><tr><th>Client ID</th><th>Organization & address</th><th>Phone</th><th>Email</th><th>Import action</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      (records.length > 60 ? '<p class="client-import-muted">Showing the first 60 of ' + records.length + ' parsed records. The import will include all eligible records.</p>' : '') +
      '<div class="form-actions client-import-actions"><button class="button" id="client-import-reset" type="button">Choose another file</button><button class="button primary" id="client-import-start" type="button" ' + (newRows.length ? "" : "disabled") + '>Import ' + newRows.length + ' clients into CRM</button></div>' +
      '<p id="client-import-progress" class="client-import-progress" role="status"></p>';
    $("#client-import-reset").addEventListener("click", () => {
      fileInput.value = "";
      parsed = null;
      existing = [];
      fileName.textContent = "No workbook selected.";
      review.hidden = true;
      result.hidden = true;
    });
    $("#client-import-start").addEventListener("click", importClientRows);
  }

  async function importClientRows(event) {
    if (!parsed) return;
    const candidates = parsed.records.filter(item => !item.duplicate);
    if (!candidates.length) return;
    const status = $("#client-import-status").value;
    const confirmMessage = "Import " + candidates.length + " new client records into the VisionHR CRM as " + status.replace(/_/g, " ") + "? Existing records will not be overwritten.";
    if (!window.confirm(confirmMessage)) return;
    const button = event.currentTarget;
    const progress = $("#client-import-progress");
    button.disabled = true;
    $("#client-import-reset").disabled = true;
    progress.textContent = "Preparing CRM records…";
    let imported = 0;
    const failures = [];
    const rowsToInsert = candidates.map(item => ({
      source_client_id: item.source_client_id,
      legal_name: item.legal_name,
      display_name: item.display_name,
      address: item.address || "",
      main_phone: item.main_phone || "",
      main_email: item.main_email || "",
      status,
      is_demo: false,
      portal_enabled: false,
      created_by: currentUser.id,
      updated_by: currentUser.id
    }));
    for (let start = 0; start < rowsToInsert.length; start += 40) {
      const batch = rowsToInsert.slice(start, start + 40);
      progress.textContent = "Importing " + Math.min(start + batch.length, rowsToInsert.length) + " of " + rowsToInsert.length + " clients…";
      const bulk = await supabase.from("hr_clients").insert(batch);
      if (!bulk.error) {
        imported += batch.length;
        continue;
      }
      const bulkError = String(bulk.error.message || "Database insert failed.");
      if (bulk.error.code === "42501" || bulk.error.code === "PGRST301" ||
          /row-level security|permission denied|not allowed|invalid session|failed to fetch|network error/i.test(bulkError)) {
        for (const row of rowsToInsert.slice(start)) failures.push({ clientId: row.source_client_id, message: bulkError });
        break;
      }
      // If a row-level constraint (for example a simultaneous import) rejects a batch,
      // retry its rows individually so valid clients are still preserved.
      for (const row of batch) {
        const single = await supabase.from("hr_clients").insert(row);
        if (single.error) failures.push({ clientId: row.source_client_id, message: single.error.message });
        else imported += 1;
      }
    }
    if (imported) {
      await logActivity("import_client_database", "hr_clients", "bulk", {
        imported,
        skipped_duplicates: parsed.records.filter(item => item.duplicate).length,
        invalid_rows: parsed.invalidRows.length,
        requested_status: status,
        source_file: fileInput.files?.[0]?.name || ""
      }, "admin");
    }
    const failureRows = failures.slice(0, 12).map(item =>
      '<li><strong>' + escapeHtml(item.clientId) + '</strong> — ' + escapeHtml(item.message) + '</li>'
    ).join("");
    result.hidden = false;
    result.innerHTML =
      '<div class="client-import-section-head"><div><h3>3. Import results</h3><p>The database response has been received for this upload.</p></div><span class="client-import-step">03 / 03</span></div>' +
      '<div class="client-import-stats">' +
        '<article><small>Imported</small><strong>' + imported + '</strong></article>' +
        '<article><small>Skipped duplicates</small><strong>' + parsed.records.filter(item => item.duplicate).length + '</strong></article>' +
        '<article><small>Rejected rows</small><strong>' + failures.length + '</strong></article>' +
      '</div>' +
      (failures.length ? '<div class="client-import-error"><strong>Some rows could not be saved.</strong><p>Successful rows remain in the CRM. Review the row IDs and database messages below before retrying.</p><ul>' + failureRows + '</ul></div>' :
        '<div class="client-import-success"><strong>Client import completed.</strong><p>' + imported + ' client records were added to the existing CRM client database. The CRM portal will read these records from the same client table.</p></div>') +
      '<div class="form-actions"><button class="button primary" id="client-import-again" type="button">Import another workbook</button></div>';
    $("#client-import-again").addEventListener("click", () => {
      fileInput.value = "";
      parsed = null;
      existing = [];
      fileName.textContent = "No workbook selected.";
      review.hidden = true;
      result.hidden = true;
    });
    if (imported) toast(imported + " client records imported into CRM.");
    if (failures.length) toast(failures.length + " client rows were not imported. Review the results.", true);
  }
}

function analyticsNumber(value) { return new Intl.NumberFormat().format(Number(value) || 0); }
function analyticsDateLabel(value) {
  const date = new Date(value + "T00:00:00+08:00");
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
async function renderAnalytics() {
  setHeading("Website analytics", "Public traffic, referral sources, approximate visitor area and inquiry actions.", "WEBSITE ANALYTICS");
  const range = document.querySelector("[data-analytics-range]")?.value || "30d";
  const environment = document.querySelector("[data-analytics-environment]")?.value || "production";
  const data = await storageRequest("activity?module=analytics&range=" + encodeURIComponent(range) + "&environment=" + encodeURIComponent(environment));
  const report = data.report || {}; lastAnalyticsReport = report;
  const summary = report.summary || {}, daily = report.daily || [], topPages = report.top_pages || [];
  const sources = report.sources || [], locations = report.locations || [], live = report.live || {};
  const maxViews = Math.max(1, ...daily.map(item => Number(item.page_views) || 0));
  const chart = daily.length ? '<div class="analytics-chart">' + daily.map(item => {
    const height = Math.max(5, Math.round((Number(item.page_views || 0) / maxViews) * 100));
    return '<div class="analytics-day"><div class="analytics-bar-wrap"><div class="analytics-bar" style="height:' + height + '%" title="' + analyticsNumber(item.page_views) + ' page views"></div></div><span>' + escapeHtml(analyticsDateLabel(item.day)) + '</span></div>';
  }).join("") + '</div>' : '<div class="analytics-empty">No visits recorded yet. Tracking begins only after a visitor accepts optional analytics.</div>';
  const pageRows = topPages.length ? topPages.map(item => '<tr><td><strong>' + escapeHtml(item.page_path) + '</strong></td><td>' + analyticsNumber(item.page_views) + '</td><td>' + analyticsNumber(item.unique_visitors) + '</td></tr>').join("") : '<tr><td colspan="3" class="analytics-muted">No page activity yet.</td></tr>';
  const sourceRows = sources.length ? sources.map(item => '<tr><td><strong>' + escapeHtml(item.traffic_source) + '</strong></td><td>' + analyticsNumber(item.visits) + '</td></tr>').join("") : '<tr><td colspan="2" class="analytics-muted">No referral data yet.</td></tr>';
  const locationRows = locations.length ? locations.map(item => {
    const place = [item.city, item.country_region, item.country_code].filter(Boolean).join(", ");
    return '<tr><td><strong>' + escapeHtml(place || "Approximate location unavailable") + '</strong></td><td>' + analyticsNumber(item.visitors) + '</td><td>' + analyticsNumber(item.page_views) + '</td></tr>';
  }).join("") : '<tr><td colspan="3" class="analytics-muted">No location data yet.</td></tr>';
  const visitorRows = (live.visitors || []).length ? live.visitors.map(item => {
    const place = [item.city, item.country_region, item.country_code].filter(Boolean).join(", ") || "Location unavailable";
    const seen = item.last_seen ? new Date(item.last_seen).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit",second:"2-digit"}) : "—";
    return '<tr><td><strong>' + escapeHtml(item.page_path) + '</strong><small>' + escapeHtml(item.traffic_source || "direct") + '</small></td><td>' + escapeHtml(place) + '</td><td>' + escapeHtml(item.device_type || "unknown") + '</td><td>' + escapeHtml(seen) + '</td></tr>';
  }).join("") : '<tr><td colspan="4" class="analytics-muted">No active consenting visitors in the last five minutes.</td></tr>';
  $("#view-content").innerHTML =
    '<section class="analytics-toolbar"><div><label for="analytics-range">Reporting period</label><select id="analytics-range" data-analytics-range><option value="7d"' + (range==="7d"?" selected":"") + '>Last 7 days</option><option value="30d"' + (range==="30d"?" selected":"") + '>Last 30 days</option><option value="90d"' + (range==="90d"?" selected":"") + '>Last 90 days</option></select></div>' +
    '<div><label for="analytics-environment">Website environment</label><select id="analytics-environment" data-analytics-environment><option value="production"' + (environment==="production"?" selected":"") + '>Production</option><option value="preview"' + (environment==="preview"?" selected":"") + '>Preview</option></select></div>' +
    '<div class="analytics-actions"><button class="button" data-analytics-refresh type="button">Refresh</button><button class="button primary" data-analytics-export type="button">Export CSV</button></div></section>' +
    '<div class="analytics-kpis">' +
    '<article class="stat-card"><div class="stat-label">Page views</div><div class="stat-value">' + analyticsNumber(summary.page_views) + '</div><div class="stat-note">Consent-based public views</div></article>' +
    '<article class="stat-card"><div class="stat-label">Unique visitors</div><div class="stat-value">' + analyticsNumber(summary.unique_visitors) + '</div><div class="stat-note">Random first-party IDs</div></article>' +
    '<article class="stat-card"><div class="stat-label">Visits / sessions</div><div class="stat-value">' + analyticsNumber(summary.visits) + '</div><div class="stat-note">New browsing sessions</div></article>' +
    '<article class="stat-card"><div class="stat-label">Active visitors</div><div class="stat-value">' + analyticsNumber(live.active_sessions) + '</div><div class="stat-note">Seen in the last five minutes</div></article></div>' +
    '<section class="panel-card analytics-panel"><div class="panel-title"><h3>Traffic over time</h3><span>Page views · Manila time</span></div>' + chart + '</section>' +
    '<div class="analytics-grid"><section class="table-panel"><div class="table-toolbar"><strong>Top pages</strong><span>Most viewed</span></div><table class="data-table"><thead><tr><th>Page</th><th>Views</th><th>Visitors</th></tr></thead><tbody>' + pageRows + '</tbody></table></section>' +
    '<section class="table-panel"><div class="table-toolbar"><strong>Traffic sources</strong><span>Session origin</span></div><table class="data-table"><thead><tr><th>Source</th><th>Visits</th></tr></thead><tbody>' + sourceRows + '</tbody></table></section></div>' +
    '<section class="table-panel analytics-table-gap"><div class="table-toolbar"><strong>Approximate visitor geography</strong><span>Country, region and city when available</span></div><table class="data-table"><thead><tr><th>Approximate area</th><th>Visitors</th><th>Views</th></tr></thead><tbody>' + locationRows + '</tbody></table></section>' +
    '<section class="table-panel analytics-table-gap"><div class="table-toolbar"><strong>Live visitor activity</strong><span>' + analyticsNumber(live.active_sessions) + ' active sessions · five minutes</span></div><table class="data-table"><thead><tr><th>Current page / source</th><th>Approximate area</th><th>Device</th><th>Last activity</th></tr></thead><tbody>' + visitorRows + '</tbody></table></section>' +
    '<div class="inline-note"><strong>Privacy:</strong> Only consenting visitors are measured. The report uses random visitor/session IDs and approximate hosting-provider location. It does not store names, emails, form contents, raw IP addresses or full browser fingerprints. Logged-in identities are not connected to this report.</div>' +
    '<div class="analytics-muted analytics-footnote">Form events count submission attempts, not confirmed leads or successful deliveries.</div>';
}
function exportAnalyticsCsv() {
  if (!lastAnalyticsReport) { toast("Load an analytics report before exporting.", true); return; }
  const rows = [["section","date_or_name","page_or_location","metric","value"]];
  (lastAnalyticsReport.daily || []).forEach(item => rows.push(["daily",item.day,"","page_views",item.page_views]));
  (lastAnalyticsReport.top_pages || []).forEach(item => rows.push(["top_page","",item.page_path,"page_views",item.page_views]));
  (lastAnalyticsReport.sources || []).forEach(item => rows.push(["source","",item.traffic_source,"visits",item.visits]));
  (lastAnalyticsReport.locations || []).forEach(item => rows.push(["location","",[item.city,item.country_region,item.country_code].filter(Boolean).join(", "),"visitors",item.visitors]));
  const csv = rows.map(row => row.map(value => '"' + String(value ?? "").replace(/"/g,'""') + '"').join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
  const link = document.createElement("a"); link.href = url;
  link.download = "visionhr-analytics-" + new Date().toISOString().slice(0,10) + ".csv";
  document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
}

async function exactCount(table) {
  const result = await supabase.from(table).select("*", { count: "exact", head: true });
  if (result.error) return "—";
  return result.count || 0;
}
async function renderOverview() {
  setHeading("Overview", "A clear view of the website administration and publishing workspace.", "ADMINISTRATION");
  // B2 media inventory can be slower than the admin overview. Render the fast
  // Supabase/content summary first, then fill the media count when it arrives.
  const [accountCount, contentSummary] = await Promise.all([
    exactCount("admin_users"),
    storageRequest("content?summary=1")
  ]);
  const counts = [accountCount, contentSummary.count ?? 0, "…"];
  const canManage = ["superadmin", "admin"].includes(currentProfile.role);
  const stats = [
    ["Staff and client accounts", counts[0], "Provisioned portal users"],
    ["Content records", counts[1], "Pages, blogs, vlogs and social"],
    ["Media assets", counts[2], "Files stored in Backblaze B2"],
    ["Access level", roleLabels[currentProfile.role] || currentProfile.role, "Current administrator role"]
  ];
  $("#view-content").innerHTML =
    '<div class="card-grid">' + stats.map(item =>
      '<article class="stat-card"><div class="stat-label">' + escapeHtml(item[0]) + '</div><div class="stat-value">' +
      (item[0] === "Media assets" ? '<span data-media-count>' + escapeHtml(item[1]) + '</span>' : escapeHtml(item[1])) + '</div><div class="stat-note">' + escapeHtml(item[2]) + '</div></article>'
    ).join("") + '</div>' +
    '<div class="panel-grid">' +
      '<section class="panel-card"><div class="panel-title"><h3>Quick access</h3><span>Workspace shortcuts</span></div>' +
      '<div class="quick-grid">' +
      (canManage ? '<button class="quick-link" data-view-link="users"><i>♙</i><span><strong>Manage users</strong><small>Create accounts and set roles</small></span></button>' : '') +
      '<button class="quick-link" data-view-link="pages"><i>▤</i><span><strong>Website pages</strong><small>Manage page content</small></span></button>' +
      '<button class="quick-link" data-view-link="blogs"><i>▧</i><span><strong>Blog & articles</strong><small>Maintain editorial content</small></span></button>' +
      '<button class="quick-link" data-view-link="social"><i>◎</i><span><strong>Social media</strong><small>Prepare social posts</small></span></button>' +
      (canManage ? '<button class="quick-link" data-view-link="integrations"><i>⌘</i><span><strong>Integrations</strong><small>Review connection status</small></span></button>' : '') +
      '</div></section>' +
      '<section class="panel-card"><div class="panel-title"><h3>Workspace principles</h3><span>Control and security</span></div>' +
      '<div class="setting-row"><div><strong>Manual account creation</strong><p>Users are added by authorized administrators.</p></div>' + badge("enabled") + '</div>' +
      '<div class="setting-row"><div><strong>Password reset</strong><p>Temporary passwords are issued by an administrator.</p></div>' + badge("manual") + '</div>' +
      '<div class="setting-row"><div><strong>Content publishing</strong><p>Saved records are drafts until publishing is integrated.</p></div>' + badge("draft first") + '</div>' +
      '</section></div>' +
    '<div class="inline-note"><strong>Storage note:</strong> User accounts, sign-in, roles and permissions remain in Supabase. Website content records and uploaded media files are stored in Backblaze B2. Publishing to the public website and social networks remains a separate integration.</div>';
  void storageRequest("media?summary=1").then(mediaSummary => {
    const counter = $("[data-media-count]");
    if (counter) counter.textContent = String(mediaSummary.count ?? 0);
  }).catch(() => {
    const counter = $("[data-media-count]");
    if (counter) counter.textContent = "—";
  });
}
async function createUser(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const submitButton = event.submitter || form.querySelector('button[type="submit"]');
  const errorElement = form.querySelector("[data-user-form-error]");
  const values = new FormData(form);
  const role = String(values.get("role") || "author");
  const payload = {
    fullName: String(values.get("fullName") || "").trim(),
    email: String(values.get("email") || "").trim().toLowerCase(),
    role,
    password: String(values.get("password") || ""),
    crmAccess: role !== "client" && values.get("crmAccess") === "on"
  };

  if (!payload.fullName || !payload.email || !payload.password) {
    if (errorElement) {
      errorElement.textContent = "Complete the name, email and temporary password fields.";
      errorElement.hidden = false;
    } else toast("Complete all required fields.", true);
    return;
  }
  if (payload.password.length < 12) {
    if (errorElement) {
      errorElement.textContent = "Temporary passwords must be at least 12 characters.";
      errorElement.hidden = false;
    } else toast("Temporary passwords must be at least 12 characters.", true);
    return;
  }

  if (errorElement) errorElement.hidden = true;
  const originalLabel = submitButton?.textContent || "Create account";
  if (submitButton) {
    submitButton.disabled = true;
    submitButton.textContent = "Creating account…";
  }

  try {
    await apiRequest("POST", payload);
    form.reset();
    toast("Account created. The user must change the temporary password on first sign-in.");
    try {
      await renderUsers();
    } catch (refreshError) {
      toast("The account was created, but the list did not refresh. Reopen Users & access.", true);
    }
  } catch (error) {
    const message = error?.message || "The user account could not be created.";
    if (errorElement && form.isConnected) {
      errorElement.textContent = message;
      errorElement.hidden = false;
    } else {
      toast(message, true);
    }
  } finally {
    if (submitButton?.isConnected) {
      submitButton.disabled = false;
      submitButton.textContent = originalLabel;
    }
  }
}

async function renderUsers() {
  setHeading("Users & access", "Create accounts, assign portal access, manage roles and reset passwords.", "ADMINISTRATION");
  const response = await apiRequest("GET");
  const users = response.users || [];
  const userRows = users.map(user => {
    const protectedAccount = user.role === "superadmin";
    const actionButtons = protectedAccount ? '<span class="muted">Protected</span>' :
      '<div class="table-actions"><button class="small-button" data-user-action="edit" data-id="' + escapeHtml(user.id) + '">Edit</button><button class="small-button" data-user-action="reset" data-id="' + escapeHtml(user.id) + '">Set password</button></div>';
    const crmAccessCell = protectedAccount
      ? '<span class="pill active">Always on</span>'
      : user.role === "client"
        ? '<span class="muted">Client portal only</span>'
        : '<label class="crm-access-toggle"><input type="checkbox" data-user-crm-access data-id="' + escapeHtml(user.id) + '"' + (user.crm_access ? ' checked' : '') + '><span class="crm-toggle-track"></span><small>' + (user.crm_access ? 'Enabled' : 'Not assigned') + '</small></label>';
    return '<tr><td><strong>' + escapeHtml(user.full_name || "Unnamed user") + '</strong><small>' + escapeHtml(user.email) + '</small></td>' +
      '<td>' + escapeHtml(roleLabels[user.role] || user.role) + '</td><td>' + badge(user.status) + '</td>' +
      '<td>' + crmAccessCell + '</td>' +
      '<td>' + (user.must_change_password ? badge("password change required") : '<span class="muted">—</span>') + '</td>' +
      '<td>' + escapeHtml(formatDate(user.created_at)) + '</td><td>' + actionButtons + '</td></tr>';
  }).join("");
  $("#view-content").innerHTML =
    '<section class="form-panel"><h3>Create a user account</h3><p>Accounts are created manually. No invitation or password reset email is sent. Share the temporary password securely with the account holder.</p>' +
    '<form id="create-user-form"><div class="form-grid">' +
    '<div class="form-field"><label for="new-user-name">Full name</label><input id="new-user-name" name="fullName" required></div>' +
    '<div class="form-field"><label for="new-user-email">Email address</label><input id="new-user-email" name="email" type="email" required></div>' +
    '<div class="form-field"><label for="new-user-role">Role</label><select id="new-user-role" name="role"><option value="maintainer">Maintainer</option><option value="admin">Administrator</option><option value="editor">Editor</option><option value="author">Author</option><option value="client">Client</option></select></div>' +
    '<div class="form-field"><label for="new-user-password">Temporary password</label><input id="new-user-password" name="password" type="password" minlength="12" autocomplete="new-password" required><small class="muted">At least 12 characters. The user must change it on first sign-in.</small></div>' +
    '<div class="form-field full" data-crm-access-field><label class="crm-access-option"><input name="crmAccess" type="checkbox"><span><strong>Grant Client Management access</strong><small>Allow this staff account to open the VisionHR Client Management portal. Client logins use the separate Client Portal.</small></span></label></div>' +
    '</div><p class="form-error" data-user-form-error role="alert" hidden></p><div class="form-actions"><button class="button primary" type="submit">Create account</button></div></form></section>' +
    '<section class="table-panel"><div class="table-toolbar"><strong>Registered accounts</strong><span>' + users.length + ' accounts · Superadmin access is permanent</span></div>' +
    (users.length ? '<div class="table-scroll"><table class="data-table"><thead><tr><th>User</th><th>Role</th><th>Status</th><th>Client management</th><th>Password</th><th>Created</th><th>Actions</th></tr></thead><tbody>' + userRows + '</tbody></table></div>' :
    '<div class="empty-card" style="border:0;box-shadow:none"><div class="empty-icon">♙</div><h3>No user accounts yet</h3><p>There are no additional accounts in this workspace.</p></div>') +
    '</section>';
  const roleSelect = $("#new-user-role");
  const crmAccessField = $("[data-crm-access-field]");
  const canManageCrm = ["superadmin","admin"].includes(currentProfile.role) || currentProfile.crm_access === true;
  if (currentProfile.role !== "superadmin") roleSelect.querySelector('option[value="admin"]')?.remove();
  if (!canManageCrm) roleSelect.querySelector('option[value="client"]')?.remove();
  const syncCrmAccessField = () => {
    const isClient = roleSelect.value === "client";
    crmAccessField.hidden = isClient;
    if (isClient) crmAccessField.querySelector("input").checked = false;
  };
  roleSelect.addEventListener("change", syncCrmAccessField);
  syncCrmAccessField();
  $("#create-user-form").addEventListener("submit", createUser);
}
async function renderClientAccess() {
  setHeading("Client access", "Manage each client organization and its assigned portal users in one place.", "ADMINISTRATION");
  const [d,h]=await Promise.all([apiRequest("GET",undefined,"?clientDirectory=1"),apiRequest("GET",undefined,"?passwordHelp=1")]);
  const clients=d.clients||[],requests=h.requests||[];
  $("#heading-actions").innerHTML='<button class="button primary" data-admin-portal-create type="button">＋ Create client login</button>';
  const rows=clients.map(c=>"<tr><td><strong>"+escapeHtml(c.legal_name||"Unnamed")+"</strong><small>"+escapeHtml(c.source_client_id||c.id)+"</small></td><td>"+escapeHtml(c.display_name||"—")+"</td><td>"+escapeHtml(c.main_email||"—")+"</td><td>"+badge(c.status)+"</td><td><button class=\"small-button primary\" data-admin-client-edit=\""+escapeHtml(c.id)+"\">Manage organization</button></td></tr>").join("");
  const rr=requests.map(r=>"<tr><td><strong>"+escapeHtml(r.organization_name)+"</strong><small>"+escapeHtml(r.email)+"</small></td><td>"+(r.match_status?badge("registered account matched"):badge("not matched — verify manually"))+"</td><td>"+badge(r.status)+"</td><td>"+new Date(r.requested_at).toLocaleString()+"</td><td>"+(r.match_status&&r.status!=="reset_email_sent"&&r.status!=="dismissed"?"<button class=\"small-button primary\" data-admin-password-reset=\""+escapeHtml(r.id)+"\">Send reset email</button> ":"")+(r.status!=="dismissed"&&r.status!=="reset_email_sent"?"<button class=\"small-button\" data-admin-password-dismiss=\""+escapeHtml(r.id)+"\">Dismiss</button>":"")+"</td></tr>").join("");
  $("#view-content").innerHTML='<div class="inline-note"><strong>Centralized access:</strong> each organization owns its own client portal user list. Admin/IT manages identities and credentials.</div>'+
    '<section class="table-panel"><div class="table-toolbar"><strong>Client organizations</strong><span>'+clients.length+' registered</span></div>'+(clients.length?'<div class="table-scroll"><table class="data-table"><thead><tr><th>Registered organization</th><th>Display name</th><th>Primary email</th><th>Status</th><th>Admin action</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<div class="empty-card">No client organizations found.</div>')+'</section>'+
    '<section class="table-panel"><div class="table-toolbar"><strong>Password assistance inbox</strong><span>'+requests.filter(x=>x.status==="new").length+' awaiting review · '+requests.length+' total</span></div>'+(requests.length?'<div class="table-scroll"><table class="data-table"><thead><tr><th>Organization / email</th><th>Database check</th><th>Status</th><th>Requested</th><th>Admin action</th></tr></thead><tbody>'+rr+'</tbody></table></div>':'<div class="empty-card">No password assistance requests yet.</div>')+'</section>';
}
async function openClientOrganizationModal(id) {
  const [d,p]=await Promise.all([apiRequest("GET",undefined,"?clientDirectory=1"),apiRequest("GET",undefined,"?portalClients=1")]);
  const client=(d.clients||[]).find(x=>x.id===id);if(!client)throw new Error("Client organization not found.");
  const users=p.users||[],links=(p.links||[]).filter(x=>x.client_id===id);
  const assigned=links.map(link=>{const u=users.find(x=>x.id===link.user_id);return u?{...u,linkStatus:link.status}:null;}).filter(Boolean);
  const userRows=assigned.map(u=>'<div class="org-access-user"><div class="org-access-user-main"><strong>'+escapeHtml(u.full_name||"Unnamed user")+'</strong><span>'+escapeHtml(u.email||"")+'</span><small>'+escapeHtml(u.linkStatus||u.status||"active")+(u.must_change_password?" · password change required":"")+'</small></div><div class="org-access-user-actions"><button class="small-button" data-org-user-edit="'+escapeHtml(u.id)+'">Edit</button><button class="small-button" data-org-user-reset="'+escapeHtml(u.id)+'">Credentials</button></div></div>').join("");
  const overlay=document.createElement("div");overlay.className="org-access-overlay";overlay.id="org-access-overlay";overlay.innerHTML=
    '<section class="org-access-dialog" role="dialog" aria-modal="true" aria-labelledby="org-access-title">'+
      '<header class="org-access-header"><div><p class="eyebrow">CLIENT WORKSPACE · CENTRAL ACCESS</p><h2 id="org-access-title">'+escapeHtml(client.legal_name||"Client organization")+'</h2><p>Organization details and its assigned portal identities.</p></div><button type="button" class="org-access-close" data-org-modal-close aria-label="Close">×</button></header>'+
      '<div class="org-access-body"><section class="org-access-section"><div class="org-access-section-heading"><div><h3>Organization details</h3><p>These details identify the client workspace.</p></div></div>'+
      '<form id="org-access-edit-form" data-org-id="'+escapeHtml(client.id)+'"><label>Registered organization name<input name="legalName" required maxlength="200" value="'+escapeHtml(client.legal_name||"")+'"></label><label>Display name<input name="displayName" maxlength="200" value="'+escapeHtml(client.display_name||"")+'"></label><label>Organization email<input name="email" type="email" value="'+escapeHtml(client.main_email||"")+'"></label><div class="org-access-form-actions"><button class="button primary" type="submit">Save organization</button></div></form></section>'+
      '<section class="org-access-section"><div class="org-access-section-heading"><div><h3>Organization users</h3><p>'+assigned.length+' portal user'+(assigned.length===1?"":"s")+' assigned to this workspace.</p></div><span class="org-access-count">'+assigned.length+'</span></div>'+
      (userRows||'<div class="org-access-empty">No portal users are assigned to this organization yet.</div>')+
      '<form id="org-access-add-user-form" data-org-id="'+escapeHtml(client.id)+'" class="org-access-add-user"><h4>Add a portal user</h4><div class="org-access-add-grid"><label>Full name<input name="fullName" required maxlength="120" placeholder="User full name"></label><label>Login email<input name="email" type="email" required placeholder="name@company.com"></label><label class="org-access-password-field">Temporary password<input name="password" type="password" minlength="12" required autocomplete="new-password" placeholder="At least 12 characters"></label></div><button class="button primary" type="submit">＋ Add user to this organization</button></form></section></div>'+
      '<footer class="org-access-footer"><span>Access is managed centrally by Admin / IT.</span><button class="button" type="button" data-org-modal-close>Done</button></footer></section>';
  document.body.appendChild(overlay);
  overlay.addEventListener("click",event=>{if(event.target===overlay||event.target.closest("[data-org-modal-close]"))overlay.remove();});
  overlay.querySelector("#org-access-edit-form").addEventListener("submit",async event=>{
    event.preventDefault();const form=event.currentTarget,fd=new FormData(form);
    try{await apiRequest("PATCH",{action:"update_client_org",clientId:id,legalName:fd.get("legalName"),displayName:fd.get("displayName"),email:fd.get("email")});toast("Organization details saved.");overlay.remove();await renderClientAccess();await openClientOrganizationModal(id);}catch(error){toast(error.message,true);}
  });
  overlay.querySelector("#org-access-add-user-form").addEventListener("submit",async event=>{
    event.preventDefault();const form=event.currentTarget,fd=new FormData(form);
    try{await apiRequest("POST",{role:"client",clientId:id,fullName:fd.get("fullName"),email:fd.get("email"),password:fd.get("password")});toast("Portal user added to this organization.");overlay.remove();await renderClientAccess();await openClientOrganizationModal(id);}catch(error){toast(error.message,true);}
  });
  overlay.querySelectorAll("[data-org-user-edit]").forEach(button=>button.addEventListener("click",async()=>{try{await editAdminPortalUser(button.dataset.orgUserEdit,false);overlay.remove();await openClientOrganizationModal(id);}catch(error){toast(error.message,true);}}));
  overlay.querySelectorAll("[data-org-user-reset]").forEach(button=>button.addEventListener("click",async()=>{try{await editAdminPortalUser(button.dataset.orgUserReset,true);overlay.remove();await openClientOrganizationModal(id);}catch(error){toast(error.message,true);}}));
  const esc=event=>{if(event.key==="Escape"){overlay.remove();document.removeEventListener("keydown",esc);}};
  document.addEventListener("keydown",esc);
  overlay.querySelector("[name=legalName]").focus();
}
async function handlePasswordHelpAction(id,action){
 await apiRequest("PATCH",{action,requestId:id});
 toast(action==="send_password_reset"?"Secure reset email sent to the registered address.":"Password assistance request dismissed.");
 await renderClientAccess();
}
async function createAdminPortalUser() {
 const d=await apiRequest("GET",undefined,"?clientDirectory=1"),clients=d.clients||[];
 if(!clients.length)throw new Error("Create a client organization before adding its portal login.");
 const sep=String.fromCharCode(10);
 const choice=window.prompt("Enter the exact organization name or client ID:"+sep+clients.map(c=>(c.legal_name||c.display_name)+" · "+c.id).join(sep));
 if(!choice)return;
 const client=clients.find(c=>c.id===choice||(c.legal_name||"").toLowerCase()===choice.toLowerCase()||(c.display_name||"").toLowerCase()===choice.toLowerCase());
 if(!client)throw new Error("Client organization not found. Copy its exact name or ID from the list.");
 const fullName=window.prompt("Portal user full name");if(!fullName)return;
 const email=window.prompt("Portal login email");if(!email)return;
 const password=window.prompt("Temporary password (at least 12 characters)");if(!password)return;
 await apiRequest("POST",{role:"client",clientId:client.id,fullName,email,password});
 toast("Client login created and assigned to "+(client.legal_name||client.display_name)+".");
 await renderClientAccess();
}
async function editAdminClient(id) {
 const d=await apiRequest("GET",undefined,"?clientDirectory=1"),c=(d.clients||[]).find(x=>x.id===id);if(!c)throw new Error("Client not found.");
 const legalName=window.prompt("Registered organization name",c.legal_name||"");if(legalName===null)return;
 const displayName=window.prompt("Client display name",c.display_name||legalName);if(displayName===null)return;
 const email=window.prompt("Organization primary email",c.main_email||"");if(email===null)return;
 await apiRequest("PATCH",{action:"update_client_org",clientId:id,legalName,displayName,email});toast("Client organization updated.");await renderClientAccess();
}
async function editAdminPortalUser(id, resetOnly) {
 const p=await apiRequest("GET",undefined,"?portalClients=1"),u=(p.users||[]).find(x=>x.id===id);if(!u)throw new Error("Client portal user not found.");
 let fullName=u.full_name||"",email=u.email||"";if(!resetOnly){fullName=window.prompt("Portal user name",fullName);if(fullName===null)return;email=window.prompt("Portal login email",email);if(email===null)return;}
 const password=window.prompt("Enter a new temporary password (12+ characters), or leave blank to keep the current password.","");if(password===null)return;
 await apiRequest("PATCH",{action:"update_client_portal_user",id,fullName,email,password});toast(password?"Identity updated; temporary password issued.":"Portal identity updated.");await renderClientAccess();
}
async function renderSettings() {
  setHeading("Website settings", "Control core website identity and selected site behavior.", "ADMINISTRATION");
  const result = await supabase.from("admin_settings").select("key,value,description").in("key", ["site.general", "site.behavior"]);
  if (result.error) throw result.error;
  const map = {};
  each(result.data, row => map[row.key] = row.value || {});
  const general = map["site.general"] || {};
  const behavior = map["site.behavior"] || {};
  $("#view-content").innerHTML =
    '<section class="form-panel"><h3>Website identity</h3><p>These settings are saved to the VisionHR database. They do not automatically rewrite the HTML of the public static pages.</p>' +
    '<form id="general-settings-form"><div class="form-grid">' +
    '<div class="form-field"><label for="site-name">Website name</label><input id="site-name" name="name" value="' + escapeHtml(general.name || "Visions Human Resource Services") + '" required></div>' +
    '<div class="form-field"><label for="site-url">Public website URL</label><input id="site-url" name="website" type="url" value="' + escapeHtml(general.website || "https://modern-website-live.vercel.app") + '" required></div>' +
    '</div><div class="form-actions"><button class="button primary" type="submit">Save identity</button></div></form></section>' +
    '<section class="form-panel"><h3>Website behavior</h3><p>Behavior flags for the next publishing and site-runtime integration.</p>' +
    '<form id="behavior-settings-form">' +
    '<div class="setting-row"><div><strong>Maintenance mode</strong><p>Record a maintenance-mode preference for the public site runtime.</p></div><label class="switch"><input type="checkbox" name="maintenance_mode" ' + (behavior.maintenance_mode ? "checked" : "") + '><span></span></label></div>' +
    '<div class="setting-row"><div><strong>Client portal visible</strong><p>Control the desired visibility of the client portal link.</p></div><label class="switch"><input type="checkbox" name="show_client_portal" ' + (behavior.show_client_portal !== false ? "checked" : "") + '><span></span></label></div>' +
    '<div class="form-actions"><button class="button primary" type="submit">Save behavior</button></div></form></section>' +
    '<div class="inline-note"><strong>Important:</strong> The current public site is a static deployment. Maintenance mode and visibility are saved as settings only until the public site renderer reads these values.</div>';
  $("#general-settings-form").addEventListener("submit", async event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    await saveSetting("site.general", { name: values.name, website: values.website }, "Core public website identity");
  });
  $("#behavior-settings-form").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    await saveSetting("site.behavior", {
      maintenance_mode: form.elements.maintenance_mode.checked,
      show_client_portal: form.elements.show_client_portal.checked
    }, "Public website behavior flags");
  });
}
async function saveSetting(key, value, description) {
  const result = await supabase.from("admin_settings").upsert({
    key, value, description, updated_by: currentUser.id, updated_at: new Date().toISOString()
  }, { onConflict: "key" });
  if (result.error) return toast(result.error.message, true);
  await writeAudit("update_setting", "admin_setting", key, { changed_fields: Object.keys(value || {}) });
  toast("Settings saved.");
}
async function renderIntegrations() {
  setHeading("Integrations", "Review integration readiness. Credentials are configured securely in Vercel, not stored in content records.", "ADMINISTRATION");
  const result = await supabase.from("site_integrations").select("*");
  if (result.error) throw result.error;
  const byProvider = {};
  each(result.data, row => byProvider[row.provider] = row);
  $("#view-content").innerHTML =
    '<div class="inline-note" style="margin:0 0 16px"><strong>Credential security:</strong> Do not paste private tokens or API secrets into this page. Server credentials belong in Vercel environment variables. Browser access must use publishable keys only.</div>' +
    '<div class="integration-grid">' + integrationChoices.map(item => {
      const row = byProvider[item.provider] || {};
      const state = row.connection_state || "not_configured";
      return '<article class="integration-card"><div class="integration-icon">' + escapeHtml(item.icon) + '</div><div class="integration-info"><strong>' +
        escapeHtml(item.name) + '</strong><p>' + escapeHtml(item.detail) + '</p>' + badge(state) +
        '<p>Reference: ' + escapeHtml(item.provider) + '</p>' +
        '<button class="small-button" data-integration-config="' + escapeHtml(item.provider) + '">Review status</button></div></article>';
    }).join("") + '</div>';
  each(all("[data-integration-config]"), button => button.addEventListener("click", async () => {
    const item = integrationChoices.find(x => x.provider === button.dataset.integrationConfig);
    if (!item) return;
    const result = await supabase.from("site_integrations").upsert({
      provider: item.provider,
      display_name: item.name,
      enabled: false,
      connection_state: "not_configured",
      config: {},
      credential_refs: [],
      updated_by: currentUser.id,
      updated_at: new Date().toISOString()
    }, { onConflict: "provider" });
    if (result.error) toast(result.error.message, true);
    else {
      await writeAudit("update_integration", "site_integration", item.provider, { connection_state: "not_configured" });
      toast(item.name + " recorded as not configured. Add credentials through Vercel before enabling it.");
    }
    await renderIntegrations();
  }));
}
async function renderAudit() {
  setHeading("Activity log", "Every successful sign-in, sign-out and recorded change across VisionHR portals.", "SYSTEM SECURITY");
  const result = await storageRequest("activity?limit=500");
  const rows = result.activities || [];
  $("#view-content").innerHTML = '<section class="table-panel"><div class="table-toolbar"><strong>All user activity</strong><span>Latest ' + rows.length + ' events · Superadmin only</span></div>' +
    (rows.length ? '<table class="data-table"><thead><tr><th>Date & time</th><th>User</th><th>Activity</th><th>Area / record</th><th>IP / device</th></tr></thead><tbody>' +
    rows.map(row => {
      const details = row.details || {};
      const request = details.request || {};
      const device = request.user_agent || "";
      const place = [request.city, request.country].filter(Boolean).join(", ");
      return '<tr><td>' + escapeHtml(new Date(row.created_at).toLocaleString()) + '</td><td><strong>' + escapeHtml(row.actor_email) + '</strong><small>' + escapeHtml(row.actor_id || "") + '</small></td><td><strong>' + escapeHtml(row.action.replace(/_/g, " ")) + '</strong><small>' + escapeHtml(details.source_app || "admin") + '</small></td><td>' + escapeHtml(row.entity_type) + '<small>' + escapeHtml(row.entity_id) + '</small></td><td>' + escapeHtml(request.ip_address || "—") + '<small>' + escapeHtml(place ? place + " · " + device : device) + '</small></td></tr>';
    }).join("") +
    '</tbody></table>' : '<div class="empty-card" style="border:0;box-shadow:none"><div class="empty-icon">◷</div><h3>No activity recorded yet</h3><p>Successful logins, logouts, user changes, content edits and settings changes will appear here.</p></div>') + '</section>';
}
async function renderBackups() {
  setHeading("Snapshots & backups", "Create a downloadable backup and keep a copy in the VisionHR Backblaze B2 bucket.", "SYSTEM PROTECTION");
  const result = await storageRequest("backups");
  const rows = result.backups || [];
  $("#view-content").innerHTML =
    '<section class="form-panel"><h3>Website backup</h3><p>Creates a backup manifest of website content, admin settings, portal access profiles, recent activity and media metadata. Media files are copied separately inside B2 so they remain recoverable.</p><div class="form-actions"><button class="button primary" data-create-backup>Create full backup</button></div></section>' +
    '<section class="table-panel"><div class="table-toolbar"><strong>Saved backups</strong><span>' + rows.length + ' backups · B2 storage</span></div>' +
    (rows.length ? '<table class="data-table"><thead><tr><th>Created</th><th>Backup object</th><th>Size</th><th>Download</th></tr></thead><tbody>' +
    rows.map(item => '<tr><td>' + escapeHtml(new Date(item.created_at).toLocaleString()) + '</td><td><strong>VisionHR full backup</strong><small>' + escapeHtml(item.key) + '</small></td><td>' + escapeHtml((item.size_bytes / 1024 / 1024).toFixed(2) + " MB") + '</td><td><a class="small-button" href="' + escapeHtml(item.download_url) + '" target="_blank" rel="noopener noreferrer">Download manifest</a></td></tr>').join("") +
    '</tbody></table>' : '<div class="empty-card" style="border:0;box-shadow:none"><div class="empty-icon">▣</div><h3>No backups created yet</h3><p>Create a backup to store a restore package in B2 and get a temporary download link.</p></div>') +
    '</section><div class="inline-note"><strong>Storage:</strong> Backups are stored in the same VisionHR B2 bucket under a protected backup prefix. The download link expires after 15 minutes.</div>';
}
async function createBackup(button) {
  button.disabled = true;
  button.textContent = "Creating backup…";
  try {
    const result = await storageRequest("backups", "POST", { action: "create" });
    await writeAudit("create_backup", "website_backup", result.backup.id, {
      media_files_copied: result.backup.copied_media_count,
      object_key: result.backup.key
    });
    toast("Backup saved to B2. " + result.backup.copied_media_count + " media files copied.");
    await renderBackups();
  } catch (error) {
    toast(error.message, true);
    button.disabled = false;
    button.textContent = "Create full backup";
  }
}
async function renderTimeMachine() {
  setHeading("Time Machine", "Daily restore points for the website, admin console and client portal. The CRM entry point is included in the saved application version.", "SYSTEM PROTECTION");
  const result = await storageRequest("time-machine");
  const rows = result.snapshots || [];
  $("#view-content").innerHTML =
    '<section class="form-panel"><h3>Automatic daily restore points</h3><p>Each daily snapshot stores website content, media references, admin settings, integration settings and the application version in B2. Media binaries remain in the media bucket; account passwords and authentication sessions are never included.</p><div class="setting-row"><div><strong>Schedule</strong><p>Every day at 2:00 AM Philippines time</p></div>' + badge("daily") + '</div><div class="form-actions"><button class="button primary" data-create-time-machine>Create restore point now</button></div></section>' +
    '<section class="table-panel"><div class="table-toolbar"><strong>Available restore points</strong><span>' + rows.length + ' snapshots</span></div>' +
    (rows.length ? '<table class="data-table"><thead><tr><th>Snapshot date</th><th>Saved application version</th><th>Size</th><th>Restore</th></tr></thead><tbody>' +
    rows.map(item => {
      const app = item.application || {};
      const commit = app.git_commit ? app.git_commit.slice(0, 10) : "Version not recorded";
      const deployment = app.deployment_url ? '<a href="' + escapeHtml(app.deployment_url) + '" target="_blank" rel="noopener noreferrer">Open saved deployment</a>' : "";
      return '<tr><td>' + escapeHtml(new Date(item.created_at).toLocaleString()) + '</td><td><strong>' + escapeHtml(commit) + '</strong><small>' + deployment + '</small></td><td>' + escapeHtml((item.size_bytes / 1024).toFixed(1) + " KB") + '</td><td><button class="small-button" data-restore-snapshot="' + escapeHtml(item.key) + '">Restore data</button></td></tr>';
    }).join("") +
    '</tbody></table>' : '<div class="empty-card" style="border:0;box-shadow:none"><div class="empty-icon">↶</div><h3>No restore points yet</h3><p>The first restore point will appear after the scheduled daily snapshot runs.</p></div>') +
    '</section><div class="inline-note"><strong>Restore behavior:</strong> A safety snapshot is created first. Restore replaces website content and media metadata and reapplies saved admin settings and integrations. It does not roll back user passwords, account access, activity history or deployed application code.</div>';
}
async function createTimeMachineSnapshot(button) {
  button.disabled = true;
  button.textContent = "Creating restore point…";
  try {
    const result = await storageRequest("time-machine", "POST", { action: "create_snapshot" });
    await writeAudit("create_time_machine_snapshot", "time_machine", result.snapshot.id, {
      object_key: result.snapshot.key
    });
    toast("Restore point saved to B2.");
    await renderTimeMachine();
  } catch (error) {
    toast(error.message, true);
    button.disabled = false;
    button.textContent = "Create restore point now";
  }
}
async function restoreTimeMachine(key) {
  const confirmation = window.prompt("This will replace the current website content and media metadata with the selected restore point. A safety snapshot will be created first. Type RESTORE to continue.");
  if (confirmation !== "RESTORE") return;
  try {
    const result = await storageRequest("time-machine", "POST", {
      action: "restore",
      snapshot_key: key,
      confirmation
    });
    await writeAudit("restore_snapshot", "time_machine", key, {
      safety_snapshot: result.safety_snapshot.id,
      restored: result.restored
    });
    toast("Restore completed. Safety snapshot: " + result.safety_snapshot.id);
    await renderTimeMachine();
  } catch (error) {
    toast(error.message, true);
  }
}
async function renderWebsitePages(){
 setHeading("Website editor","Edit Services, About and News pages. Changes remain private until you apply a saved version.","WEBSITE EDITOR");
 const {pages=[]}=await storageRequest("site-editor");
 const groups=["Services","About","News"];
 $("#view-content").innerHTML=groups.map(group=>{
  const rows=pages.filter(p=>p.category===group);
  return '<section class="site-page-group"><div class="site-group-heading"><h3>'+escapeHtml(group)+'</h3><span>'+rows.length+' pages</span></div><div class="site-page-grid">'+rows.map(p=>'<article class="site-page-card"><div class="site-page-card-top"><span class="site-page-icon">'+(group==="Services"?"✳":group==="About"?"◉":"▤")+'</span><span class="site-state '+(p.live_revision?"live":p.updated_at?"draft":"neutral")+'">'+(p.live_revision?"Live":p.updated_at?"Draft saved":"Original")+'</span></div><h4>'+escapeHtml(p.title)+'</h4><p>'+escapeHtml(p.path)+'</p><div class="site-page-card-foot"><span>'+escapeHtml(p.version_count||0)+' saved versions</span><button class="button small primary" data-open-site-editor="'+escapeHtml(p.slug)+'">Edit page →</button></div></article>').join("")+'</div></section>';
 }).join("");
}
async function openWebsitePageEditor(slug){
 if(siteAutosaveTimer)clearTimeout(siteAutosaveTimer);
 const data=await storageRequest("site-editor?slug="+encodeURIComponent(slug));
 siteEditor={...data,slug,html:data.html||"",sourceMode:false};
 drawWebsiteEditor();
}
function drawWebsiteEditor(){
 const p=siteEditor.page,history=siteEditor.history||[],canApply=["superadmin","admin","maintainer"].includes(currentProfile.role);
 setHeading(p.title,"Edit the page in its real layout. Save versions and apply only when ready.","WEBSITE EDITOR");
 $("#heading-actions").innerHTML='<button class="button" id="site-back">← All pages</button><button class="button" id="site-version">Save version</button>'+(canApply?'<button class="button primary" id="site-apply">Apply to website ↗</button>':"");
 const tools=[["bold","B"],["italic","I"],["underline","U"],["formatBlock","H2"],["formatBlock","H3"],["insertUnorderedList","• List"],["insertOrderedList","1. List"],["createLink","Link"],["insertImage","Image"],["undo","↶"],["redo","↷"]];
 $("#view-content").innerHTML='<div class="site-editor-workspace"><section class="site-editor-main"><div class="site-editor-statusbar"><div><span class="site-editor-live-dot"></span><strong id="site-status">Loading editor…</strong><small id="site-status-note">Drafts stay private until applied.</small></div><div class="site-editor-status-actions"><button class="small-button" id="site-source">HTML source</button><a class="small-button" href="'+escapeHtml(p.path)+'" target="_blank" rel="noopener">Open page ↗</a></div></div><div class="site-editor-toolbar" id="site-toolbar">'+tools.map(x=>'<button class="site-tool-button" data-site-command="'+x[0]+'" data-site-value="'+x[1]+'">'+x[1]+'</button>').join("")+'</div><div class="site-editor-canvas"><div id="site-loading" class="site-editor-frame-loading"><span class="spinner"></span><strong>Loading website preview</strong></div><iframe id="site-frame" title="Editable page preview" src="'+escapeHtml(p.path)+'?vh_editor_preview=1"></iframe><textarea id="site-source-text" spellcheck="false" hidden></textarea></div><p class="site-editor-footnote">Click page text to edit. Select text to format. The original page layout and style are retained.</p></section><aside class="site-editor-side"><section class="site-side-panel"><div class="site-side-heading"><h3>Page settings</h3><span>SEO</span></div><label class="site-input-label">Editor label</label><input id="site-title" class="site-side-input" value="'+escapeHtml(siteEditor.title||p.title)+'"><label class="site-input-label">Browser title</label><input id="site-html-title" class="site-side-input" value="'+escapeHtml(siteEditor.html_title||p.title)+'"><label class="site-input-label">Meta description</label><textarea id="site-description" class="site-side-textarea" rows="4">'+escapeHtml(siteEditor.meta_description||"")+'</textarea><div class="site-publish-status"><span>Public status</span><strong>'+(siteEditor.live_revision?"Published revision":"Original page")+'</strong><small>'+(siteEditor.live_updated_at?"Applied "+escapeHtml(formatDate(siteEditor.live_updated_at)):"No edits applied yet")+'</small></div></section><section class="site-side-panel"><div class="site-side-heading"><h3>Version history</h3><span>'+history.length+' saved</span></div>'+(history.length?'<div class="site-history-list">'+history.map(v=>'<div class="site-history-item"><div class="site-history-main"><strong>v'+escapeHtml(v.version)+' · '+escapeHtml(v.title)+'</strong><small>'+escapeHtml(formatDate(v.created_at))+' · '+escapeHtml(v.created_by_name||"Admin")+'</small></div><button class="small-button" data-site-restore="'+escapeHtml(v.revision_id)+'">Restore</button></div>').join("")+'</div>':'<div class="site-history-empty">No versions saved. Save a version to create a restore point.</div>')+'</section><section class="site-side-panel site-apply-panel"><div class="site-side-heading"><h3>Publishing control</h3><span class="site-manual-pill">Manual</span></div><p>Saving a draft does not change the public website. Apply a saved version when approved.</p>'+(canApply?'<button class="button primary block" id="site-apply-side">Apply saved version</button>':'<small>Only administrators and maintainers can apply changes.</small>')+'</section></aside></div>';
 $("#site-back").onclick=()=>{siteEditor=null;renderWebsitePages();};
 $("#site-version").onclick=()=>saveWebsiteVersion().catch(e=>toast(e.message,true));
 $("#site-apply")?.addEventListener("click",applyWebsiteChanges);
 $("#site-apply-side")?.addEventListener("click",applyWebsiteChanges);
 $("#site-source").onclick=toggleWebsiteSource;
 ["#site-title","#site-html-title","#site-description"].forEach(sel=>$(sel).addEventListener("input",queueWebsiteAutosave));
 $("#site-source-text").addEventListener("input",queueWebsiteAutosave);
 each(all("[data-site-restore]"),b=>b.addEventListener("click",()=>restoreWebsiteVersion(b.dataset.siteRestore)));
 each(all("[data-site-command]"),b=>b.addEventListener("click",()=>formatWebsiteSelection(b)));
 $("#site-frame").addEventListener("load",()=>{
  const frame=$("#site-frame");if(!siteEditor||!frame.contentDocument)return;
  const sel=siteEditor.selector_class==="posts_container"?".posts_container":".post_content.entry-content";
  const target=frame.contentDocument.querySelector(sel);
  if(!target){$("#site-loading").innerHTML="<strong>Could not locate the editable page area.</strong>";return;}
  target.innerHTML=siteEditor.html;target.contentEditable="true";target.spellcheck=true;target.style.outline="2px dashed #987bb655";target.style.outlineOffset="5px";
  target.addEventListener("input",()=>{siteEditor.html=target.innerHTML;$("#site-status").textContent="Unsaved edits";$("#site-status-note").textContent="Saving privately…";queueWebsiteAutosave();});
  target.addEventListener("click",e=>{const a=e.target.closest("a");if(a&&target.contains(a))e.preventDefault();});
  siteEditor.target=target;siteEditor.doc=frame.contentDocument;$("#site-loading").hidden=true;$("#site-status").textContent="Editor ready";
 });
}
function websiteEditorData(){
 return {html:siteEditor.sourceMode?$("#site-source-text").value:(siteEditor.target?.innerHTML||siteEditor.html),title:$("#site-title").value||siteEditor.page.title,html_title:$("#site-html-title").value||siteEditor.page.title,meta_description:$("#site-description").value||""};
}
function queueWebsiteAutosave(){
 if(!siteEditor)return;clearTimeout(siteAutosaveTimer);siteAutosaveTimer=setTimeout(()=>saveWebsiteDraft().catch(e=>{ $("#site-status").textContent="Save failed";toast(e.message,true);}),1300);
}
async function saveWebsiteDraft(){
 if(!siteEditor||siteAutosaving)return;const data=websiteEditorData();if(!data.html||data.html.length<20)return;
 siteAutosaving=true;try{const r=await storageRequest("site-editor?slug="+encodeURIComponent(siteEditor.slug),"POST",{action:"autosave",...data});siteEditor.html=data.html;$("#site-status").textContent="All changes saved";$("#site-status-note").textContent="Saved "+new Date(r.saved_at).toLocaleTimeString();}finally{siteAutosaving=false;}
}
async function flushWebsiteDraft(){clearTimeout(siteAutosaveTimer);siteAutosaveTimer=null;await saveWebsiteDraft();}
async function saveWebsiteVersion(){
 if(!siteEditor)return null;await flushWebsiteDraft();
 const r=await storageRequest("site-editor?slug="+encodeURIComponent(siteEditor.slug),"POST",{action:"save_version",...websiteEditorData()});
 const slug=siteEditor.slug;toast("Saved version v"+r.revision.version+". It remains a draft.");await openWebsitePageEditor(slug);return r.revision;
}
async function restoreWebsiteVersion(id){
 if(!siteEditor||!confirm("Restore this version as a new draft? The live website will not change."))return;
 const slug=siteEditor.slug;try{await flushWebsiteDraft();await storageRequest("site-editor?slug="+encodeURIComponent(slug),"POST",{action:"restore_version",revision_id:id});toast("Version restored as a new draft.");await openWebsitePageEditor(slug);}catch(e){toast(e.message,true);}
}
async function applyWebsiteChanges(){
 if(!siteEditor||!["superadmin","admin","maintainer"].includes(currentProfile.role))return;
 if(!confirm("Apply this saved version to the public website now? No Vercel code deployment will be triggered."))return;
 const slug=siteEditor.slug;try{
  await flushWebsiteDraft();
  const v=await storageRequest("site-editor?slug="+encodeURIComponent(slug),"POST",{action:"save_version",...websiteEditorData()});
  await storageRequest("site-editor?slug="+encodeURIComponent(slug),"POST",{action:"apply_revision",revision_id:v.revision.revision_id});
  toast("Published website version "+v.revision.version+".");await openWebsitePageEditor(slug);
 }catch(e){toast(e.message,true);}
}
function toggleWebsiteSource(){
 if(!siteEditor)return;
 if(!siteEditor.sourceMode){$("#site-source-text").value=websiteEditorData().html;$("#site-source-text").hidden=false;$("#site-frame").hidden=true;$("#site-toolbar").hidden=true;$("#site-source").textContent="Visual editor";siteEditor.sourceMode=true;}
 else{siteEditor.html=$("#site-source-text").value;const sel=siteEditor.selector_class==="posts_container"?".posts_container":".post_content.entry-content";const target=siteEditor.doc?.querySelector(sel);if(target)target.innerHTML=siteEditor.html;$("#site-source-text").hidden=true;$("#site-frame").hidden=false;$("#site-toolbar").hidden=false;$("#site-source").textContent="HTML source";siteEditor.sourceMode=false;queueWebsiteAutosave();}
}
function formatWebsiteSelection(button){
 if(!siteEditor?.doc||siteEditor.sourceMode)return;const cmd=button.dataset.siteCommand,label=button.dataset.siteValue;let value="";
 if(cmd==="formatBlock")value=label.toLowerCase();
 if(cmd==="createLink"){value=prompt("Enter link URL:","https://");if(!value)return;}
 if(cmd==="insertImage"){value=prompt("Enter image URL:","https://");if(!value)return;}
 try{siteEditor.doc.execCommand(cmd,false,value);siteEditor.target.focus();siteEditor.html=siteEditor.target.innerHTML;queueWebsiteAutosave();}catch(e){toast("Could not apply formatting.",true);}
}
async function renderContent(view) {
  const info = contentInfo[view];
  activeContentType = info.type;
  editingContentId = null;
  setHeading(info.label, info.description, info.kicker);
  const response = await storageRequest("content?type=" + encodeURIComponent(info.type));
  const rows = response.content || [];
  $("#heading-actions").innerHTML = '<button class="button primary" id="new-content-button">＋ New ' + escapeHtml(info.type === "social_post" ? "post" : info.type) + '</button>';
  $("#view-content").innerHTML =
    '<section class="table-panel"><div class="table-toolbar"><strong>' + escapeHtml(info.label) + '</strong><div class="filter-row"><span>' + rows.length + ' records</span></div></div>' +
    (rows.length ? '<table class="data-table"><thead><tr><th>Title</th><th>Status</th><th>Updated</th><th>Slug / destination</th><th>Actions</th></tr></thead><tbody>' +
      rows.map(row => '<tr><td><strong>' + escapeHtml(row.title) + '</strong><small>' + escapeHtml(row.excerpt || "") + '</small></td><td>' + badge(row.status) + '</td><td>' + escapeHtml(formatDate(row.updated_at)) + '</td><td>' + escapeHtml(row.slug || row.external_url || "—") + '</td><td><div class="table-actions"><button class="small-button" data-content-edit="' + escapeHtml(row.id) + '">Edit</button><button class="small-button" data-content-delete="' + escapeHtml(row.id) + '">Delete</button></div></td></tr>').join("") +
      '</tbody></table>' :
      '<div class="empty-card" style="border:0;box-shadow:none"><div class="empty-icon">' + (view === "vlogs" ? "▷" : view === "social" ? "◎" : "▤") + '</div><h3>No ' + escapeHtml(info.label.toLowerCase()) + ' yet</h3><p>Start with a new record. New content is saved as a draft unless you explicitly choose another status.</p><button class="button primary" id="empty-new-content">Create first item</button></div>') +
    '</section><div id="content-editor"></div>';
  $("#new-content-button")?.addEventListener("click", () => showContentEditor(null));
  $("#empty-new-content")?.addEventListener("click", () => showContentEditor(null));
  each(all("[data-content-edit]"), button => button.addEventListener("click", () => {
    const row = rows.find(item => item.id === button.dataset.contentEdit);
    if (row) showContentEditor(row);
  }));
  each(all("[data-content-delete]"), button => button.addEventListener("click", async () => {
    if (!window.confirm("Delete this content record? This cannot be undone.")) return;
    try {
      await storageRequest("content?id=" + encodeURIComponent(button.dataset.contentDelete), "DELETE");
    } catch (error) {
      toast(error.message, true);
      return;
    }
    {
      await writeAudit("delete_content", "cms_content", button.dataset.contentDelete, { content_type: info.type });
      toast("Content record deleted.");
      await renderContent(view);
    }
  }));
}
function showContentEditor(row) {
  editingContentId = row?.id || null;
  const body = row?.body || {};
  $("#content-editor").innerHTML =
    '<section class="form-panel" style="margin-top:16px"><h3>' + (row ? "Edit content" : "Create content") + '</h3><p>Save a draft record in VisionHR. Publishing to live channels is managed separately.</p>' +
    '<form id="content-form"><div class="form-grid">' +
    '<div class="form-field"><label for="content-title">Title</label><input id="content-title" name="title" value="' + escapeHtml(row?.title || "") + '" required></div>' +
    '<div class="form-field"><label for="content-slug">Slug</label><input id="content-slug" name="slug" value="' + escapeHtml(row?.slug || "") + '" placeholder="generated-from-title"></div>' +
    '<div class="form-field full"><label for="content-excerpt">Summary / caption</label><textarea id="content-excerpt" name="excerpt" style="min-height:80px">' + escapeHtml(row?.excerpt || "") + '</textarea></div>' +
    '<div class="form-field full"><label for="content-body">Body / notes</label><textarea id="content-body" name="body" placeholder="Write the content or working notes here...">' + escapeHtml(body.markdown || "") + '</textarea></div>' +
    '<div class="form-field"><label for="content-cover">Cover image URL</label><input id="content-cover" name="cover_image_url" type="url" value="' + escapeHtml(row?.cover_image_url || "") + '"></div>' +
    '<div class="form-field"><label for="content-external">External video / destination URL</label><input id="content-external" name="external_url" type="url" value="' + escapeHtml(row?.external_url || "") + '"></div>' +
    '<div class="form-field"><label for="content-status">Status</label><select id="content-status" name="status">' +
    ["draft","scheduled","published","archived"].map(status => '<option value="' + status + '"' + ((row?.status || "draft") === status ? " selected" : "") + '>' + status.charAt(0).toUpperCase() + status.slice(1) + '</option>').join("") +
    '</select></div>' +
    '<div class="form-field"><label for="content-platforms">Platforms (comma separated)</label><input id="content-platforms" name="platforms" value="' + escapeHtml((row?.platforms || []).join(", ")) + '" placeholder="LinkedIn, Facebook, Instagram"></div>' +
    '<div class="form-field"><label for="content-schedule">Schedule date (optional)</label><input id="content-schedule" name="scheduled_at" type="datetime-local" value="' + escapeHtml(row?.scheduled_at ? new Date(row.scheduled_at).toISOString().slice(0,16) : "") + '"></div>' +
    '</div><div class="form-actions"><button type="button" class="button" id="cancel-content">Cancel</button><button class="button primary" type="submit">Save ' + (row ? "changes" : "draft") + '</button></div></form></section>';
  $("#cancel-content").addEventListener("click", () => { $("#content-editor").innerHTML = ""; editingContentId = null; });
  $("#content-form").addEventListener("submit", saveContent);
  $("#content-title").addEventListener("input", event => {
    if (!$("#content-slug").dataset.edited) $("#content-slug").value = slugify(event.target.value);
  });
  $("#content-slug").addEventListener("input", event => { event.target.dataset.edited = "1"; });
}
async function saveContent(event) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(event.currentTarget).entries());
  const now = new Date().toISOString();
  const status = values.status || "draft";
  const payload = {
    content_type: activeContentType,
    title: String(values.title || "").trim(),
    slug: slugify(values.slug || values.title),
    excerpt: String(values.excerpt || "").trim(),
    body: { markdown: String(values.body || "") },
    cover_image_url: String(values.cover_image_url || "").trim(),
    external_url: String(values.external_url || "").trim(),
    platforms: String(values.platforms || "").split(",").map(value => value.trim()).filter(Boolean),
    status,
    scheduled_at: values.scheduled_at ? new Date(values.scheduled_at).toISOString() : null,
    published_at: status === "published" ? now : null,
    updated_by: currentUser.id,
    updated_at: now
  };
  if (!payload.title || !payload.slug) return toast("A title is required.", true);
  try {
    if (editingContentId) {
      await storageRequest("content?id=" + encodeURIComponent(editingContentId), "PATCH", payload);
    } else {
      await storageRequest("content", "POST", payload);
    }
  } catch (error) {
    return toast(error.message, true);
  }
  await writeAudit(editingContentId ? "update_content" : "create_content", "cms_content", editingContentId || payload.slug, {
    content_type: activeContentType, status
  });
  toast("Content saved.");
  await renderContent(viewForType(activeContentType));
}
function viewForType(type) {
  return type === "page" ? "pages" : type === "blog" ? "blogs" : type === "vlog" ? "vlogs" : "social";
}
async function logActivity(action, entityType, entityId, details, sourceApp = "admin") {
  try {
    await storageRequest("activity", "POST", {
      action,
      entity_type: entityType,
      entity_id: String(entityId || ""),
      details: details || {},
      source_app: sourceApp
    });
  } catch (error) {
    console.warn("Activity record not saved:", error.message);
  }
}
async function writeAudit(action, entityType, entityId, details) {
  await logActivity(action, entityType, entityId, details, "admin");
}
async function renderMedia() {
  setHeading("Media library", "Upload and organize images, documents and videos in the VisionHR Backblaze B2 bucket.", "MEDIA LIBRARY");
  const result = await storageRequest("media");
  const assets = result.assets || [];
  $("#view-content").innerHTML =
    '<section class="form-panel"><h3>Upload a media asset</h3><p>Files are stored in Backblaze B2. Supabase continues to control which staff can access this library.</p>' +
    '<form id="media-form" class="form-grid"><div class="form-field"><label for="media-file">Choose a file</label><input id="media-file" name="file" type="file" required></div>' +
    '<div class="form-field"><label for="media-alt">Alternative text / description</label><input id="media-alt" name="alt_text"></div>' +
    '<div class="form-field full"><div class="form-actions"><button class="button primary" type="submit">Upload to library</button></div></div></form></section>' +
    '<section class="table-panel"><div class="table-toolbar"><strong>Stored media</strong><span>' + assets.length + ' files</span></div>' +
    (assets.length ? '<table class="data-table"><thead><tr><th>File</th><th>Type</th><th>Size</th><th>Uploaded</th><th>Preview</th></tr></thead><tbody>' +
      assets.map(asset => '<tr><td><strong>' + escapeHtml(asset.filename) + '</strong><small>' + escapeHtml(asset.object_path) + '</small></td><td>' + escapeHtml(asset.mime_type || "—") + '</td><td>' + escapeHtml(asset.size_bytes ? Math.round(asset.size_bytes / 1024) + " KB" : "—") + '</td><td>' + escapeHtml(formatDate(asset.created_at)) + '</td><td><a class="small-button" href="' + escapeHtml(asset.preview_url) + '" target="_blank" rel="noopener noreferrer">Open</a></td></tr>').join("") +
      '</tbody></table>' :
      '<div class="empty-card" style="border:0;box-shadow:none"><div class="empty-icon">▣</div><h3>Your media library is empty</h3><p>Uploaded files will be listed here. No sample assets have been added.</p></div>') +
    '</section>';
  $("#media-form").addEventListener("submit", uploadMedia);
}
async function uploadMedia(event) {
  event.preventDefault();
  const file = $("#media-file").files[0];
  if (!file) return;
  const button = event.submitter;
  if (button) button.disabled = true;
  const mimeType = file.type || "application/octet-stream";
  try {
    const prepared = await storageRequest("media", "POST", {
      action: "prepare_upload",
      filename: file.name,
      mime_type: mimeType,
      size_bytes: file.size
    });
    const uploaded = await fetch(prepared.upload_url, {
      method: "PUT",
      headers: prepared.upload_headers,
      body: file
    });
    if (!uploaded.ok) {
      throw new Error("Backblaze rejected the upload. Check the bucket CORS rule and try again.");
    }
    const completed = await storageRequest("media", "POST", {
      action: "complete_upload",
      id: prepared.id,
      key: prepared.key,
      filename: file.name,
      mime_type: mimeType,
      size_bytes: file.size,
      alt_text: $("#media-alt").value.trim()
    });
    await writeAudit("upload_media", "media_asset", completed.asset.id, {
      filename: file.name,
      size: file.size,
      storage: "backblaze_b2"
    });
    toast("Media asset uploaded to Backblaze B2.");
    await renderMedia();
  } catch (error) {
    toast(error.message || "The media upload failed.", true);
  } finally {
    if (button) button.disabled = false;
  }
}
async function handleUserAction(action, id) {
  const userApi = await apiRequest("GET");
  const target = (userApi.users || []).find(item => item.id === id);
  if (!target) return toast("User account was not found.", true);
  if (action === "edit") {
    const role = window.prompt("Assign role: admin, maintainer, editor, author or client", target.role);
    if (!role) return;
    const status = window.prompt("Set status: active or suspended", target.status);
    if (!status) return;
    const fullName = window.prompt("Full name", target.full_name || "");
    if (fullName === null) return;
    await apiRequest("PATCH", { action: "update", id, role, status, fullName, crmAccess: target.crm_access === true });
    toast("User access updated.");
    await renderUsers();
  } else if (action === "reset") {
    const password = window.prompt("Enter a temporary password (at least 12 characters). It will not be emailed.");
    if (!password) return;
    await apiRequest("PATCH", { action: "reset_password", id, password });
    toast("Temporary password set. Share it with the user securely.");
    await renderUsers();
  }
}

document.addEventListener("change", async event => {
  const toggle = event.target.closest("[data-user-crm-access]");
  if (!toggle) return;
  const id = toggle.dataset.id;
  const enabled = toggle.checked;
  toggle.disabled = true;
  try {
    await apiRequest("PATCH", { action: "update", id, crmAccess: enabled });
    await logActivity(enabled ? "grant_crm_access" : "revoke_crm_access", "admin_user", id, { crm_access: enabled }, "admin");
    toast(enabled ? "CRM access granted." : "CRM access revoked.");
    await renderUsers();
  } catch (error) {
    toggle.checked = !enabled;
    toggle.disabled = false;
    toast(error.message, true);
  }
});

document.addEventListener("click", async event => {
  const openSiteEditor = event.target.closest("[data-open-site-editor]");
  if(openSiteEditor){try{await openWebsitePageEditor(openSiteEditor.dataset.openSiteEditor);}catch(error){toast(error.message,true);}return;}
  const nav = event.target.closest("[data-view]");
  if (nav) {
    const view = nav.dataset.view;
    void logActivity("view_section", "admin_section", view, {}, "admin");
    await renderView(view);
    return;
  }
  const link = event.target.closest("[data-view-link]");
  if (link) {
    void logActivity("view_section", "admin_section", link.dataset.viewLink, {}, "admin");
    await renderView(link.dataset.viewLink);
    return;
  }
  const passwordReset=event.target.closest("[data-admin-password-reset]"); if(passwordReset){try{await handlePasswordHelpAction(passwordReset.dataset.adminPasswordReset,"send_password_reset");}catch(e){toast(e.message,true);}return;}
  const passwordDismiss=event.target.closest("[data-admin-password-dismiss]"); if(passwordDismiss){try{await handlePasswordHelpAction(passwordDismiss.dataset.adminPasswordDismiss,"dismiss_password_request");}catch(e){toast(e.message,true);}return;}
  const portalCreate=event.target.closest("[data-admin-portal-create]"); if(portalCreate){try{await createAdminPortalUser();}catch(e){toast(e.message,true);}return;}
  const clientEdit=event.target.closest("[data-admin-client-edit]"); if(clientEdit){try{await openClientOrganizationModal(clientEdit.dataset.adminClientEdit);}catch(e){toast(e.message,true);}return;}
  const portalEdit=event.target.closest("[data-admin-portal-edit]"); if(portalEdit){try{await editAdminPortalUser(portalEdit.dataset.adminPortalEdit,false);}catch(e){toast(e.message,true);}return;}
  const portalReset=event.target.closest("[data-admin-portal-reset]"); if(portalReset){try{await editAdminPortalUser(portalReset.dataset.adminPortalReset,true);}catch(e){toast(e.message,true);}return;}
  const userAction = event.target.closest("[data-user-action]");
  if (userAction) {
    try { await handleUserAction(userAction.dataset.userAction, userAction.dataset.id); }
    catch (error) { toast(error.message, true); }
    return;
  }
  const retry = event.target.closest("[data-retry-view]");
  if (retry) await renderView(retry.dataset.retryView);
  const backup = event.target.closest("[data-create-backup]");
  if (backup) await createBackup(backup);
  const snapshotNow = event.target.closest("[data-create-time-machine]");
  if (snapshotNow) await createTimeMachineSnapshot(snapshotNow);
  const restore = event.target.closest("[data-restore-snapshot]");
  if (restore) await restoreTimeMachine(restore.dataset.restoreSnapshot);
  const refreshAnalytics = event.target.closest("[data-analytics-refresh]");
  if (refreshAnalytics) await renderAnalytics();
  const exportAnalytics = event.target.closest("[data-analytics-export]");
  if (exportAnalytics) exportAnalyticsCsv();
});
document.addEventListener("change", event => {
  if (event.target.matches("[data-analytics-range], [data-analytics-environment]")) void renderAnalytics();
});
$("#setup-form").addEventListener("submit", handleSetup);
$("#login-form").addEventListener("submit", handleLogin);
$("#password-form").addEventListener("submit", submitPasswordChange);
$("#signout-button").addEventListener("click", signOut);

async function init() {
  showOnly("loading-view");
  try {
    await loadConfig();
    const status = await checkSetup();
    if (status.setupRequired) {
      showOnly("setup-view");
      return;
    }
    const sessionResult = await supabase.auth.getSession();
    if (sessionResult.data.session) {
      try {
        await loadProfile();
        await enterWorkspace();
        return;
      } catch (error) {
        toast(error.message, true);
      }
    }
    showOnly("login-view");
  } catch (error) {
    showOnly("login-view");
    $("#login-error").textContent = error.message || "VisionHR could not connect.";
    $("#login-error").hidden = false;
  }
}
init();
