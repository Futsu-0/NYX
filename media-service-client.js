const SERVICE_URL = "http://127.0.0.1:17890";

export async function mediaServiceStatus() {
  try {
    const response = await fetch(`${SERVICE_URL}/health`, { signal: AbortSignal.timeout(2500), mode: "cors" });
    if (!response.ok) return { online: false, ready: false };
    const data = await response.json();
    return { online: Boolean(data.ok), ready: Boolean(data.ready), ffmpeg: Boolean(data.ffmpeg), ffprobe: Boolean(data.ffprobe) };
  } catch { return { online: false, ready: false, ffmpeg: false, ffprobe: false }; }
}

export async function inspectMedia(url) {
  const response = await fetch(`${SERVICE_URL}/probe`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ url }), signal: AbortSignal.timeout(25000), mode: "cors"
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "NYX Media Service could not inspect this stream.");
  return data;
}

export function enhancedMediaUrl(url) {
  return `${SERVICE_URL}/stream?url=${encodeURIComponent(url)}`;
}
