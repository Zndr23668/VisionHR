import { randomUUID } from "node:crypto";
import { authenticateVisionHrRequest, jsonReply, isContentManager } from "./_lib/auth.js";
import { readB2Json, writeB2Json } from "./_lib/b2.js";

const INDEX_PREFIX = "website-editor/pages/";
const ORIGINAL_PREFIX = "website-editor/originals/";
const DRAFT_PREFIX = "website-editor/drafts/";
const REVISION_PREFIX = "website-editor/revisions/";
const MAX_HTML_LENGTH = 900000;
const PAGES = [
  { slug: "our-services", category: "Services", title: "Our Services", path: "/our-services/", selectorClass: "post_content" },
  { slug: "startup-hr-consulting", category: "Services", title: "Startup & HR Consulting", path: "/startup-hr-consulting/", selectorClass: "post_content" },
  { slug: "ai-integration", category: "Services", title: "AI Integration", path: "/ai-integration/", selectorClass: "post_content" },
  { slug: "accounting-tax-help", category: "Services", title: "Accounting & Tax Help", path: "/accounting-tax-help/", selectorClass: "post_content" },
  { slug: "service-plus", category: "Services", title: "Service Plus", path: "/service-plus/", selectorClass: "post_content" },
  { slug: "about", category: "About", title: "About", path: "/about/", selectorClass: "post_content" },
  { slug: "about-us", category: "About", title: "About Us", path: "/about-us/", selectorClass: "post_content" },
  { slug: "our-team", category: "About", title: "Our Team", path: "/our-team/", selectorClass: "post_content" },
  { slug: "news", category: "News", title: "News", path: "/news/", selectorClass: "posts_container" },
  { slug: "2026-form-i-9-changes-for-employers", category: "News", title: "2026 Form I-9 Changes for Employers", path: "/2026-form-i-9-changes-for-employers/", selectorClass: "post_content" },
  { slug: "new-york-employers-must-document-receipt-of-sexual-harassment-policies", category: "News", title: "New York Employers Must Document Receipt of Sexual Harassment Policies", path: "/new-york-employers-must-document-receipt-of-sexual-harassment-policies/", selectorClass: "post_content" },
  { slug: "new-yorks-new-personnel-records-law-what-employers-need-to-know", category: "News", title: "New York's New Personnel Records Law", path: "/new-yorks-new-personnel-records-law-what-employers-need-to-know/", selectorClass: "post_content" },
  { slug: "new-yorks-trapped-at-work-act", category: "News", title: "New York's Trapped at Work Act", path: "/new-yorks-trapped-at-work-act/", selectorClass: "post_content" },
  { slug: "top-5-pregnancy-accommodation-pitfalls-retailers-need-to-avoid-in-2026", category: "News", title: "Top 5 Pregnancy Accommodation Pitfalls Retailers Need to Avoid in 2026", path: "/top-5-pregnancy-accommodation-pitfalls-retailers-need-to-avoid-in-2026/", selectorClass: "post_content" }
];

function slugPage(value) {
  const slug = String(value || "");
  return PAGES.find(page => page.slug === slug) || null;
}
function indexKey(slug) { return INDEX_PREFIX + slug + ".json"; }
function draftKey(slug) { return DRAFT_PREFIX + slug + ".json"; }
function revisionKey(slug, id) { return REVISION_PREFIX + slug + "/" + id + ".json"; }
function cleanText(value, max) { return String(value ?? "").trim().slice(0, max || 500); }
const SAFE_EMBED_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
  "player.vimeo.com"
]);

function decodeHtmlEntities(value) {
  return String(value ?? "")
    .replace(/&colon;/gi, ":")
    .replace(/&tab;/gi, "\\t")
    .replace(/&newline;/gi, "\\n")
    .replace(/&#(?:x([0-9a-f]{1,6})|([0-9]{1,7}));?/gi, (match, hex, decimal) => {
      const code = Number.parseInt(hex || decimal, hex ? 16 : 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    });
}

