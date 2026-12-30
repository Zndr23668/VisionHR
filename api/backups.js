import { authenticateVisionHrRequest, jsonReply } from "./_lib/auth.js";
import { createSnapshot, listSnapshots, snapshotDownloadUrl } from "./_lib/snapshot.js";

function isSuperadmin(auth) {
  return auth.actor?.profile?.role === "superadmin";
}

export default {
  async fetch(request) {
    if (!["GET", "POST"].includes(request.method)) {
      return jsonReply(405, { ok: false, error: "Method not allowed." });
    }
    try {
      const auth = await authenticateVisionHrRequest(request);
      if (!auth.actor) return auth.response;
      if (!isSuperadmin(auth)) {
        return jsonReply(403, { ok: false, error: "Website backups are available to the superadmin only." });
      }

      if (request.method === "POST") {
        const backup = await createSnapshot("manual", true);
        return jsonReply(201, { ok: true, backup });
      }

      const snapshots = await listSnapshots("website-backups/manual/");
      const backups = await Promise.all(snapshots.map(async item => ({
        ...item,
        download_url: await snapshotDownloadUrl(item.key, 900)
      })));
      return jsonReply(200, { ok: true, backups });
    } catch (error) {
      console.error("VisionHR backup API error:", error?.message || "unknown error");
      return jsonReply(503, { ok: false, error: error?.message || "The backup could not be completed." });
    }
  }
};
