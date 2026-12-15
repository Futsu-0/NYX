import test from "node:test";
import assert from "node:assert/strict";
class MemoryStorage {
  constructor(){this.data=new Map()}
  getItem(key){return this.data.has(key)?this.data.get(key):null}
  setItem(key,value){this.data.set(key,String(value))}
  removeItem(key){this.data.delete(key)}
}
globalThis.localStorage=new MemoryStorage();
globalThis.window={dispatchEvent(){}};
const storage=await import("../storage.js");
test("migrates a legacy watchlist into the default profile",()=>{
  localStorage.setItem("nyx.watchlist.v1",JSON.stringify([{id:7,media_type:"movie",title:"Legacy"}]));
  assert.equal(storage.readWatchlist()[0].title,"Legacy");
  assert.equal(storage.readProfiles().profiles.length,1);
});
test("keeps watchlists and viewing progress separate between profiles",()=>{
  storage.createProfile("Guest","☾");
  storage.toggleSaved({id:8,media_type:"tv",name:"Guest show",genre_ids:[18]});
  storage.saveProgress({id:8,media_type:"tv",title:"Guest show",poster_path:"/poster.jpg"},{position:120,duration:600,season:1,episode:2});
  assert.equal(storage.readWatchlist().length,1);
  assert.equal(storage.readHistory()[0].episode,2);
  const guest=storage.activeProfile();
  storage.switchProfile("main");
  assert.equal(storage.readWatchlist()[0].title,"Legacy");
  assert.equal(storage.readHistory().length,0);
  storage.switchProfile(guest.id);
  assert.equal(storage.readWatchlist()[0].title,"Guest show");
});
test("clears only the active profile's lists and protects the last profile",()=>{
  storage.clearWatchlist();storage.clearHistory();
  assert.equal(storage.readWatchlist().length,0);
  assert.equal(storage.readHistory().length,0);
  storage.deleteProfile(storage.activeProfile().id);assert.equal(storage.readProfiles().profiles.length,1);assert.throws(()=>storage.deleteProfile(storage.activeProfile().id),/at least one profile/);
});
