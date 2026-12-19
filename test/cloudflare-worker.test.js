import test from "node:test";
import assert from "node:assert/strict";
import worker from "../cloudflare/worker.js";

const originalFetch = globalThis.fetch;
const originalCaches = globalThis.caches;

function makeCache() {
  const entries = new Map();
  return {
    default: {
      async match(request) {
        const value = entries.get(request.url);
        if (!value) return undefined;
        if (value.expiresAt <= Date.now()) {
          entries.delete(request.url);
          return undefined;
        }
        return value.response.clone();
      },
      async put(request, response) {
        const maxAge = Number(response.headers.get("cache-control")?.match(/max-age=(\d+)/)?.[1] || 0);
        entries.set(request.url, { response: response.clone(), expiresAt: Date.now() + maxAge * 1000 });
      }
    }
  };
}

test.afterEach(() => {
  globalThis.fetch = originalFetch;
  globalThis.caches = originalCaches;
});

test("serves public Supabase configuration without exposing the TMDB secret", async () => {
  const response = await worker.fetch(new Request("https://nyx.workers.dev/config.js"), {
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_ANON_KEY: "public-anon",
    TMDB_API_KEY: "private-tmdb"
  });
  const body = await response.text();
  assert.equal(response.status, 200);
  assert.match(body, /https:\/\/example\.supabase\.co/);
  assert.match(body, /public-anon/);
  assert.doesNotMatch(body, /private-tmdb/);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("requires a server-side TMDB key", async () => {
  const response = await worker.fetch(new Request("https://nyx.workers.dev/api/tmdb/trending/all/day"), {});
  assert.equal(response.status, 503);
});

test("proxies TMDB and caches successful responses", async () => {
  globalThis.caches = makeCache();
  let upstreamCalls = 0;
  globalThis.fetch = async url => {
    upstreamCalls++;
    const parsed = new URL(url);
    assert.equal(parsed.origin, "https://api.themoviedb.org");
    assert.equal(parsed.searchParams.get("api_key"), "private-key");
    return new Response(JSON.stringify({ results: [{ title: "Example" }] }), {
      status: 200,
      headers: { "content-type": "application/json" }
    });
  };
  const env = { TMDB_API_KEY: "private-key" };
  const request = () => new Request("https://nyx.workers.dev/api/tmdb/trending/all/day");
  const first = await worker.fetch(request(), env);
  const second = await worker.fetch(request(), env);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("x-nyx-cache"), "MISS");
  assert.equal(second.headers.get("x-nyx-cache"), "HIT");
  assert.equal(upstreamCalls, 1);
  assert.equal((await second.json()).results[0].title, "Example");
});

test("rejects unsupported TMDB paths", async () => {
  const response = await worker.fetch(new Request("https://nyx.workers.dev/api/tmdb/admin/secrets"), {
    TMDB_API_KEY: "private-key"
  });
  assert.equal(response.status, 400);
});

test("serves frontend files through the static-assets binding", async () => {
  const request = new Request("https://nyx.workers.dev/");
  const response = await worker.fetch(request, {
    ASSETS: { fetch: async incoming => new Response("NYX frontend", { status: incoming.url.endsWith("/") ? 200 : 404 }) }
  });
  assert.equal(await response.text(), "NYX frontend");
});
