const inFlight = new Map();
const localResponses = new Map();
const MAX_LOCAL_RESPONSES = 120;

const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "DENY",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "cross-origin-opener-policy": "same-origin"
};

function json(status, body, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...SECURITY_HEADERS,
      ...extraHeaders
    }
  });
}

function cacheTtl(path) {
  const parts = path.split("/").filter(Boolean);
  if (parts[0] === "configuration" || parts[0] === "genre") return 86400;
  if (["movie", "tv"].includes(parts[0]) && /^\d+$/.test(parts[1] || "") && parts.length <= 3) return 21600;
  if (parts[0] === "trending" || parts[0] === "discover" ||
      (parts[0] === "movie" && parts[1] === "popular") ||
      (parts[0] === "tv" && parts[1] === "popular")) return 300;
  if (parts[0] === "search") return 120;
  return 600;
}

function remember(key, body, ttl) {
  localResponses.delete(key);
  localResponses.set(key, {
    body,
    expiresAt: Date.now() + ttl * 1000,
    staleUntil: Date.now() + (ttl + 86400) * 1000
  });
  while (localResponses.size > MAX_LOCAL_RESPONSES) {
    localResponses.delete(localResponses.keys().next().value);
  }
}

function responseFromCache(body, cacheState) {
  return new Response(body, {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-nyx-cache": cacheState,
      ...SECURITY_HEADERS
    }
  });
}

async function tmdb(request, env) {
  if (request.method !== "GET") return json(405, { error: "Method not allowed." }, { allow: "GET" });
  const apiKey = String(env.TMDB_API_KEY || "").trim();
  if (!apiKey) return json(503, { error: "TMDB_API_KEY is not configured on the server." });

  const url = new URL(request.url);
  const path = url.pathname.slice("/api/tmdb".length);
  const parts = path.split("/").filter(Boolean);
  const allowedRoots = new Set(["movie", "tv", "person", "search", "discover", "trending", "genre", "configuration"]);
  if (parts.length < 2 || !allowedRoots.has(parts[0]) || parts.some(part => part === "." || part === "..")) {
    return json(400, { error: "Unsupported TMDB endpoint." });
  }
  if (url.search.length > 2048 || [...url.searchParams].length > 40) {
    return json(400, { error: "TMDB query is too large." });
  }

  const params = new URLSearchParams(url.searchParams);
  params.delete("api_key");
  params.set("language", params.get("language") || "en-US");
  params.sort();

  const cacheUrl = new URL("/__nyx_cache__/tmdb" + path, url.origin);
  cacheUrl.search = params.toString();
  const cacheRequest = new Request(cacheUrl.toString(), { method: "GET" });
  const cache = caches.default;

  try {
    const cached = await cache.match(cacheRequest);
    if (cached) {
      const body = await cached.text();
      remember(cacheUrl.toString(), body, cacheTtl(path));
      return responseFromCache(body, "HIT");
    }
  } catch {
    // Continue to the upstream API if edge cache storage is temporarily unavailable.
  }

  const stale = localResponses.get(cacheUrl.toString());
  const staleBody = stale && stale.staleUntil > Date.now() ? stale.body : null;
  const pending = inFlight.get(cacheUrl.toString());
  if (pending) {
    const result = await pending;
    return new Response(result.body, { status: result.status, headers: result.headers });
  }

  const task = (async () => {
    const upstreamParams = new URLSearchParams(params);
    upstreamParams.set("api_key", apiKey);
    const upstreamUrl = "https://api.themoviedb.org/3" + path + "?" + upstreamParams.toString();
    const upstream = await fetch(upstreamUrl, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(12000)
    });
    const body = await upstream.text();
    let parsed;
    try { parsed = JSON.parse(body); } catch { parsed = null; }

    if (upstream.ok && parsed && typeof parsed === "object") {
      const ttl = cacheTtl(path);
      remember(cacheUrl.toString(), body, ttl);
      const headers = new Headers({
        "content-type": "application/json; charset=utf-8",
        "cache-control": "public, max-age=" + ttl,
        "x-nyx-cache": "MISS",
        ...SECURITY_HEADERS
      });
      try {
        await cache.put(cacheRequest, new Response(body, { status: 200, headers }));
      } catch {
        // The per-isolate cache still reduces repeat requests if edge cache storage fails.
      }
      return { status: 200, body, headers };
    }

    if (staleBody !== null) {
      return {
        status: 200,
        body: staleBody,
        headers: new Headers({
          "content-type": "application/json; charset=utf-8",
          "cache-control": "no-store",
          "x-nyx-cache": "STALE",
          ...SECURITY_HEADERS
        })
      };
    }

    return {
      status: upstream.status,
      body: parsed ? JSON.stringify(parsed) : JSON.stringify({ error: "TMDB returned an invalid response." }),
      headers: new Headers({
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "x-nyx-cache": "MISS",
        ...SECURITY_HEADERS
      })
    };
  })();

  inFlight.set(cacheUrl.toString(), task);
  try {
    const result = await task;
    return new Response(result.body, { status: result.status, headers: result.headers });
  } catch {
    if (staleBody !== null) return responseFromCache(staleBody, "STALE");
    return json(502, { error: "TMDB could not be reached. Try again shortly." });
  } finally {
    inFlight.delete(cacheUrl.toString());
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/config.js") {
      if (request.method !== "GET") return json(405, { error: "Method not allowed." }, { allow: "GET" });
      const publicConfig = {
        supabaseUrl: String(env.SUPABASE_URL || ""),
        supabaseAnonKey: String(env.SUPABASE_ANON_KEY || "")
      };
      return new Response("window.NYX_CONFIG = " + JSON.stringify(publicConfig) + ";", {
        headers: {
          "content-type": "text/javascript; charset=utf-8",
          "cache-control": "no-store",
          ...SECURITY_HEADERS
        }
      });
    }

    if (url.pathname === "/api/health") {
      return json(200, {
        ok: true,
        service: "nyx-cloudflare",
        tmdb: { localCacheEntries: localResponses.size, inFlight: inFlight.size }
      });
    }

    if (url.pathname.startsWith("/api/tmdb/")) return tmdb(request, env);
    if (url.pathname.startsWith("/api/")) return json(404, { error: "Route not found." });

    return env.ASSETS.fetch(request);
  }
};

export { cacheTtl };
