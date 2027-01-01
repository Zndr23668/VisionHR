import { authenticateVisionHrRequest, jsonReply } from "./_lib/auth.js";
import {
  createSnapshot,
  listSnapshots,
  readSnapshot,
  restoreSnapshotData
} from "./_lib/snapshot.js";

export default {
  async fetch(request) {
    if (!["GET", "POST"].includes(request.method)) {
      return jsonReply(405, { ok: false, error: "Method not allowed." });
    }
    try {
      const auth = await authenticateVisionHrRequest(request);
      if (!auth.actor) return auth.response;
      if (auth.actor.profile.role !== "superadmin") {
        return jsonReply(403, { ok: false, error: "Time Machine is available to the superadmin only." });
      }

      if (request.method === "GET") {
        const snapshots = await listSnapshots("website-backups/time-machine/", true);
        return jsonReply(200, { ok: true, snapshots });
      }

      const body = await request.json();
      if (body.action === "create_snapshot") {
        const snapshot = await createSnapshot("time-machine", false);
        return jsonReply(201, { ok: true, snapshot });
      }
      if (body.action !== "restore" || body.confirmation !== "RESTORE") {
        return jsonReply(400, {
          ok: false,
          error: "To restore, confirm the action by sending confirmation: RESTORE."
        });
      }
      const key = String(body.snapshot_key || "");
      if (!key.startsWith("website-backups/time-machine/") || !key.endsWith(".json.gz")) {
        return jsonReply(400, { ok: false, error: "Select a valid Time Machine snapshot." });
      }

      const safety = await createSnapshot("time-machine", false);
      const snapshot = await readSnapshot(key);
      const restored = await restoreSnapshotData(snapshot);
      return jsonReply(200, {
        ok: true,
        safety_snapshot: safety,
        restored,
        app_version: snapshot.application || null
      });
    } catch (error) {
      console.error("VisionHR Time Machine error:", error?.message || "unknown error");
      return jsonReply(503, { ok: false, error: error?.message || "The restore could not be completed." });
    }
  }
};
