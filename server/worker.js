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
    if (request.method !== "POST" || !["/chat/completions", "/research"].includes(url.pathname.replace(/\/$/, ""))) {
      return new Response(JSON.stringify({ error: "Use POST /v1/chat/completions or POST /research" }), { status: 404, headers: cors });
    }
    if (env.APP_TOKEN) {
      const auth = request.headers.get("Authorization") || "";
      if (auth !== "Bearer " + env.APP_TOKEN) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: cors });
      }
    }
    let body;
    try { body = await request.json(); } catch {
      return new Response(JSON.stringify({ error: "Invalid JSON" }), { status: 400, headers: cors });
    }

    // Web search: returns ranked excerpts and URLs; it does not claim to index the entire internet.
    if (url.pathname.replace(/\/$/, "") === "/research") {
      if (!env.TAVILY_API_KEY) {
        return new Response(JSON.stringify({ error: "Web search is not configured. Add TAVILY_API_KEY in Worker secrets." }), { status: 503, headers: cors });
      }
      const query = typeof body.query === "string" ? body.query.trim().slice(0, 500) : "";
      if (!query) return new Response(JSON.stringify({ error: "query is required" }), { status: 400, headers: cors });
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
        if (!response.ok) return new Response(JSON.stringify({ error: data.detail || data.message || "Search provider error" }), { status: response.status, headers: cors });
        const results = (data.results || []).slice(0, 6).map(x => ({
          title: String(x.title || "").slice(0, 300),
          url: String(x.url || ""),
          content: String(x.content || "").slice(0, 2200),
          score: Number(x.score || 0),
          published_date: x.published_date || null
        }));
        return new Response(JSON.stringify({ query, results }), { headers: cors });
      } catch {
        return new Response(JSON.stringify({ error: "Could not reach web search provider" }), { status: 502, headers: cors });
      }
    }

    if (!env.MODEL_API_KEY || !env.MODEL_BASE_URL || !env.MODEL_NAME) {
      return new Response(JSON.stringify({ error: "Server model is not configured" }), { status: 503, headers: cors });
    }
    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      return new Response(JSON.stringify({ error: "messages array is required" }), { status: 400, headers: cors });
    }
    const upstream = env.MODEL_BASE_URL.replace(/\/$/, "") + "/chat/completions";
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
          temperature: 0.4
        })
      });
      const data = await response.text();
      return new Response(data, { status: response.status, headers: cors });
    } catch {
      return new Response(JSON.stringify({ error: "Could not reach model provider" }), { status: 502, headers: cors });
    }
  }
};
