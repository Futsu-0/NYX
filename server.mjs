import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { URL } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8000);
const HOST = process.env.HOST || "127.0.0.1";
const SUPABASE_URL = process.env.SUPABASE_URL?.trim() || "";
const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY?.trim() || "";
const tmdbBuckets = new Map();
const febboxBuckets = new Map();
function rateLimited(req){const key=req.socket.remoteAddress||"unknown",now=Date.now(),bucket=tmdbBuckets.get(key);if(!bucket||now-bucket.startedAt>=60000){tmdbBuckets.set(key,{startedAt:now,count:1});return false}bucket.count++;return bucket.count>180;}
function securityHeaders(){return { "x-content-type-options":"nosniff", "referrer-policy":"strict-origin-when-cross-origin", "x-frame-options":"DENY", "permissions-policy":"camera=(), microphone=(), geolocation=()", "cross-origin-opener-policy":"same-origin" };}
const TMDB_API_KEY = process.env.TMDB_API_KEY?.trim();

const send = (res, status, body) => {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...securityHeaders()
  });
  res.end(JSON.stringify(body));
};

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, { "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "content-type" });
    return res.end();
  }
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  if (req.method === "POST" && url.pathname === "/api/febbox/verify") {
    const ip=req.socket.remoteAddress||"unknown",now=Date.now(),bucket=febboxBuckets.get(ip);
    if(bucket&&now-bucket.startedAt<60000&&bucket.count>=12)return send(res,429,{valid:false,message:"Too many verification attempts. Wait a minute and try again."});
    if(!bucket||now-bucket.startedAt>=60000)febboxBuckets.set(ip,{startedAt:now,count:1});else bucket.count++;
    try {
      let raw="";for await(const chunk of req){raw+=chunk;if(raw.length>12000)break;}
      if(raw.length>12000)return send(res,413,{valid:false,message:"Request is too large."});
      const body=JSON.parse(raw||"{}"),token=String(body.token||"").trim();
      if(!token||token.length>8192||/\s/.test(token))return send(res,400,{valid:false,message:"Enter a valid FEB token."});
      const cookies="ui="+token;
      const upstream=await fetch("https://www.febbox.com/console/user_cards",{method:"GET",headers:{accept:"application/json","cookie":cookies,"referer":"https://www.febbox.com/console","user-agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"},signal:AbortSignal.timeout(12000)});
      const data=await upstream.json().catch(()=>null);
      const valid=upstream.ok&&data&&(Number(data.code)===0||Number(data.code)===1)&&data.data&&typeof data.data==="object"&&data.data.user&&typeof data.data.user==="object";
      if(!valid)return send(res,200,{valid:false,message:"FEB did not accept this token. Make sure you copied the full ui cookie value and that you are still signed in to FEB."});
      return send(res,200,{valid:true,message:"Session verified."});
    } catch {
      return send(res,502,{valid:false,message:"FebBox could not be reached right now. Try again shortly."});
    }
  }
  if (req.method !== "GET") return send(res, 405, { error: "Method not allowed." });
  if (url.pathname === "/api/health") return send(res, 200, { ok: true, service: "nyx-api", player: "vidqueen" });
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
  if (safePath.startsWith(ROOT + path.sep) && requestedPath !== "/server.mjs" && !requestedPath.startsWith("/server/") && !requestedPath.split("/").some(part => part.startsWith("."))) {
    try {
      const body = await readFile(safePath);
      const ext = path.extname(safePath).toLowerCase();
      const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon" };
      res.writeHead(200, { ...securityHeaders(), "content-type": types[ext] || "application/octet-stream", "cache-control": ext === ".html" || requestedPath === "/config.js" ? "no-store" : "public, max-age=3600" });
      return res.end(body);
    } catch { /* fall through to the JSON 404 */ }
  }
  return send(res, 404, { error: "Route not found." });
});

server.listen(PORT, HOST, () => {
  console.log(`NYX API listening at http://${HOST}:${PORT}`);
  if (!TMDB_API_KEY) console.warn("TMDB_API_KEY is not set; TMDB proxy requests will return 503.");
});
process.on("SIGINT", () => server.close(() => process.exit(0)));
process.on("SIGTERM", () => server.close(() => process.exit(0)));
