import { createSnapshot } from "../_lib/snapshot.js";

export default {
  async fetch(request) {
    if (request.method !== "GET" && request.method !== "POST") {
      return new Response("Method not allowed.", { status: 405 });
    }
    const secret = process.env.CRON_SECRET || "";
    const authorization = request.headers.get("authorization") || "";
    if (!secret || authorization !== "Bearer " + secret) {
      return new Response("Unauthorized.", { status: 401 });
    }
    try {
      const snapshot = await createSnapshot("time-machine", false);
      return Response.json({ ok: true, snapshot }, {
        headers: { "Cache-Control": "no-store" }
      });
    } catch (error) {
      console.error("VisionHR scheduled Time Machine snapshot failed:", error?.message || "unknown error");
      return Response.json({ ok: false, error: "Scheduled snapshot failed." }, { status: 503 });
    }
  }
};
