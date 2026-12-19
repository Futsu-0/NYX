import { AVATARS, readAvatar, setAvatar, avatarImage, setCustomAvatar, readCustomAvatar, resetAvatar } from "./storage.js";
const KEYS=["nyx.watchlist.v1","nyx.history.v1","nyx.avatar.v1","nyx.avatar.custom.v1","nyx.accent","nyx.density","nyx.motion"];
const OWNER_KEY="nyx.account.owner.v1";
let clientPromise=null,activeUser=null,syncTimer=null,localRevision=0,syncQueue=Promise.resolve(),syncedUserId=null,authGeneration=0,userSyncState=null;
function readSnapshot(){const result={};for(const key of KEYS){const raw=localStorage.getItem(key);if(raw===null){result[key]=null;continue}if(["nyx.accent","nyx.density","nyx.motion","nyx.avatar.v1","nyx.avatar.custom.v1"].includes(key)){result[key]=raw;continue}try{result[key]=JSON.parse(raw)}catch{result[key]=null}}return result}
function applySnapshot(data){const snapshot={...(data||{})};if(snapshot["nyx.profiles.v1"]&&!snapshot["nyx.history.v1"]){const profiles=snapshot["nyx.profiles.v1"].profiles||[];snapshot["nyx.watchlist.v1"]=profiles.flatMap(profile=>profile.watchlist||[]);snapshot["nyx.history.v1"]=profiles.flatMap(profile=>profile.history||[]).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0)).slice(0,100)}
 // Preserve preferences already configured on this device; cloud values fill only missing local settings.
 const preferenceKeys=["nyx.accent","nyx.density","nyx.motion"];
 for(const key of preferenceKeys){const local=localStorage.getItem(key);if(local!==null)snapshot[key]=local}
 for(const key of KEYS){const value=snapshot[key];if(value===null||value===undefined)localStorage.removeItem(key);else localStorage.setItem(key,["nyx.accent","nyx.density","nyx.motion","nyx.avatar.v1","nyx.avatar.custom.v1"].includes(key)?String(value):JSON.stringify(value))}
 localStorage.removeItem("nyx.profiles.v1");window.dispatchEvent(new Event("nyx:cloud-data-restored"))}
