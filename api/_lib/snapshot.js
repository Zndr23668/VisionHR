import { randomUUID } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import {
  copyB2Object,
  listB2Json,
  listB2Objects,
  writeB2Buffer,
  createB2DownloadUrl,
  readB2Buffer
} from "./b2.js";

function supabaseSettings() {
  const url = String(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "");
  if (!url || !key) throw new Error("Server-side Supabase configuration is missing.");
  return { url, key };
}

async function supabaseRequest(path, method = "GET", payload, prefer) {
  const { url, key } = supabaseSettings();
  const headers = { apikey: key, "Content-Type": "application/json" };
  if (key.startsWith("eyJ")) headers.Authorization = "Bearer " + key;
  if (prefer) headers.Prefer = prefer;
  const response = await fetch(url + path, {
    method,
    headers,
    body: payload === undefined ? undefined : JSON.stringify(payload),
    cache: "no-store"
  });
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch {}
  if (!response.ok) {
    throw new Error(data?.message || data?.hint || "Supabase backup query failed.");
  }
  return data;
}

async function selectTable(table, query) {
  const suffix = query || "?select=*&limit=10000";
  return await supabaseRequest("/rest/v1/" + table + suffix);
}

async function collectData() {
  const [users, settings, integrations, activity, content, media, mediaObjects] = await Promise.all([
    selectTable("admin_users", "?select=id,email,full_name,role,status,must_change_password,created_at,updated_at&limit=10000"),
    selectTable("admin_settings"),
    selectTable("site_integrations"),
    selectTable("admin_audit_log", "?select=id,actor_id,actor_email,action,entity_type,entity_id,details,created_at&order=created_at.desc&limit=500"),
    listB2Json("website-content/records/"),
    listB2Json("website-media/metadata/"),
    listB2Objects("website-media/files/")
  ]);

  return {
    supabase: {
      admin_users: users || [],
      admin_settings: settings || [],
      site_integrations: integrations || [],
      recent_activity: activity || []
    },
    b2: {
      content_records: (content || []).map(({ _object_key, ...item }) => item),
      media_metadata: (media || []).map(({ _object_key, ...item }) => item),
      media_objects: mediaObjects
    }
  };
}

