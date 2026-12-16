import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/+esm";

const $ = selector => document.querySelector(selector);
let supabase;
let user;
let profile;
let session;

function show(id) {
  ["client-login-view", "client-workspace", "client-password-view"].forEach(name => {
    const element = document.getElementById(name);
    if (element) element.hidden = name !== id;
  });
}
function errorMessage(selector, message) {
  const element = $(selector);
  element.textContent = message;
  element.hidden = !message;
}
async function loadProfile() {
  const auth = await supabase.auth.getUser();
  if (auth.error || !auth.data.user) throw new Error("Your session has expired. Sign in again.");
  user = auth.data.user;
  const response = await supabase.from("admin_users")
    .select("id,email,full_name,role,status,must_change_password")
    .eq("id", user.id).single();
  if (response.error || !response.data || response.data.role !== "client" || response.data.status !== "active") {
    await supabase.auth.signOut();
    throw new Error("This account is not enabled for client portal access. Contact Visions HR.");
  }
  profile = response.data;
  session = (await supabase.auth.getSession()).data.session;
  return profile;
}
function enterPortal() {
  $("#client-user-email").textContent = profile.email;
  $("#client-name").textContent = profile.full_name || "Client";
  $("#header-public-links").hidden = true;
  $("#header-user-actions").hidden = false;
  if (profile.must_change_password) show("client-password-view");
  else show("client-workspace");
}
async function logClientActivity(action, entityType = "session", entityId = "client-portal", details = {}) {
  try {
    const current = (await supabase.auth.getSession()).data.session;
    if (!current?.access_token) return;
    await fetch("/api/activity", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + current.access_token
      },
      body: JSON.stringify({
        action,
        entity_type: entityType,
        entity_id: entityId,
        details,
        source_app: "client_portal"
      }),
      cache: "no-store"
    });
  } catch (error) {
    console.warn("Client portal activity could not be recorded:", error?.message || "unknown error");
  }
}
async function login(event) {
  event.preventDefault();
  errorMessage("#client-login-error", "");
  const button = event.submitter;
  if (button) button.disabled = true;
  try {
    const result = await supabase.auth.signInWithPassword({
      email: $("#client-email").value.trim().toLowerCase(),
      password: $("#client-password").value
    });
    if (result.error) throw result.error;
    await loadProfile();
    await logClientActivity("login", "session", "client-portal", { role: profile.role });
    enterPortal();
  } catch (error) {
    errorMessage("#client-login-error", error.message || "Could not sign in.");
  } finally {
    if (button) button.disabled = false;
  }
}
async function changePassword(event) {
  event.preventDefault();
  errorMessage("#client-password-error", "");
  const password = $("#client-new-password").value;
  const confirm = $("#client-confirm-password").value;
  if (password.length < 12) return errorMessage("#client-password-error", "Choose a password with at least 12 characters.");
  if (password !== confirm) return errorMessage("#client-password-error", "The passwords do not match.");
  try {
    const current = (await supabase.auth.getSession()).data.session;
    const response = await fetch("/api/admin-users", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + current.access_token,
        "X-VisionHR-App": "client_portal"
      },
      body: JSON.stringify({ action: "change_my_password", password })
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "Password change failed.");
    await loadProfile();
    enterPortal();
  } catch (error) {
    errorMessage("#client-password-error", error.message || "Password could not be changed.");
  }
}
async function signOut() {
  await logClientActivity("logout", "session", "client-portal");
  await supabase.auth.signOut();
  user = null;
  profile = null;
  session = null;
  $("#header-public-links").hidden = false;
  $("#header-user-actions").hidden = true;
  show("client-login-view");
}
async function init() {
  $("#client-year").textContent = String(new Date().getFullYear());
  try {
    const configResponse = await fetch("/api/config", { cache: "no-store" });
    const config = await configResponse.json();
    if (!configResponse.ok || !config.ok) throw new Error("Client portal configuration is unavailable.");
    supabase = createClient(config.url, config.publishableKey, {
      auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: false }
    });
    const current = (await supabase.auth.getSession()).data.session;
    if (current) {
      try {
        await loadProfile();
        enterPortal();
        return;
      } catch (error) {
        $("#client-login-error").textContent = error.message;
        $("#client-login-error").hidden = false;
      }
    }
    show("client-login-view");
  } catch (error) {
    errorMessage("#client-login-error", error.message || "Could not connect to client access.");
    show("client-login-view");
  }
}
$("#client-login-form").addEventListener("submit", login);
$("#client-password-form").addEventListener("submit", changePassword);
$("#client-signout").addEventListener("click", signOut);
init();
