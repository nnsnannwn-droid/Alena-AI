export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowedOrigins = new Set([
      "https://nnsnannwn-droid.github.io",
      "https://appassets.androidplatform.net",
      "http://localhost",
      "http://127.0.0.1",
      "null"
    ]);
    const cors = {
      ...(allowedOrigins.has(origin) ? { "Access-Control-Allow-Origin": origin } : {}),
      "Vary": "Origin",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Content-Type": "application/json; charset=utf-8"
    };
    const reply = (data, status = 200) =>
      new Response(JSON.stringify(data), { status, headers: cors });

    if (request.method === "OPTIONS") return new Response(null, { headers: cors });

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/$/, "").replace(/^\/v1(?=\/)/, "");
    if (request.method !== "POST" || !["/chat/completions", "/research"].includes(path)) {
      return reply({ error: "Use POST /v1/chat/completions or POST /research" }, 404);
    }

    if (!env.APP_TOKEN) return reply({ error: "APP_TOKEN is not configured on the server" }, 503);
    const auth = request.headers.get("Authorization") || "";
    if (auth !== "Bearer " + env.APP_TOKEN) return reply({ error: "Unauthorized" }, 401);

    const raw = await request.text();
    if (raw.length > 200000) return reply({ error: "Request is too large" }, 413);
    let body;
    try { body = JSON.parse(raw); }
    catch { return reply({ error: "Invalid JSON" }, 400); }

    if (path === "/research") {
      if (!env.TAVILY_API_KEY) return reply({ error: "Web search is not configured. Add TAVILY_API_KEY in Worker secrets." }, 503);
      const query = typeof body.query === "string" ? body.query.trim().slice(0, 500) : "";
      if (!query) return reply({ error: "query is required" }, 400);
      try {
        const response = await fetch("https://api.tavily.com/search", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": "Bearer " + env.TAVILY_API_KEY },
          body: JSON.stringify({
            query,
            search_depth: "basic",
            topic: "general",
            max_results: 6,
            include_answer: false,
            include_raw_content: false,
            safe_search: true
          })
        });
        const data = await response.json();
        if (!response.ok) return reply({ error: data.detail || data.message || "Search provider error" }, response.status);
        const results = (data.results || []).slice(0, 6).map(x => ({
          title: String(x.title || "").slice(0, 300),
          url: String(x.url || ""),
          content: String(x.content || "").slice(0, 2200),
          score: Number(x.score || 0),
          published_date: x.published_date || null
        }));
        return reply({ query, results });
      } catch {
        return reply({ error: "Could not reach web search provider" }, 502);
      }
    }

    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      return reply({ error: "messages array is required" }, 400);
    }
    const messages = body.messages.slice(-24);
    if (messages.some(m => !m || !["system", "user", "assistant"].includes(m.role) || typeof m.content !== "string")) {
      return reply({ error: "Each message must contain a supported role and text content" }, 400);
    }
    const provider = String(env.MODEL_PROVIDER || "openai-compatible").toLowerCase();

    if (!env.MODEL_API_KEY || !env.MODEL_NAME) {
      return reply({ error: "MODEL_API_KEY and MODEL_NAME must be configured" }, 503);
    }

    try {
      if (provider === "anthropic") {
        const system = messages.filter(m => m.role === "system").map(m => m.content).join("\n\n");
        const conversation = messages
          .filter(m => m.role !== "system")
          .map(m => ({ role: m.role, content: m.content }));
        if (!conversation.length) return reply({ error: "At least one user or assistant message is required" }, 400);

        const upstream = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": env.MODEL_API_KEY,
            "anthropic-version": "2023-06-01"
          },
          body: JSON.stringify({
            model: env.MODEL_NAME,
            max_tokens: 8192,
            temperature: 0.45,
            ...(system ? { system } : {}),
            messages: conversation
          })
        });
        const data = await upstream.json();
        if (!upstream.ok) {
          return reply({ error: { message: data.error?.message || "Anthropic provider error" } }, upstream.status);
        }
        const content = (data.content || []).filter(x => x.type === "text").map(x => x.text || "").join("\n");
        return reply({ choices: [{ message: { role: "assistant", content } }] });
      }

      if (provider !== "openai-compatible") {
        return reply({ error: "Unsupported MODEL_PROVIDER. Use openai-compatible or anthropic." }, 400);
      }
      if (!env.MODEL_BASE_URL) return reply({ error: "MODEL_BASE_URL is not configured" }, 503);

      const upstreamUrl = env.MODEL_BASE_URL.replace(/\/$/, "") + "/chat/completions";
      const upstream = await fetch(upstreamUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + env.MODEL_API_KEY
        },
        body: JSON.stringify({
          model: env.MODEL_NAME,
          messages,
          temperature: 0.45,
          max_tokens: 8192,
          stream: false
        })
      });
      const data = await upstream.text();
      return new Response(data, { status: upstream.status, headers: cors });
    } catch {
      return reply({ error: "Could not reach the configured model provider" }, 502);
    }
  }
};
