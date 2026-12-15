// Provider-independent playback contract.
// Add adapters here only for sources NYX is authorized to embed or distribute.
export async function resolvePlayback({ type, id }) {
  if (!["movie", "tv"].includes(type) || !/^\d+$/.test(String(id))) {
    return { available: false, reason: "invalid-title", message: "The requested title is not valid." };
  }
  // No provider is configured yet. Never guess or scrape a source URL.
  return {
    available: false,
    reason: "provider-not-configured",
    message: "No authorized playback provider is connected for this title.",
    title: { type, id: String(id) }
  };
}
