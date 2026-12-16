import { randomUUID } from "node:crypto";
import { authenticateVisionHrRequest, jsonReply, isMediaManager } from "./_lib/auth.js";
import {
  createB2DownloadUrl,
  createB2UploadUrl,
  deleteB2Object,
  headB2Object,
  listB2Json,
  readB2Json,
  writeB2Json
} from "./_lib/b2.js";

const META_PREFIX = "website-media/metadata/";
const FILE_PREFIX = "website-media/files/";
const MAX_FILE_BYTES = 500 * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set([
  "jpg", "jpeg", "png", "webp", "gif", "avif",
  "mp4", "webm", "mov",
  "pdf", "txt", "csv", "md",
  "doc", "docx", "xls", "xlsx", "ppt", "pptx"
]);
const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg", "image/png", "image/webp", "image/gif", "image/avif",
  "video/mp4", "video/webm", "video/quicktime",
  "application/pdf", "text/plain", "text/csv", "text/markdown",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/octet-stream"
]);

function safeFilename(value) {
  const base = String(value || "file").split(/[\\/]/).pop();
  return base.normalize("NFKD").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-140) || "file";
}

function allowedUpload(filename, mimeType, sizeBytes) {
  const extension = filename.includes(".") ? filename.split(".").pop().toLowerCase() : "";
  if (!ALLOWED_EXTENSIONS.has(extension)) return "This file format is not allowed in the website media library.";
  if (!ALLOWED_MIME_TYPES.has(mimeType)) return "This file type is not allowed in the website media library.";
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > MAX_FILE_BYTES) {
    return "Files must be smaller than 500 MB.";
  }
  return "";
}

export default {
  async fetch(request) {
    if (!["GET", "POST", "DELETE"].includes(request.method)) {
      return jsonReply(405, { ok: false, error: "Method not allowed." });
    }

    try {
      const auth = await authenticateVisionHrRequest(request);
      if (!auth.actor) return auth.response;
      const actor = auth.actor;
      if (!isMediaManager(actor.profile.role)) {
        return jsonReply(403, { ok: false, error: "Administrator, maintainer or editor access is required for the media library." });
      }
      const url = new URL(request.url);

      if (request.method === "GET") {
        const assets = await listB2Json(META_PREFIX);
        assets.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
        if (url.searchParams.get("summary") === "1") {
          return jsonReply(200, { ok: true, count: assets.length });
        }
        const withPreview = await Promise.all(assets.map(async asset => {
          const { _object_key, ...metadata } = asset;
          return {
            ...metadata,
            preview_url: await createB2DownloadUrl(metadata.object_path, 3600)
          };
        }));
        return jsonReply(200, { ok: true, assets: withPreview });
      }

      if (request.method === "POST") {
        const body = await request.json();
        const action = String(body.action || "");

        if (action === "prepare_upload") {
          const filename = safeFilename(body.filename);
          const mimeType = String(body.mime_type || "application/octet-stream").toLowerCase();
          const sizeBytes = Number(body.size_bytes);
          const validation = allowedUpload(filename, mimeType, sizeBytes);
          if (validation) return jsonReply(400, { ok: false, error: validation });

          const id = randomUUID();
          const key = FILE_PREFIX + actor.user.id + "/" + id + "-" + filename;
          const uploadUrl = await createB2UploadUrl(key, mimeType, 600);
          return jsonReply(200, {
            ok: true,
            id,
            key,
            upload_url: uploadUrl,
            upload_headers: { "Content-Type": mimeType },
            expires_in: 600
          });
        }

        if (action === "complete_upload") {
          const id = String(body.id || "");
          const key = String(body.key || "");
          const filename = safeFilename(body.filename);
          const mimeType = String(body.mime_type || "application/octet-stream").toLowerCase();
          const sizeBytes = Number(body.size_bytes);
          const altText = String(body.alt_text || "").trim().slice(0, 1000);
          if (!/^[0-9a-f-]{36}$/i.test(id) ||
              !key.startsWith(FILE_PREFIX + actor.user.id + "/") ||
              key.includes("..")) {
            return jsonReply(400, { ok: false, error: "The upload reference is invalid." });
          }
          const validation = allowedUpload(filename, mimeType, sizeBytes);
          if (validation) return jsonReply(400, { ok: false, error: validation });

          const uploaded = await headB2Object(key);
          if (Number(uploaded.ContentLength) !== sizeBytes) {
            return jsonReply(400, { ok: false, error: "The uploaded file size did not match the selected file." });
          }
          if (uploaded.ContentType && uploaded.ContentType !== mimeType) {
            return jsonReply(400, { ok: false, error: "The uploaded file type did not match the selected file." });
          }

          const now = new Date().toISOString();
          const metadata = {
            id,
            bucket_id: process.env.B2_MEDIA_BUCKET,
            object_path: key,
            filename,
            mime_type: mimeType,
            size_bytes: sizeBytes,
            alt_text: altText,
            uploaded_by: actor.user.id,
            created_at: now
          };
          await writeB2Json(META_PREFIX + id + ".json", metadata);
          return jsonReply(201, {
            ok: true,
            asset: {
              ...metadata,
              preview_url: await createB2DownloadUrl(key, 3600)
            }
          });
        }

        return jsonReply(400, { ok: false, error: "Unknown media action." });
      }

      const id = url.searchParams.get("id") || "";
      if (!/^[0-9a-f-]{36}$/i.test(id)) {
        return jsonReply(400, { ok: false, error: "A valid media ID is required." });
      }
      const metaKey = META_PREFIX + id + ".json";
      const metadata = await readB2Json(metaKey);
      if (!metadata) return jsonReply(404, { ok: false, error: "Media asset not found." });
      // Keep the binary object in B2 so a Time Machine restore can relink it.
      // Removing the metadata hides it from the active media library without destroying the file.
      await deleteB2Object(metaKey);
      return jsonReply(200, { ok: true, id });
    } catch (error) {
      console.error("VisionHR B2 media API error:", error?.message || "unknown error");
      return jsonReply(503, { ok: false, error: "Backblaze B2 media storage could not complete the request. Check the server configuration and Vercel logs." });
    }
  }
};