async function getClient(){const cfg=window.NYX_CONFIG||{};if(!cfg.supabaseUrl||!cfg.supabaseAnonKey||String(cfg.supabaseUrl).includes("PASTE_")||String(cfg.supabaseAnonKey).includes("PASTE_"))return null;if(!clientPromise)clientPromise=import("https://esm.sh/@supabase/supabase-js@2").then(({createClient})=>createClient(cfg.supabaseUrl,cfg.supabaseAnonKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,flowType:"pkce"}}));return clientPromise}
function clearAccountLocalData(){for(const key of ["nyx.watchlist.v1","nyx.history.v1","nyx.avatar.v1","nyx.avatar.custom.v1","nyx.profiles.v1"])localStorage.removeItem(key);localStorage.setItem("nyx.avatar.v1","avatar-01");localRevision++}
async function syncUserData(client,user){
 if(!user?.id)return;
 if(syncedUserId===user.id&&activeUser?.id===user.id)return;
 if(userSyncState?.userId===user.id)return userSyncState.promise;
 const generation=++authGeneration;activeUser=user;clearTimeout(syncTimer);
 if(localStorage.getItem(OWNER_KEY)!==user.id){clearAccountLocalData();syncedUserId=null}
 const promise=(async()=>{
  const revision=localRevision,result=await client.from("nyx_user_data").select("data").eq("user_id",user.id).maybeSingle();
  if(result.error)throw result.error;
  if(generation!==authGeneration||activeUser?.id!==user.id)return;
  if(result.data?.data){if(localRevision===revision)applySnapshot(result.data.data);else{syncedUserId=user.id;await syncNow(user)}}
  else{syncedUserId=user.id;await syncNow(user)}
  if(generation!==authGeneration||activeUser?.id!==user.id)return;
  localStorage.setItem(OWNER_KEY,user.id);syncedUserId=user.id;
 })().finally(()=>{if(userSyncState?.promise===promise)userSyncState=null});
 userSyncState={userId:user.id,promise};return promise;
}
function syncNow(user=activeUser){
 if(!user?.id||activeUser?.id!==user.id||syncedUserId!==user.id)return Promise.resolve();
 syncQueue=syncQueue.catch(()=>{}).then(async()=>{
  if(activeUser?.id!==user.id)return;
  const client=await getClient();if(!client||activeUser?.id!==user.id)return;
  const snapshot=readSnapshot();
  const result=await client.from("nyx_user_data").upsert({user_id:user.id,data:snapshot,updated_at:new Date().toISOString()});
  if(result.error)throw result.error;
 });
 return syncQueue;
}
window.addEventListener("nyx:local-data-changed",event=>{localRevision++;if(!activeUser)return;clearTimeout(syncTimer);const save=()=>{const status=document.querySelector("#account-status");if(event.detail==="avatar"&&status)status.textContent="Saving profile picture…";syncNow().then(()=>{if(event.detail==="avatar"&&status)status.textContent="Your NYX account is up to date."}).catch(error=>{if(status)status.textContent="Sync paused: "+error.message})};if(event.detail==="avatar")save();else syncTimer=setTimeout(save,800)});
window.addEventListener("online",()=>{if(activeUser)syncNow().then(()=>{const status=document.querySelector("#account-status");if(status)status.textContent="Your NYX account is up to date."}).catch(()=>{})});
async function finishOAuthCallback(client){const params=new URLSearchParams(location.search),code=params.get("code");let completed=false;if(code){const result=await client.auth.exchangeCodeForSession(code);if(result.error)throw result.error;completed=true;params.delete("code");history.replaceState(history.state,"",location.pathname+(params.toString()?"?"+params.toString():"")+location.hash)}const error=params.get("error_description")||params.get("error");if(error)throw new Error(decodeURIComponent(error.replace(/\+/g," ")));return completed}
function avatarPickerMarkup(){
 return '<section class="avatar-picker"><div class="avatar-picker-heading"><div><span class="eyebrow">MAKE IT YOURS</span><h2>Choose your profile picture</h2><p>Choose an NYX avatar or use an image link of your own. Animated GIFs are supported.</p></div></div><div class="avatar-grid">'+AVATARS.map(item=>'<button type="button" class="avatar-option '+(readAvatar()===item.id?'is-selected':'')+'" data-avatar-choice="'+item.id+'" aria-label="Choose avatar '+item.id+'" aria-pressed="'+(readAvatar()===item.id)+'"><span class="avatar-art" style="--avatar-bg:#'+item.bg+'"><span class="avatar-fallback">'+item.emoji+'</span><img src="'+avatarImage(item.id)+'" alt="" loading="lazy"></span></button>').join('')+'</div><div class="custom-avatar-box"><label for="custom-avatar-url">Use your own image URL</label><div class="custom-avatar-controls"><input id="custom-avatar-url" type="url" inputmode="url" placeholder="https://example.com/my-avatar.gif" value="'+readCustomAvatar().replace(/&/g,"&amp;").replace(/"/g,"&quot;")+'"><button type="button" class="button button-secondary" id="custom-avatar-apply">Use image</button></div><p class="custom-avatar-help">Paste a direct link to an image. GIFs will stay animated. Use a public HTTPS image URL.</p><p class="custom-avatar-error" id="custom-avatar-error" role="status" aria-live="polite"></p></div></section>';
}
function bindAvatarPicker(target){
 const updateCurrent=()=>{
  const selected=readAvatar(),avatar=AVATARS.find(item=>item.id===selected)||AVATARS[0],src=avatarImage(selected);
  const current=target.querySelector("#account-current-avatar");
  if(current){current.innerHTML='<span>'+(selected==="custom"?"✦":avatar.emoji)+'</span>';if(src){const img=document.createElement("img");img.alt="";img.src=src;img.addEventListener("error",()=>img.remove(),{once:true});current.append(img)}}
  target.querySelectorAll("[data-avatar-choice]").forEach(option=>{const active=option.dataset.avatarChoice===selected;option.classList.toggle("is-selected",active);option.setAttribute("aria-pressed",String(active))});
 };
 target.querySelectorAll("[data-avatar-choice]").forEach(button=>{const img=button.querySelector("img");img?.addEventListener("error",()=>img.remove(),{once:true});button.addEventListener("click",()=>{setAvatar(button.dataset.avatarChoice);updateCurrent();window.dispatchEvent(new CustomEvent("nyx:toast",{detail:"Profile picture updated."}))})});
 const apply=target.querySelector("#custom-avatar-apply"),input=target.querySelector("#custom-avatar-url"),error=target.querySelector("#custom-avatar-error");
 apply?.addEventListener("click",()=>{const value=input?.value.trim()||"";if(!value){if(error)error.textContent="Paste an image URL first.";return}if(!setCustomAvatar(value)){if(error)error.textContent="Enter a valid image URL beginning with http:// or https://.";return}if(error)error.textContent="";updateCurrent();window.dispatchEvent(new CustomEvent("nyx:toast",{detail:"Custom profile picture updated."}))});
 updateCurrent();
}
export async function mountAccountPanel(target,onRefresh=()=>{}){if(!target)return;const client=await getClient();if(!client){target.innerHTML='<span class="eyebrow">YOUR NYX ACCOUNT</span><h2>One Google account. Your NYX everywhere.</h2><p>Add your Supabase project URL and public anon key to config.js, then enable Google under Supabase Authentication.</p><span class="account-status">Cloud sync is not configured.</span>'+avatarPickerMarkup();bindAvatarPicker(target);return}
 let oauthCompleted=false;try{oauthCompleted=await finishOAuthCallback(client)}catch(error){target.innerHTML='<span class="eyebrow">GOOGLE SIGN-IN</span><h2>Sign-in needs attention.</h2><p class="account-status"></p>';target.querySelector(".account-status").textContent=error.message;return}
 if(oauthCompleted)window.dispatchEvent(new CustomEvent("nyx:toast",{detail:"You’re signed in with Google. Welcome to NYX."}));
 const render=async()=>{
  const result=await client.auth.getSession(),user=result.data.session?.user||null;
  if(user){
   target.innerHTML='<div class="sync-card"><span class="account-profile-avatar" id="account-current-avatar"></span><div class="sync-who"><h2>Cloud sync is on</h2><p class="account-email"></p></div><div class="account-actions"><button class="button button-secondary" id="account-sync">Sync now</button><button class="sync-signout" id="account-signout">Sign out</button></div></div><p class="account-status" id="account-status">Your watchlist, history and settings follow you across devices.</p>'+avatarPickerMarkup();
   target.querySelector(".account-email").textContent=user.email||"Google account";
   const currentAvatar=AVATARS.find(item=>item.id===readAvatar())||AVATARS[0],avatarHost=target.querySelector("#account-current-avatar");
   avatarHost.innerHTML='<span>'+currentAvatar.emoji+'</span><img src="'+avatarImage(currentAvatar.id)+'" alt="">';
   avatarHost.querySelector("img").addEventListener("error",event=>event.currentTarget.remove(),{once:true});
   target.querySelector("#account-sync").addEventListener("click",async()=>{const status=target.querySelector("#account-status");status.textContent="Syncing…";try{await syncNow(user);status.textContent="Your NYX account is up to date."}catch(error){status.textContent=error.message}});
   target.querySelector("#account-signout").addEventListener("click",async()=>{const status=target.querySelector("#account-status");if(status)status.textContent="Saving your changes…";try{await syncNow()}catch(error){if(status)status.textContent="Could not save before signing out: "+error.message;return}const result=await client.auth.signOut();if(result.error){if(status)status.textContent=result.error.message;return}activeUser=null;syncedUserId=null;authGeneration++;userSyncState=null;clearTimeout(syncTimer);clearAccountLocalData();localStorage.removeItem(OWNER_KEY);resetAvatar();await render()});
  }else{
   target.innerHTML='<div class="sync-card"><div class="sync-who"><h2>Sync to the cloud</h2><p>Keep your watchlist, watch progress and settings on every device.</p></div><div class="account-actions"><button class="button account-google" id="account-google"><span class="google-g-mark">G</span> Continue with Google</button></div></div><p class="account-status" id="account-status" aria-live="polite">Sign in to sync your NYX data across devices.</p>'+avatarPickerMarkup();
   target.querySelector("#account-google").addEventListener("click",async()=>{const button=target.querySelector("#account-google"),status=target.querySelector("#account-status");button.disabled=true;status.textContent="Connecting to Google…";const result=await client.auth.signInWithOAuth({provider:"google",options:{redirectTo:location.origin+location.pathname+"#account"}});if(result.error){button.disabled=false;status.textContent=result.error.message}});
  }
  bindAvatarPicker(target);
 };
 await render();const current=await client.auth.getSession();if(current.data.session){try{await syncUserData(client,current.data.session.user);await render()}catch(error){const status=target.querySelector("#account-status");if(status)status.textContent="Signed in, but cloud sync needs attention: "+error.message}}
 client.auth.onAuthStateChange((event,session)=>{if(event==="SIGNED_OUT"){activeUser=null;syncedUserId=null;authGeneration++;userSyncState=null;clearTimeout(syncTimer);clearAccountLocalData();localStorage.removeItem(OWNER_KEY);resetAvatar();render();return}if(session?.user)setTimeout(async()=>{try{await syncUserData(client,session.user);await render()}catch(error){const status=target.querySelector("#account-status");if(status)status.textContent="Google connected, but sync failed: "+error.message}},0)});
}
