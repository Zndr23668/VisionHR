import { readB2Json } from "./_lib/b2.js";

const INDEX_PREFIX = "website-editor/pages/";
const REVISION_PREFIX = "website-editor/revisions/";
const ALLOWED_SLUGS = new Set([
  "our-services","startup-hr-consulting","ai-integration","accounting-tax-help","service-plus",
  "about","about-us","our-team","news","2026-form-i-9-changes-for-employers",
  "new-york-employers-must-document-receipt-of-sexual-harassment-policies",
  "new-yorks-new-personnel-records-law-what-employers-need-to-know",
  "new-yorks-trapped-at-work-act",
  "top-5-pregnancy-accommodation-pitfalls-retailers-need-to-avoid-in-2026"
]);
const reply = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store, max-age=0" }
});
export default {
  async fetch(request) {
    if (request.method !== "GET") return reply(405, { ok: false, error: "Method not allowed." });
    try {
      const url = new URL(request.url);
      const slug = url.searchParams.get("slug") || "";
      if (!ALLOWED_SLUGS.has(slug)) return reply(404, { ok: false, error: "Page not found." });
      const index = await readB2Json(INDEX_PREFIX + slug + ".json");
      if (!index?.live_revision) return reply(200, { ok: true, published: false });
      const revision = await readB2Json(REVISION_PREFIX + slug + "/" + index.live_revision + ".json");
      if (!revision?.html) return reply(200, { ok: true, published: false });
      return reply(200, {
        ok: true,
        published: true,
        slug,
        revision_id: revision.id,
        version: revision.version,
        title: revision.title,
        html_title: revision.html_title,
        meta_description: revision.meta_description,
        html: revision.html,
        updated_at: index.live_updated_at || revision.created_at
      });
    } catch (error) {
      console.error("VisionHR public page content error:", error?.message || "unknown error");
      return reply(503, { ok: false, published: false, error: "Published page content is temporarily unavailable." });
    }
  }
};