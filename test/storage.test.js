import test from "node:test";
import assert from "node:assert/strict";

class MemoryStorage {
  constructor(){this.data=new Map()}
  getItem(key){return this.data.has(key)?this.data.get(key):null}
  setItem(key,value){this.data.set(key,String(value))}
  removeItem(key){this.data.delete(key)}
}
const memory=new MemoryStorage();
globalThis.localStorage=memory;
globalThis.window={dispatchEvent(){}};
const storage=await import("../storage.js");


test("watchlist safely handles malformed data",()=>{
  memory.data.clear();
  assert.deepEqual(storage.readWatchlist(),[]);
  memory.setItem("nyx.watchlist.v1","{not json");
  assert.deepEqual(storage.readWatchlist(),[]);
});

test("watchlist keeps movies and series with the same TMDB id distinct",()=>{
  memory.data.clear();
  storage.toggleSaved({id:7,media_type:"movie",title:"Film"});
  storage.toggleSaved({id:7,media_type:"tv",title:"Series"});
  assert.equal(storage.readWatchlist().length,2);
});

test("watch progress is stored in the current history format",()=>{
  memory.data.clear();
  storage.saveProgress({id:8,media_type:"tv",title:"Series",poster_path:"/poster.jpg"},{position:120,duration:600,season:1,episode:2,started:true});
  const [entry]=storage.readHistory();
  assert.equal(entry.id,8);
  assert.equal(entry.episode,2);
  assert.equal(entry.started,true);
});

test("signing out resets the device avatar so another account cannot inherit it",()=>{
  memory.data.clear();
  storage.setCustomAvatar("https://example.com/avatar.gif");
  assert.equal(storage.readAvatar(),"custom");
  storage.resetAvatar();
  assert.equal(storage.readAvatar(),"avatar-01");
  assert.equal(memory.getItem("nyx.avatar.custom.v1"),null);
});

test("clearing account data removes watchlist, history and custom avatar",()=>{
  memory.data.clear();
  storage.toggleSaved({id:11,media_type:"movie",title:"Private title"});
  storage.saveProgress({id:12,media_type:"tv",title:"Private series"},{position:10,duration:100,started:true});
  storage.setCustomAvatar("https://example.com/private.gif");
  storage.clearAccountData();
  assert.deepEqual(storage.readWatchlist(),[]);
  assert.deepEqual(storage.readHistory(),[]);
  assert.equal(storage.readAvatar(),"avatar-01");
  assert.equal(memory.getItem("nyx.avatar.custom.v1"),null);
});