function normalizedUrl(value) {
  return decodeHtmlEntities(value)
    .replace(/[\\u0000-\\u0020\\u007f-\\u00a0]+/g, "")
    .toLowerCase();
}

function isUnsafeUrl(value) {
  return /^(?:javascript|vbscript|data):/.test(normalizedUrl(value));
}

function isSafeEmbeddedFrame(tag) {
  const src = decodeHtmlEntities(getAttribute(tag, "src")).trim();
  if (!src || isUnsafeUrl(src)) return false;
  try {
    const parsed = new URL(src);
    return parsed.protocol === "https:" && SAFE_EMBED_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function sanitizeHtml(value) {
  let html = String(value ?? "").slice(0, MAX_HTML_LENGTH);
  html = html
    .replace(/<!--[\\s\\S]*?-->/g, "")
    .replace(/<script\\b[^>]*>[\\s\\S]*?<\\/script\\s*>/gi, "")
    .replace(/<(?:object|applet)\\b[^>]*>[\\s\\S]*?<\\/(?:object|applet)\\s*>/gi, "")
    .replace(/<(?:embed|frame|frameset|base|meta|link)\\b[^>]*\\/?>/gi, "")
    .replace(/<iframe\\b[^>]*>[\\s\\S]*?<\\/iframe\\s*>/gi, block => {
      const openingTag = (block.match(/^<iframe\\b[^>]*>/i) || [])[0] || "";
      return openingTag && isSafeEmbeddedFrame(openingTag) ? block : "";
    })
    .replace(/<iframe\\b[^>]*\\/?>/gi, tag => isSafeEmbeddedFrame(tag) ? tag : "")
    .replace(/\\s+srcdoc\\s*=\\s*("[^"]*"|'[^']*'|[^\\s>]+)/gi, "")
    .replace(/\\s+on[a-z][a-z0-9_-]*\\s*=\\s*("[^"]*"|'[^']*'|[^\\s>]+)/gi, "")
    .replace(/(\\s+)(href|src|xlink:href|action|formaction|poster|cite|background)\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))/gi,
      (attribute, spacing, name, doubleQuoted, singleQuoted, unquoted) => {
        const rawUrl = doubleQuoted ?? singleQuoted ?? unquoted ?? "";
        return isUnsafeUrl(rawUrl) ? spacing + name + "=\"#\"" : attribute;
      })
    .replace(/(\\s+)srcset\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))/gi,
      (attribute, spacing, doubleQuoted, singleQuoted, unquoted) => {
        const rawSet = doubleQuoted ?? singleQuoted ?? unquoted ?? "";
        return /(?:javascript|vbscript|data):/i.test(normalizedUrl(rawSet)) ? "" : attribute;
      })
    .replace(/(\\s+)style\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))/gi,
      (attribute, spacing, doubleQuoted, singleQuoted, unquoted) => {
        const css = decodeHtmlEntities(doubleQuoted ?? singleQuoted ?? unquoted ?? "")
          .replace(/[\\u0000-\\u001f]+/g, " ")
          .toLowerCase();
        const unsafeCss = /(?:expression\\s*\\(|javascript\\s*:|vbscript\\s*:|-moz-binding\\s*:|behavior\\s*:|@import\\b|url\\(\\s*["']?\\s*data:)/i.test(css);
        return unsafeCss ? "" : attribute;
      });
  return html;
}
function getAttribute(tag, name) {
  const match = tag.match(new RegExp("\\b" + name + "\\s*=\\s*([\"'])(.*?)\\1", "i"));
  return match ? match[2] : "";
}
function extractElementHtml(source, className) {
  const openingTags = /<([a-z][a-z0-9]*)\b[^>]*>/gi;
  let opening;
  while ((opening = openingTags.exec(source))) {
    const tagName = opening[1].toLowerCase();
    const classes = getAttribute(opening[0], "class").split(/\s+/);
    if (!classes.includes(className) || /^(img|input|br|hr|meta|link|source|wbr)$/.test(tagName)) continue;
    const start = openingTags.lastIndex;
    const matcher = new RegExp("<\\/?"+tagName+"\\b[^>]*>", "gi");
    matcher.lastIndex = start;
    let depth = 1;
    let token;
    while ((token = matcher.exec(source))) {
      if (/^<\//.test(token[0])) depth -= 1;
      else if (!/\/\s*>$/.test(token[0])) depth += 1;
      if (depth === 0) return source.slice(start, token.index);
    }
  }
  return "";
}
function parseStylesheets(source, origin) {
  const links = [];
  const tags = source.match(/<link\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const rel = getAttribute(tag, "rel").toLowerCase().split(/\s+/);
    const href = getAttribute(tag, "href");
    if (!rel.includes("stylesheet") || !href || /^javascript:|^data:/i.test(href)) continue;
    try {
      const url = new URL(href, origin).toString();
      if (!links.includes(url)) links.push(url);
    } catch {}
  }
  return links.slice(0, 48);
}
async function loadOriginalPage(request, page) {
  const origin = new URL(request.url).origin;
  const response = await fetch(new URL(page.path, origin), {
    headers: { Accept: "text/html" },
    cache: "no-store"
  });
  if (!response.ok) throw new Error("The current website page could not be loaded (" + response.status + ").");
  const source = await response.text();
  const html = extractElementHtml(source, page.selectorClass);
  if (!html || html.length < 20) throw new Error("The page content area could not be located. No changes have been made.");
  const titleMatch = source.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const bodyMatch = source.match(/<body\b[^>]*>/i);
  const descriptionTag = (source.match(/<meta\b[^>]*name\s*=\s*["']description["'][^>]*>/i) || [])[0] || "";
  return {
    html: sanitizeHtml(html),
    html_title: titleMatch ? titleMatch[1].replace(/<[^>]*>/g, "").trim() : page.title,
    meta_description: getAttribute(descriptionTag, "content"),
    body_class: getAttribute(bodyMatch ? bodyMatch[0] : "", "class"),
    stylesheets: parseStylesheets(source, origin),
    selector_class: page.selectorClass,
    source_path: page.path,
    captured_at: new Date().toISOString()
  };
}
async function loadIndex(slug) {
  return await readB2Json(indexKey(slug)) || {
    slug,
    history: [],
    latest_draft_revision: null,
    live_revision: null,
    version_count: 0,
    updated_at: null,
    live_updated_at: null
  };
}
async function loadOriginal(request, page, index) {
  let original = await readB2Json(ORIGINAL_PREFIX + page.slug + ".json");
  if (original) return original;
  original = await loadOriginalPage(request, page);
  await writeB2Json(ORIGINAL_PREFIX + page.slug + ".json", original);
  index.source_path = original.source_path;
  index.selector_class = original.selector_class;
  index.body_class = original.body_class;
  index.stylesheets = original.stylesheets;
  index.original_html_title = original.html_title;
  index.original_meta_description = original.meta_description;
  index.original_captured_at = original.captured_at;
  await writeB2Json(indexKey(page.slug), index);
  return original;
}
function revisionSummary(revision) {
  return {
    revision_id: revision.id,
    version: revision.version,
    title: revision.title,
    created_at: revision.created_at,
    created_by: revision.created_by,
    created_by_name: revision.created_by_name,
    restored_from: revision.restored_from || null
  };
}
async function audit(actor, action, page, details) {
  try {
    const base = String(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
    const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
    if (!base || !key) return;
    await fetch(base + "/rest/v1/admin_audit_log", {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({
        actor_id: actor.user.id,
        actor_email: actor.user.email || actor.profile.email,
        action,
        entity_type: "website_page",
        entity_id: page.slug,
        details: { ...(details || {}), source_app: "admin" }
      })
    });
  } catch (error) {
    console.warn("Website editor audit could not be recorded:", error?.message || "unknown error");
  }
}
async function createRevision(actor, page, index, payload, restoredFrom) {
  const rawHtml = String(payload.html || "");
  if (!rawHtml || rawHtml.length < 20) throw new Error("The page content is empty. Add content before saving a version.");
  if (rawHtml.length > MAX_HTML_LENGTH) throw new Error("This page is too large to save. Reduce the content and try again.");
  const html = sanitizeHtml(rawHtml);
  const id = randomUUID();
  const version = Number(index.version_count || 0) + 1;
  const now = new Date().toISOString();
  const revision = {
    id,
    slug: page.slug,
    version,
    title: cleanText(payload.title || page.title, 240),
    html_title: cleanText(payload.html_title || index.original_html_title || page.title, 240),
    meta_description: cleanText(payload.meta_description || "", 1000),
    html,
    created_at: now,
    created_by: actor.user.id,
    created_by_name: cleanText(actor.user.user_metadata?.full_name || actor.profile.full_name || actor.user.email, 160),
    restored_from: restoredFrom || null
  };
  await writeB2Json(revisionKey(page.slug, id), revision);
  index.latest_draft_revision = id;
  index.version_count = version;
  index.history = Array.isArray(index.history) ? index.history : [];
  index.history.push(revisionSummary(revision));
  if (index.history.length > 500) index.history = index.history.slice(-500);
  index.updated_at = now;
  index.updated_by = actor.user.id;
  await writeB2Json(draftKey(page.slug), {
    slug: page.slug,
    html,
    title: revision.title,
    html_title: revision.html_title,
    meta_description: revision.meta_description,
    updated_at: now,
    updated_by: actor.user.id
  });
  await writeB2Json(indexKey(page.slug), index);
  return revision;
}
export default {
  async fetch(request) {
    if (!["GET", "POST"].includes(request.method)) return jsonReply(405, { ok: false, error: "Method not allowed." });
    try {
      const auth = await authenticateVisionHrRequest(request);
      if (!auth.actor) return auth.response;
      const actor = auth.actor;
      if (!isContentManager(actor.profile.role)) return jsonReply(403, { ok: false, error: "Website page editing access is required." });
      const url = new URL(request.url);
      const slug = url.searchParams.get("slug") || "";

      if (request.method === "GET" && !slug) {
        const pages = await Promise.all(PAGES.map(async page => {
          const index = await loadIndex(page.slug);
          return {
            ...page,
            latest_draft_revision: index.latest_draft_revision || null,
            live_revision: index.live_revision || null,
            version_count: index.version_count || 0,
            updated_at: index.updated_at || null,
            live_updated_at: index.live_updated_at || null
          };
        }));
        return jsonReply(200, { ok: true, pages });
      }

      const page = slugPage(slug);
      if (!page) return jsonReply(400, { ok: false, error: "Select a supported Services, About or News page." });
      const index = await loadIndex(slug);

      if (request.method === "GET") {
        const original = await loadOriginal(request, page, index);
        const working = await readB2Json(draftKey(slug));
        let activeDraft = working || null;
        if (!activeDraft && index.latest_draft_revision) {
          activeDraft = await readB2Json(revisionKey(slug, index.latest_draft_revision));
        }
        if (!activeDraft) {
          activeDraft = {
            html: original.html,
            title: page.title,
            html_title: original.html_title || page.title,
            meta_description: original.meta_description || "",
            updated_at: original.captured_at
          };
        }
        const history = (index.history || []).slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
        return jsonReply(200, {
          ok: true,
          page,
          html: activeDraft.html,
          title: activeDraft.title || page.title,
          html_title: activeDraft.html_title || original.html_title || page.title,
          meta_description: activeDraft.meta_description || original.meta_description || "",
          stylesheets: index.stylesheets || original.stylesheets || [],
          body_class: index.body_class || original.body_class || "",
          selector_class: index.selector_class || original.selector_class || page.selectorClass,
          latest_draft_revision: index.latest_draft_revision || null,
          live_revision: index.live_revision || null,
          live_updated_at: index.live_updated_at || null,
          working_draft_updated_at: working?.updated_at || null,
          history
        });
      }

      const body = await request.json();
      const action = String(body.action || "");
      if (action === "autosave") {
        const rawHtml = String(body.html || "");
        if (!rawHtml || rawHtml.length < 20) return jsonReply(400, { ok: false, error: "Add some page content before saving." });
        if (rawHtml.length > MAX_HTML_LENGTH) return jsonReply(413, { ok: false, error: "The page content is too large to save." });
        const now = new Date().toISOString();
        const working = {
          slug,
          html: sanitizeHtml(rawHtml),
          title: cleanText(body.title || page.title, 240),
          html_title: cleanText(body.html_title || index.original_html_title || page.title, 240),
          meta_description: cleanText(body.meta_description || "", 1000),
          updated_at: now,
          updated_by: actor.user.id
        };
        await writeB2Json(draftKey(slug), working);
        index.updated_at = now;
        index.updated_by = actor.user.id;
        await writeB2Json(indexKey(slug), index);
        await audit(actor, "autosave_website_page", page, { title: working.title });
        return jsonReply(200, { ok: true, saved_at: now });
      }
      if (action === "save_version") {
        const revision = await createRevision(actor, page, index, body, null);
        await audit(actor, "save_website_page_revision", page, { revision_id: revision.id, version: revision.version });
        return jsonReply(201, { ok: true, revision: revisionSummary(revision), latest_draft_revision: revision.id });
      }
      if (action === "restore_version") {
        const revisionId = String(body.revision_id || "");
        if (!/^[0-9a-f-]{36}$/i.test(revisionId)) return jsonReply(400, { ok: false, error: "Select a valid saved revision." });
        const source = await readB2Json(revisionKey(slug, revisionId));
        if (!source) return jsonReply(404, { ok: false, error: "That saved revision could not be found." });
        const revision = await createRevision(actor, page, index, source, revisionId);
        await audit(actor, "restore_website_page_revision", page, { restored_from: revisionId, revision_id: revision.id });
        return jsonReply(201, { ok: true, revision: revisionSummary(revision), latest_draft_revision: revision.id });
      }
      if (action === "apply_revision") {
        if (!["superadmin", "admin", "maintainer"].includes(actor.profile.role)) {
          return jsonReply(403, { ok: false, error: "Only a superadmin, administrator or maintainer can apply website changes." });
        }
        const revisionId = String(body.revision_id || index.latest_draft_revision || "");
        if (!/^[0-9a-f-]{36}$/i.test(revisionId)) return jsonReply(400, { ok: false, error: "Save a version before applying changes." });
        const revision = await readB2Json(revisionKey(slug, revisionId));
        if (!revision) return jsonReply(404, { ok: false, error: "The selected saved revision could not be found." });
        const now = new Date().toISOString();
        index.live_revision = revisionId;
        index.live_updated_at = now;
        index.live_updated_by = actor.user.id;
        index.live_title = revision.title;
        index.live_meta_description = revision.meta_description;
        await writeB2Json(indexKey(slug), index);
        await audit(actor, "apply_website_page_revision", page, { revision_id: revisionId, version: revision.version });
        return jsonReply(200, { ok: true, applied: true, page: page.slug, revision: revisionSummary(revision), live_updated_at: now });
      }
      return jsonReply(400, { ok: false, error: "Unknown website editor action." });
    } catch (error) {
      console.error("VisionHR website editor error:", error?.message || "unknown error");
      const message = error?.message || "The website editor could not complete the request.";
      const status = /empty|select|valid|unsupported|too large|content before|supported/i.test(message) ? 400 : 503;
      return jsonReply(status, { ok: false, error: message });
    }
  }
};