export async function createSnapshot(kind = "time-machine", includeMediaCopies = false) {
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  const datePath = createdAt.slice(0, 10);
  const data = await collectData();
  const mediaCopies = [];

  if (includeMediaCopies) {
    for (const item of data.b2.media_objects) {
      const suffix = item.key.replace(/^website-media\/files\//, "");
      const destinationKey = "website-backups/manual/" + id + "/media/" + suffix;
      await copyB2Object(item.key, destinationKey);
      mediaCopies.push({
        original_key: item.key,
        backup_key: destinationKey,
        size: item.size
      });
    }
  }

  const snapshot = {
    schema_version: 1,
    id,
    kind,
    created_at: createdAt,
    application: {
      name: "VisionHR",
      git_commit: process.env.VERCEL_GIT_COMMIT_SHA || null,
      git_branch: process.env.VERCEL_GIT_COMMIT_REF || null,
      deployment_url: process.env.VERCEL_URL ? "https://" + process.env.VERCEL_URL : null,
      included_areas: ["public website", "admin console", "client portal", "CRM entry point"]
    },
    ...data,
    backup: {
      includes_media_binary_copies: includeMediaCopies,
      media_copies: mediaCopies
    }
  };

  const key = "website-backups/" + kind + "/" + datePath + "/" + id + ".json.gz";
  const compressed = gzipSync(Buffer.from(JSON.stringify(snapshot)), { level: 6 });
  await writeB2Buffer(
    key,
    compressed,
    "application/gzip"
  );

  return {
    id,
    key,
    created_at: createdAt,
    kind,
    size_bytes: compressed.byteLength,
    content_count: snapshot.b2.content_records.length,
    media_count: snapshot.b2.media_metadata.length,
    media_file_count: snapshot.b2.media_objects.length,
    copied_media_count: mediaCopies.length,
    app: snapshot.application
  };
}

export async function listSnapshots(prefix, includeDetails = false) {
  const objects = await listB2Objects(prefix);
  const snapshots = objects
    .filter(item => item.key.endsWith(".json.gz"))
    .sort((a, b) => String(b.last_modified || "").localeCompare(String(a.last_modified || "")))
    .slice(0, 90);
  return await Promise.all(snapshots.map(async item => {
    const result = {
      key: item.key,
      size_bytes: item.size,
      created_at: item.last_modified
    };
    if (includeDetails) {
      try {
        const raw = gunzipSync(await readB2Buffer(item.key)).toString("utf8");
        const saved = JSON.parse(raw);
        result.application = saved.application || null;
        result.content_count = saved.b2?.content_records?.length || 0;
        result.media_count = saved.b2?.media_metadata?.length || 0;
      } catch {
        result.details_unavailable = true;
      }
    }
    return result;
  }));
}

export async function snapshotDownloadUrl(key, expiresIn = 900) {
  if (!key.startsWith("website-backups/") || !key.endsWith(".json.gz")) {
    throw new Error("Invalid backup reference.");
  }
  return createB2DownloadUrl(key, expiresIn);
}

export async function readSnapshot(key) {
  if (!key.startsWith("website-backups/time-machine/") || !key.endsWith(".json.gz")) {
    throw new Error("Only Time Machine snapshots can be restored.");
  }
  const compressed = await readB2Buffer(key);
  return JSON.parse(gunzipSync(compressed).toString("utf8"));
}

export async function restoreSnapshotData(snapshot) {
  const { url, key } = supabaseSettings();
  const headers = { apikey: key, "Content-Type": "application/json" };
  if (key.startsWith("eyJ")) headers.Authorization = "Bearer " + key;

  async function request(path, method, body, prefer) {
    const response = await fetch(url + path, {
      method,
      headers: { ...headers, ...(prefer ? { Prefer: prefer } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store"
    });
    const raw = await response.text();
    let data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch {}
    if (!response.ok) throw new Error(data?.message || "Snapshot restore failed in Supabase.");
    return data;
  }

  const currentContent = await listB2Objects("website-content/records/");
  const savedContent = snapshot.b2?.content_records || [];
  const savedContentIds = new Set(savedContent.map(item => item.id));
  for (const item of currentContent) {
    const id = item.key.split("/").pop().replace(/\.json$/, "");
    if (!savedContentIds.has(id)) {
      const { deleteB2Object } = await import("./b2.js");
      await deleteB2Object(item.key);
    }
  }
  for (const item of savedContent) {
    await writeB2Buffer(
      "website-content/records/" + item.id + ".json",
      Buffer.from(JSON.stringify(item)),
      "application/json; charset=utf-8"
    );
  }

  const currentMetadata = await listB2Objects("website-media/metadata/");
  const savedMedia = snapshot.b2?.media_metadata || [];
  const savedMediaIds = new Set(savedMedia.map(item => item.id));
  for (const item of currentMetadata) {
    const id = item.key.split("/").pop().replace(/\.json$/, "");
    if (!savedMediaIds.has(id)) {
      const { deleteB2Object } = await import("./b2.js");
      await deleteB2Object(item.key);
    }
  }
  for (const item of savedMedia) {
    await writeB2Buffer(
      "website-media/metadata/" + item.id + ".json",
      Buffer.from(JSON.stringify(item)),
      "application/json; charset=utf-8"
    );
  }

  for (const item of snapshot.supabase?.admin_settings || []) {
    await request("/rest/v1/admin_settings?on_conflict=key", "POST", item, "resolution=merge-duplicates,return=minimal");
  }
  for (const item of snapshot.supabase?.site_integrations || []) {
    await request("/rest/v1/site_integrations?on_conflict=provider", "POST", item, "resolution=merge-duplicates,return=minimal");
  }

  return {
    restored_content: savedContent.length,
    restored_media_metadata: savedMedia.length,
    restored_settings: (snapshot.supabase?.admin_settings || []).length,
    restored_integrations: (snapshot.supabase?.site_integrations || []).length,
    note: "User credentials, account access, activity history and application code were not rolled back."
  };
}
