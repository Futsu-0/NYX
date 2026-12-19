import test from "node:test";
import assert from "node:assert/strict";

const store = new Map();
globalThis.localStorage = {
  getItem: key => store.has(key) ? store.get(key) : null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key)
};
const { readWatchlist, isSaved, toggleSaved } = await import("../storage.js");
const title = { id: 42, media_type: "movie", title: "Test Film", poster_path: "/poster.jpg" };

test("empty or malformed storage safely returns an empty list", () => {
  store.clear();
  assert.deepEqual(readWatchlist(), []);
  store.set("nyx.watchlist.v1", "{not json");
  assert.deepEqual(readWatchlist(), []);
});

test("adding a title saves a compact record", () => {
  store.clear();
  const result = toggleSaved(title);
  assert.equal(result.saved, true);
  assert.equal(isSaved(title), true);
  assert.equal(readWatchlist().length, 1);
});

test("toggling an existing title removes it", () => {
  store.clear();
  toggleSaved(title);
  const result = toggleSaved(title);
  assert.equal(result.saved, false);
  assert.deepEqual(readWatchlist(), []);
});

test("movie and series with the same id remain distinct", () => {
  store.clear();
  toggleSaved(title);
  toggleSaved({ ...title, media_type: "tv", title: "Test Series" });
  assert.equal(readWatchlist().length, 2);
});
