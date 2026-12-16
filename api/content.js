import { randomUUID } from "node:crypto";
import { authenticateVisionHrRequest, jsonReply, isContentManager } from "./_lib/auth.js";
import { deleteB2Object, listB2Json, readB2Json, writeB2Json } from "./_lib/b2.js";

const CONTENT_PREFIX = "website-content/records/";
const CONTENT_TYPES = new Set(["page", "blog", "vlog", "social_post"]);
const CONTENT_STATUSES = new Set(["draft", "scheduled", "published", "archived"]);

function cleanText(value, max = 20000) {
  return String(value ?? "").trim().slice(0, max);
}

function canEdit(actor, record) {
  if (isContentManager(actor.profile.role)) return true;
  return actor.profile.role === "author" && record?.created_by === actor.user.id;
}

function normalizeContent(input, actor, existing = null) {
  const contentType = String(input.content_type || existing?.content_type || "");
  const title = cleanText(input.title ?? existing?.title, 240);
  const slug = cleanText(input.slug ?? existing?.slug, 160)
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const status = String(input.status || existing?.status || "draft");
  const scheduled = input.scheduled_at === undefined ? existing?.scheduled_at : input.scheduled_at;
  const scheduledAt = scheduled ? new Date(scheduled) : null;
  const now = new Date().toISOString();

  if (!CONTENT_TYPES.has(contentType)) throw new Error("Select a valid content type.");
  if (!title || !slug) throw new Error("A title and valid slug are required.");
  if (!CONTENT_STATUSES.has(status)) throw new Error("Select a valid content status.");
  if (scheduledAt && Number.isNaN(scheduledAt.getTime())) throw new Error("The scheduled date is invalid.");

  const platforms = Array.isArray(input.platforms)
    ? input.platforms.map(value => cleanText(value, 60)).filter(Boolean).slice(0, 20)
    : (existing?.platforms || []);

  const body = input.body === undefined ? (existing?.body || {}) :
    (input.body && typeof input.body === "object" && !Array.isArray(input.body)
      ? input.body : { markdown: cleanText(input.body, 1000000) });

  return {
    id: existing?.id || randomUUID(),
    content_type: contentType,
    title,
    slug,
    excerpt: cleanText(input.excerpt ?? existing?.excerpt, 2000),
    body,
    cover_image_url: cleanText(input.cover_image_url ?? existing?.cover_image_url, 2000),
    external_url: cleanText(input.external_url ?? existing?.external_url, 2000),
    platforms,
    status,
    scheduled_at: scheduledAt ? scheduledAt.toISOString() : null,
    published_at: status === "published" ? (existing?.published_at || now) : null,
    seo: input.seo && typeof input.seo === "object" && !Array.isArray(input.seo)
      ? input.seo : (existing?.seo || {}),
    created_by: existing?.created_by || actor.user.id,
    updated_by: actor.user.id,
    created_at: existing?.created_at || now,
    updated_at: now
  };
}

export default {
  async fetch(request) {
    if (!["GET", "POST", "PATCH", "DELETE"].includes(request.method)) {
      return jsonReply(405, { ok: false, error: "Method not allowed." });
    }

    try {
      const auth = await authenticateVisionHrRequest(request);
      if (!auth.actor) return auth.response;
      const actor = auth.actor;
      const url = new URL(request.url);

      if (request.method === "GET") {
        const type = url.searchParams.get("type");
        if (type && !CONTENT_TYPES.has(type)) {
          return jsonReply(400, { ok: false, error: "Unknown content type." });
        }
        const records = await listB2Json(CONTENT_PREFIX);
        const visible = records.filter(record =>
          (!type || record.content_type === type) &&
          (isContentManager(actor.profile.role) || (actor.profile.role === "author" && record.created_by === actor.user.id))
        );
        visible.sort((a, b) => new Date(b.updated_at || 0) - new Date(a.updated_at || 0));
        if (url.searchParams.get("summary") === "1") {
          return jsonReply(200, { ok: true, count: visible.length });
        }
        return jsonReply(200, { ok: true, content: visible.map(({ _object_key, ...record }) => record) });
      }

      if (!isContentManager(actor.profile.role) && actor.profile.role !== "author") {
        return jsonReply(403, { ok: false, error: "You do not have permission to manage website content." });
      }

      if (request.method === "POST") {
        const input = await request.json();
        const record = normalizeContent(input, actor);
        const key = CONTENT_PREFIX + record.id + ".json";
        await writeB2Json(key, record);
        return jsonReply(201, { ok: true, content: record });
      }

      const id = url.searchParams.get("id") || "";
      if (!/^[0-9a-f-]{36}$/i.test(id)) {
        return jsonReply(400, { ok: false, error: "A valid content ID is required." });
      }
      const key = CONTENT_PREFIX + id + ".json";
      const existing = await readB2Json(key);
      if (!existing) return jsonReply(404, { ok: false, error: "Content record not found." });
      if (!canEdit(actor, existing)) {
        return jsonReply(403, { ok: false, error: "You cannot change this content record." });
      }

      if (request.method === "DELETE") {
        await deleteB2Object(key);
        return jsonReply(200, { ok: true, id });
      }

      const input = await request.json();
      const record = normalizeContent({ ...input, content_type: existing.content_type }, actor, existing);
      await writeB2Json(key, record);
      return jsonReply(200, { ok: true, content: record });
    } catch (error) {
      console.error("VisionHR B2 content API error:", error?.message || "unknown error");
      const message = error?.message || "Content could not be saved to Backblaze B2.";
      const status = /required|valid|unknown|select/i.test(message) ? 400 : 503;
      return jsonReply(status, { ok: false, error: message });
    }
  }
};
