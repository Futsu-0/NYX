import http from "node:http";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { lookup } from "node:dns/promises";
import net from "node:net";
import { URL } from "node:url";

const execFileAsync = promisify(execFile);
const HOST = "127.0.0.1";
const PORT = Number(process.env.NYX_MEDIA_PORT || 17890);
const allowedOrigins = new Set((process.env.NYX_MEDIA_ALLOWED_ORIGINS || "http://127.0.0.1:8000,http://localhost:8000").split(",").map(x => x.trim()).filter(Boolean));
let tools = { ffmpeg: false, ffprobe: false };

function isPrivateAddress(address) {
  if (net.isIPv4(address)) {
    const p = address.split(".").map(Number);
    return p[0] === 0 || p[0] === 10 || p[0] === 127 || p[0] >= 224 ||
      (p[0] === 169 && p[1] === 254) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
      (p[0] === 192 && p[1] === 168) || (p[0] === 100 && p[1] >= 64 && p[1] <= 127);
  }
  if (net.isIPv6(address)) {
    const value = address.toLowerCase();
    return value === "::1" || value === "::" || value.startsWith("fc") || value.startsWith("fd") ||
      value.startsWith("fe8") || value.startsWith("fe9") || value.startsWith("fea") || value.startsWith("feb") ||
      value.startsWith("::ffff:127.") || value.startsWith("::ffff:10.") || value.startsWith("::ffff:192.168.");
  }
  return true;
}

async function validateSource(value) {
  let url;
  try { url = new URL(String(value || "")); } catch { throw new Error("The selected stream URL is invalid."); }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("Only public HTTP(S) media URLs are supported.");
  }
  if (url.hostname === "localhost" || url.hostname.endsWith(".localhost")) throw new Error("Local network media URLs are not accepted.");
  const addresses = net.isIP(url.hostname) ? [{ address: url.hostname }] : await lookup(url.hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(item => isPrivateAddress(item.address))) {
    throw new Error("The media host resolves to a private or restricted network address.");
  }
  return url.href;
}

function cors(req, res) {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.has(origin)) {
    res.setHeader("access-control-allow-origin", origin);
    res.setHeader("vary", "Origin");
  }
  res.setHeader("access-control-allow-methods", "GET,POST,OPTIONS");
  res.setHeader("access-control-allow-headers", "content-type");
}

async function probe(url) {
  const { stdout } = await execFileAsync("ffprobe", [
    "-v", "error", "-rw_timeout", "15000000", "-show_entries",
    "format=format_name,duration:stream=index,codec_type,codec_name,profile,width,height,channels,channel_layout,sample_rate",
    "-of", "json", url
  ], { timeout: 22000, maxBuffer: 1024 * 1024, windowsHide: true });
  const data = JSON.parse(stdout || "{}");
  const streams = Array.isArray(data.streams) ? data.streams : [];
  const video = streams.find(item => item.codec_type === "video") || null;
  const audio = streams.filter(item => item.codec_type === "audio");
  return {
    format: data.format?.format_name || "unknown",
    duration: Number(data.format?.duration) || null,
    video: video ? { codec: video.codec_name, profile: video.profile || "", width: video.width || null, height: video.height || null } : null,
    audio: audio.map(item => ({ codec: item.codec_name, channels: item.channels || null, layout: item.channel_layout || "" })),
    recommendation: !video ? "no-video" : (video.codec_name === "h264" && audio.every(item => item.codec_name === "aac") ? "browser-likely" : "service-recommended")
  };
}

