export default {
  async fetch(request, env) {
    const cors = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Content-Type": "application/json; charset=utf-8"
    };
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    const url = new URL(request.url);
    if (request.method !== "POST" || !url.pathname.endsWith("/chat/completions")) {
      return new Response(JSON.stringify({ error: "Use POST /v1/chat/completions" }), { status: 404, headers: cors });
    }
    if (env.APP_TOKEN) {
      const auth = request.headers.get("Authorization") || "";
      if (auth !== "Bearer " + env.APP_TOKEN) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: cors });
      }
    }
    if (!env.MODEL_API_KEY || !env.MODEL_BASE_URL || !env.MODEL_NAME) {
      return new Response(JSON.stringify({ error: "Server model is not configured" }), { status: 503, headers: cors });
    }
    let body;
    try { body = await request.json(); } catch {
      return new Response(JSON.stringify({ error: "Invalid JSON" }), { status: 400, headers: cors });
    }
    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      return new Response(JSON.stringify({ error: "messages array is required" }), { status: 400, headers: cors });
    }
    const upstream = env.MODEL_BASE_URL.replace(/\\/$/, "") + "/chat/completions";
    try {
      const response = await fetch(upstream, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + env.MODEL_API_KEY
        },
        body: JSON.stringify({
          model: env.MODEL_NAME,
          messages: body.messages.slice(-24),
          temperature: 0.7
        })
      });
      const data = await response.text();
      return new Response(data, { status: response.status, headers: cors });
    } catch {
      return new Response(JSON.stringify({ error: "Could not reach model provider" }), { status: 502, headers: cors });
    }
  }
};
