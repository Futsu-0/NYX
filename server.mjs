import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { URL } from "node:url";
import { resolvePlayback } from "./server/playback.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8000);
const HOST = process.env.HOST || "127.0.0.1";
const TMDB_API_KEY = process.env.TMDB_API_KEY?.trim();

const send = (res, status, body) => {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "access-control-allow-origin": "same-origin",
    "x-content-type-options": "nosniff"
  });
  res.end(JSON.stringify(body));
};

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, { "access-control-allow-methods": "GET,OPTIONS", "access-control-allow-headers": "content-type" });
    return res.end();
  }
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  if (req.method !== "GET") return send(res, 405, { error: "Method not allowed." });
  if (url.pathname === "/api/health") return send(res, 200, { ok: true, service: "nyx-api", playback: "provider-not-configured" });
  const playbackMatch = url.pathname.match(/^\/api\/playback\/(movie|tv)\/([0-9]+)$/);
  if (playbackMatch) {
    const result = await resolvePlayback({ type: playbackMatch[1], id: playbackMatch[2] });
    return send(res, result.available ? 200 : 404, result);
  }
  if (url.pathname.startsWith("/api/tmdb/")) {
    if (!TMDB_API_KEY) return send(res, 503, { error: "TMDB_API_KEY is not configured on the server." });
    const tmdbPath = url.pathname.slice("/api/tmdb".length);
    if (!/^\/(movie|tv|person|search|discover|trending|genre|configuration)\//.test(tmdbPath)) return send(res, 400, { error: "Unsupported TMDB endpoint." });
    const params = new URLSearchParams(url.searchParams);
    params.set("api_key", TMDB_API_KEY);
    params.set("language", params.get("language") || "en-US");
    try {
      const upstream = await fetch(`https://api.themoviedb.org/3${tmdbPath}?${params}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15000) });
      const data = await upstream.json();
      return send(res, upstream.status, data);
    } catch {
      return send(res, 502, { error: "TMDB could not be reached. Try again shortly." });
    }
  }
  // Serve the vanilla frontend from the same origin as the API.
  const requestedPath = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  const safePath = path.resolve(ROOT, "." + requestedPath);
  if (safePath.startsWith(ROOT + path.sep) && !["/config.js", "/server.mjs"].includes(requestedPath) && !requestedPath.startsWith("/server/") && !requestedPath.split("/").some(part => part.startsWith("."))) {
    try {
      const body = await readFile(safePath);
      const ext = path.extname(safePath).toLowerCase();
      const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon" };
      res.writeHead(200, { "content-type": types[ext] || "application/octet-stream", "x-content-type-options": "nosniff" });
      return res.end(body);
    } catch { /* fall through to the JSON 404 */ }
  }
  return send(res, 404, { error: "Route not found." });
});

server.listen(PORT, HOST, () => {
  console.log(`NYX API listening at http://${HOST}:${PORT}`);
  if (!TMDB_API_KEY) console.warn("TMDB_API_KEY is not set; TMDB proxy requests will return 503.");
});