const server = http.createServer(async (req, res) => {
  cors(req, res);
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  const url = new URL(req.url || "/", `http://${req.headers.host || HOST}`);
  if (req.method === "GET" && url.pathname === "/health") {
    return send(res, 200, { ok: true, service: "nyx-media-service", ffmpeg: tools.ffmpeg, ffprobe: tools.ffprobe, ready: tools.ffmpeg && tools.ffprobe });
  }
  if (req.method === "POST" && url.pathname === "/probe") {
    try {
      if (!tools.ffprobe) return send(res, 503, { error: "FFprobe is not installed or is not available on PATH." });
      const body = await readJson(req);
      const source = await validateSource(body.url);
      const result = await probe(source);
      return send(res, 200, result);
    } catch (error) { return send(res, 422, { error: safeMessage(error) }); }
  }
  if (req.method === "GET" && url.pathname === "/stream") {
    let source;
    try {
      if (!tools.ffmpeg || !tools.ffprobe) return send(res, 503, { error: "Install FFmpeg (including FFprobe) and add it to PATH first." });
      source = await validateSource(url.searchParams.get("url"));
      const info = await probe(source);
      if (!info.video) return send(res, 415, { error: "This source does not contain a video track." });
      const videoCodec = info.video.codec === "h264" ? "copy" : "libx264";
      const audioCodec = info.audio.length && info.audio.every(item => item.codec === "aac") ? "copy" : "aac";
      const args = ["-nostdin", "-hide_banner", "-loglevel", "error", "-rw_timeout", "20000000", "-protocol_whitelist", "http,https,tcp,tls,crypto,data", "-i", source, "-map", "0:v:0?", "-map", "0:a:0?", "-sn", "-dn"];
      if (videoCodec === "copy") args.push("-c:v", "copy");
      else args.push("-c:v", "libx264", "-preset", "ultrafast", "-tune", "zerolatency", "-crf", "29", "-vf", "scale='min(854,iw)':-2");
      if (audioCodec === "copy") args.push("-c:a", "copy");
      else args.push("-c:a", "aac", "-b:a", "128k", "-ac", "2");
      args.push("-movflags", "frag_keyframe+empty_moov+default_base_moof", "-f", "mp4", "pipe:1");
      const child = spawn("ffmpeg", args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
      child.stderr.resume();
      res.writeHead(200, { "content-type": "video/mp4", "cache-control": "no-store", "x-content-type-options": "nosniff", "access-control-expose-headers": "content-type" });
      child.stdout.pipe(res);
      child.on("error", () => { if (!res.headersSent) send(res, 502, { error: "FFmpeg could not start." }); else res.destroy(); });
      child.on("close", code => { if (code !== 0 && !res.destroyed) res.end(); });
      res.on("close", () => { if (!child.killed) child.kill(); });
      return;
    } catch (error) { return send(res, 422, { error: safeMessage(error) }); }
  }
  return send(res, 404, { error: "Media service route not found." });
});

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", chunk => { raw += chunk; if (raw.length > 12000) reject(new Error("Request is too large.")); });
    req.on("end", () => { try { resolve(JSON.parse(raw || "{}")); } catch { reject(new Error("Invalid JSON request.")); } });
    req.on("error", reject);
  });
}
function safeMessage(error) {
  // execFile's message includes the complete command line, which can expose
  // signed stream URLs. Prefer FFprobe's diagnostic output and redact URLs.
  const detail = String(error?.stderr || "")
    .replace(/https?:\/\/[^\s"'<>]+/gi, "[stream URL]")
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .slice(-3)
    .join(" ");
  if (detail) return `FFprobe could not read this remote source: ${detail}`.slice(0, 500);
  if (error?.killed || error?.code === "ETIMEDOUT") {
    return "FFprobe timed out while contacting the stream host. The provider may be slow or may block direct media inspection.";
  }
  if (error?.code === "ENOENT") return "FFprobe could not be started. Check that FFmpeg's bin folder is on PATH.";
  return "The remote stream could not be inspected. The provider may require special request headers, may have expired the link, or may block FFprobe.";
}
function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" });
  res.end(JSON.stringify(body));
}

async function checkTools() {
  for (const name of ["ffmpeg", "ffprobe"]) {
    try { await execFileAsync(name, ["-version"], { timeout: 4000, windowsHide: true }); tools[name] = true; }
    catch { tools[name] = false; }
  }
}
await checkTools();
server.listen(PORT, HOST, () => {
  console.log(`NYX Media Service listening at http://${HOST}:${PORT}`);
  if (!tools.ffmpeg || !tools.ffprobe) console.warn("FFmpeg/FFprobe not found. Install FFmpeg and add its bin folder to PATH to enable enhanced playback.");
});
process.on("SIGINT", () => server.close(() => process.exit(0)));
process.on("SIGTERM", () => server.close(() => process.exit(0)));
