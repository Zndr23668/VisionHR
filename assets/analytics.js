(() => {
  "use strict";
  if (window.__visionhrAnalyticsLoaded) return;
  window.__visionhrAnalyticsLoaded = true;
  const consentKey = "visionhr_analytics_consent_v1";
  const visitorKey = "visionhr_analytics_visitor_v1";
  const sessionKey = "visionhr_analytics_session_v1";
  const sourceKey = "visionhr_analytics_source_v1";
  const pagePath = window.location.pathname || "/";
  const pageTitle = (document.title || "").slice(0, 160);
  let active = false;
  let heartbeatTimer = null;
  function uuid() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, value => value.toString(16).padStart(2, "0"));
    return hex.slice(0,4).join("") + "-" + hex.slice(4,6).join("") + "-" + hex.slice(6,8).join("") + "-" + hex.slice(8,10).join("") + "-" + hex.slice(10).join("");
  }
  function store(area, key, value) {
    try { if (value === undefined) return area.getItem(key); area.setItem(key, value); return value; }
    catch (_) { return null; }
  }
  function visitorId() {
    const now = Date.now(); let saved = null;
    try { saved = JSON.parse(store(localStorage, visitorKey) || "null"); } catch (_) {}
    if (!saved || typeof saved.id !== "string" || !saved.createdAt || now - saved.createdAt > 90 * 86400000) {
      saved = { id: uuid(), createdAt: now };
      store(localStorage, visitorKey, JSON.stringify(saved));
    }
    return saved.id;
  }
  function sessionId() {
    let id = store(sessionStorage, sessionKey);
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) { id = uuid(); store(sessionStorage, sessionKey, id); }
    return id;
  }
  function sourceInfo() {
    const saved = store(sessionStorage, sourceKey);
    if (saved) { try { return JSON.parse(saved); } catch (_) {} }
    const params = new URLSearchParams(window.location.search);
    const campaign = (params.get("utm_source") || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40);
    let host = "";
    try { host = document.referrer ? new URL(document.referrer).hostname.toLowerCase() : ""; } catch (_) {}
    let source = "direct";
    if (campaign) source = campaign;
    else if (host && host !== window.location.hostname) {
      if (/(^|\.)google\./.test(host)) source = "google";
      else if (/(^|\.)bing\./.test(host)) source = "bing";
      else if (/(^|\.)facebook\.com$|(^|\.)fb\.com$/.test(host)) source = "facebook";
      else if (/(^|\.)instagram\.com$/.test(host)) source = "instagram";
      else if (/(^|\.)linkedin\.com$/.test(host)) source = "linkedin";
      else source = "referral";
    }
    const result = { source, host: host && host !== window.location.hostname ? host.slice(0,160) : "" };
    store(sessionStorage, sourceKey, JSON.stringify(result));
    return result;
  }
  function deviceInfo() {
    const ua = navigator.userAgent || "";
    const width = Math.min(window.innerWidth || 0, screen.width || 0);
    let device = "desktop";
    if (/iPad|Tablet/i.test(ua) || (width > 0 && width <= 1024 && /Android/i.test(ua) && !/Mobile/i.test(ua))) device = "tablet";
    else if (/Mobi|Android|iPhone|iPod/i.test(ua) || (width > 0 && width <= 767)) device = "mobile";
    let browser = "other";
    if (/Edg\//i.test(ua)) browser = "edge";
    else if (/Chrome\//i.test(ua)) browser = "chrome";
    else if (/Firefox\//i.test(ua)) browser = "firefox";
    else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "safari";
    return { device, browser };
  }
  async function send(eventType, extras) {
    if (!active) return;
    const source = sourceInfo(), device = deviceInfo();
    const payload = Object.assign({
      event_type:eventType, visitor_id:visitorId(), session_id:sessionId(),
      page_path:pagePath, page_title:pageTitle, traffic_source:source.source,
      referrer_host:source.host, device_type:device.device, browser:device.browser
    }, extras || {});
    try {
      await fetch("/api/activity?module=analytics", {
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify(payload), credentials:"same-origin", cache:"no-store", keepalive:true
      });
    } catch (_) {}
  }
  function start() {
    if (active) return; active = true;
    if (!store(sessionStorage, "visionhr_analytics_started_v1")) {
      store(sessionStorage, "visionhr_analytics_started_v1", "1"); void send("session_start");
    }
    void send("page_view");
    if (heartbeatTimer) window.clearInterval(heartbeatTimer);
    heartbeatTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") void send("heartbeat");
    }, 60000);
  }
  function stop() {
    active = false;
    if (heartbeatTimer) window.clearInterval(heartbeatTimer);
    heartbeatTimer = null;
    try { localStorage.removeItem(visitorKey); } catch (_) {}
    try {
      sessionStorage.removeItem(sessionKey); sessionStorage.removeItem(sourceKey);
      sessionStorage.removeItem("visionhr_analytics_started_v1");
    } catch (_) {}
  }
  function createBanner() {
    let root = document.getElementById("visionhr-analytics-consent");
    if (root) return root;
    const style = document.createElement("style");
    style.textContent = "#visionhr-analytics-consent{position:fixed;z-index:99999;left:18px;right:18px;bottom:18px;max-width:780px;margin:auto;padding:18px 20px;background:#fff;border:1px solid #e7e0ed;border-radius:16px;box-shadow:0 16px 50px #24143330;color:#30263e;font:13px/1.55 Arial,sans-serif;display:none}#visionhr-analytics-consent .vhac-title{font-weight:700;font-size:14px;margin:0 0 5px}#visionhr-analytics-consent p{margin:0 0 13px;color:#6c6475}#visionhr-analytics-consent .vhac-actions{display:flex;gap:8px;flex-wrap:wrap}#visionhr-analytics-consent button{border:1px solid #dcd3e5;border-radius:9px;padding:9px 13px;background:#fff;color:#443653;font-weight:700;cursor:pointer}#visionhr-analytics-consent button.vhac-accept{background:#4c3a68;border-color:#4c3a68;color:#fff}#visionhr-analytics-consent a{color:#4c3a68;font-weight:700}@media(max-width:540px){#visionhr-analytics-consent{left:10px;right:10px;bottom:10px;padding:15px}}";
    document.head.appendChild(style);
    root = document.createElement("section");
    root.id = "visionhr-analytics-consent"; root.setAttribute("role","dialog");
    root.setAttribute("aria-label","Optional website analytics preferences");
    root.innerHTML = '<div class="vhac-title">Help us improve the VisionHR website</div><p>Optional analytics measures public page visits, referral sources, device category and approximate area. It does not collect your name, email, form contents or raw IP address. You can change this choice later from our Privacy Policy.</p><div class="vhac-actions"><button type="button" class="vhac-accept">Accept analytics</button><button type="button" class="vhac-reject">Reject optional analytics</button><a href="/privacy-policy/">Privacy Policy</a></div>';
    document.body.appendChild(root);
    root.querySelector(".vhac-accept").addEventListener("click", () => {
      store(localStorage, consentKey, "accepted"); root.style.display = "none"; start();
    });
    root.querySelector(".vhac-reject").addEventListener("click", () => {
      store(localStorage, consentKey, "rejected"); root.style.display = "none"; stop();
    });
    return root;
  }
  function showPreferences() { createBanner().style.display = "block"; }
  document.addEventListener("click", event => {
    const link = event.target.closest("#vh-analytics-settings");
    if (link) { event.preventDefault(); showPreferences(); return; }
    if (!active) return;
    const anchor = event.target.closest("a[href]");
    if (!anchor) return;
    let url; try { url = new URL(anchor.href, window.location.href); } catch (_) { return; }
    if (url.protocol === "mailto:") void send("outbound_click", {outbound_host:"email"});
    else if (url.protocol === "tel:") void send("outbound_click", {outbound_host:"phone"});
    else if ((url.protocol === "https:" || url.protocol === "http:") && url.hostname && url.hostname !== window.location.hostname) {
      void send("outbound_click", {outbound_host:url.hostname.slice(0,160)});
    }
  }, true);
  document.addEventListener("submit", event => {
    if (event.target && event.target.tagName === "FORM") void send("form_submit");
  }, true);
  document.addEventListener("visibilitychange", () => {
    if (active && document.visibilityState === "visible") void send("heartbeat");
  });
  window.addEventListener("storage", event => {
    if (event.key === consentKey && event.newValue === "rejected") stop();
  });
  const consent = store(localStorage, consentKey);
  if (consent === "accepted") start();
  else if (consent !== "rejected") window.setTimeout(showPreferences, 650);
})();