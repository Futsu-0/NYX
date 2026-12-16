const STORAGE_KEY = "nyx.addons.v1";
const MAX_ADDONS = 50;
const REQUEST_TIMEOUT = 25000;

const safeUrl = value => {
  let url;
  try { url = new URL(String(value).trim()); } catch { throw new Error("Enter a valid add-on manifest URL."); }
  if (!["https:", "http:"].includes(url.protocol)) throw new Error("Only HTTP and HTTPS add-on URLs are supported.");
  if (url.protocol === "http:" && !["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error("For security, remote add-ons must use HTTPS.");
  }
  if (!/manifest\.json$/i.test(url.pathname)) {
    url.pathname = url.pathname.endsWith("/") ? url.pathname + "manifest.json" : url.pathname + "/manifest.json";
  }
  return url;
};

function readAddons() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(value) ? value.filter(x => x && typeof x.url === "string" && x.manifest?.id) : [];
  } catch { return []; }
}

function writeAddons(addons) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(addons));
  window.dispatchEvent(new Event("nyx:local-data-changed"));
  return addons;
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    mode: "cors",
    credentials: "omit"
  });
  if (!response.ok) throw new Error(`Add-on returned HTTP ${response.status}.`);
  const data = await response.json();
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Add-on returned an invalid JSON response.");
  return data;
}

export async function installAddon(input) {
  const url = safeUrl(input);
  const existing = readAddons();
  if (existing.some(x => x.url === url.href)) throw new Error("This add-on is already installed.");
  if (existing.length >= MAX_ADDONS) throw new Error(`You can install up to ${MAX_ADDONS} add-ons on this device.`);
  const manifest = await fetchJson(url.href);
  if (!manifest.id || !manifest.name || !Array.isArray(manifest.resources) || !manifest.resources.length) {
    throw new Error("This does not look like a valid Stremio add-on manifest.");
  }
  const addon = {
    url: url.href,
    manifest: {
      id: String(manifest.id).slice(0, 180),
      name: String(manifest.name).slice(0, 100),
      description: String(manifest.description || "No description provided.").slice(0, 500),
      version: String(manifest.version || ""),
      resources: manifest.resources,
      types: Array.isArray(manifest.types) ? manifest.types : [],
      idPrefixes: Array.isArray(manifest.idPrefixes) ? manifest.idPrefixes : [],
      behaviorHints: manifest.behaviorHints || {}
    },
    enabled: true,
    installedAt: Date.now()
  };
  writeAddons([...existing, addon]);
  return addon;
}

export function removeAddon(identifier) {
  const target = String(identifier || "").trim();
  const remaining = readAddons().filter(addon => {
    const sameId = addon.manifest?.id && String(addon.manifest.id) === target;
    const sameUrl = addon.url === target;
    return !sameId && !sameUrl;
  });
  writeAddons(remaining);
  return remaining;
}

export function setAddonEnabled(url, enabled) {
  writeAddons(readAddons().map(x => x.url === url ? { ...x, enabled: Boolean(enabled) } : x));
}

function supportsStreams(addon, type, id) {
  const resources = addon.manifest.resources || [];
  const resource = resources.find(item => {
    if (typeof item === "string") return item === "stream";
    return item?.name === "stream" && (!item.types || item.types.includes(type)) &&
      (!item.idPrefixes || !item.idPrefixes.length || item.idPrefixes.some(prefix => id.startsWith(prefix)));
  });
  if (!resource) return false;
  if (addon.manifest.types?.length && !addon.manifest.types.includes(type)) return false;
  if (addon.manifest.idPrefixes?.length && !addon.manifest.idPrefixes.some(prefix => id.startsWith(prefix))) return false;
  return true;
}

export async function findAddonStreams(type, id) {
  const addons = readAddons().filter(addon => addon.enabled && !addon.manifest.behaviorHints?.configurationRequired && supportsStreams(addon, type, id));
  const results = await Promise.allSettled(addons.map(async addon => {
    const manifestUrl = new URL(addon.url);
    manifestUrl.pathname = manifestUrl.pathname.replace(/manifest\.json$/i, "") +
      `stream/${encodeURIComponent(type)}/${encodeURIComponent(id)}.json`;
    const payload = await fetchJson(manifestUrl.href);
    const streams = Array.isArray(payload.streams) ? payload.streams : [];
    return streams.map((stream, index) => {
      const rawUrl = typeof stream.url === "string" ? stream.url : "";
      let playableUrl = "";
      if (rawUrl) {
        try {
          const parsed = new URL(rawUrl);
          if (["https:", "http:"].includes(parsed.protocol)) playableUrl = parsed.href;
        } catch { /* invalid source is retained as unavailable metadata */ }
      }
      const ytId = typeof stream.ytId === "string" ? stream.ytId : "";
      let externalUrl = "";
      if (typeof stream.externalUrl === "string") { try { const parsed = new URL(stream.externalUrl); if (["https:", "http:"].includes(parsed.protocol)) externalUrl = parsed.href; } catch { /* invalid external target */ } }
      return {
        id: `${addon.manifest.id}:${index}:${ytId || playableUrl}`,
        addonName: addon.manifest.name,
        title: String(stream.title || stream.name || stream.description || "Video source").slice(0, 160),
        description: String(stream.description || "").slice(0, 300),
        url: playableUrl,
        ytId,
        externalUrl,
        subtitles: Array.isArray(stream.subtitles) ? stream.subtitles.filter(s => s && typeof s.url === "string" && /^https?:/i.test(s.url)) : [],
        infoHash: Boolean(stream.infoHash),
        behaviorHints: stream.behaviorHints || {}
      };
    });
  }));
  const successful = results.filter(result => result.status === "fulfilled").flatMap(result => result.value);
  const failures = results.filter(result => result.status === "rejected");
  if (!successful.length && failures.length) {
    const reason = failures[0].reason;
    if (reason?.name === "TimeoutError" || reason?.name === "AbortError") {
      throw new Error("The add-on took too long to respond. Please try again; other installed add-ons can still be queried independently.");
    }
    throw new Error(reason?.message || "An installed add-on could not be reached.");
  }
  return successful;
}

export function installedAddons() {
  return readAddons();
}
