const KEY="nyx.watchlist.v1";
const PROFILE_KEY="nyx.profiles.v1";
const DEFAULT_PROFILE={id:"main",name:"My profile",avatar:"✦",createdAt:Date.now(),watchlist:[],history:[]};
function readData(){
  try{
    const saved=JSON.parse(localStorage.getItem(PROFILE_KEY)||"null");
    if(saved&&Array.isArray(saved.profiles)&&saved.profiles.length){
      if(!saved.profiles.some(p=>p.id===saved.activeId))saved.activeId=saved.profiles[0].id;
      return saved;
    }
  }catch{}
  let legacy=[];try{legacy=JSON.parse(localStorage.getItem(KEY)||"[]")}catch{}
  const first={...DEFAULT_PROFILE,watchlist:Array.isArray(legacy)?legacy:[]};
  const data={activeId:first.id,profiles:[first]};
  persist(data);return data;
}
function persist(data){localStorage.setItem(PROFILE_KEY,JSON.stringify(data));if(typeof window!=="undefined")window.dispatchEvent(new Event("nyx:local-data-changed"))}
function active(data=readData()){return data.profiles.find(p=>p.id===data.activeId)||data.profiles[0]}
export function readProfiles(){const data=readData();return{activeId:data.activeId,profiles:data.profiles.map(({id,name,avatar,createdAt})=>({id,name,avatar,createdAt}))}}
export function activeProfile(){const p=active();return{id:p.id,name:p.name,avatar:p.avatar}}
export function createProfile(name,avatar="✦"){
  const clean=String(name||"").trim().slice(0,24);if(!clean)throw new Error("Enter a profile name.");
  const data=readData();if(data.profiles.length>=6)throw new Error("You can create up to 6 profiles.");
  const profile={id:"p_"+Math.random().toString(36).slice(2,10),name:clean,avatar:String(avatar||"✦").slice(0,4),createdAt:Date.now(),watchlist:[],history:[]};
  data.profiles.push(profile);data.activeId=profile.id;persist(data);return profile;
}
export function switchProfile(id){const data=readData();if(!data.profiles.some(p=>p.id===id))throw new Error("That profile could not be found.");data.activeId=id;persist(data);return active(data)}
export function deleteProfile(id){const data=readData();if(data.profiles.length<=1)throw new Error("Keep at least one profile.");data.profiles=data.profiles.filter(p=>p.id!==id);if(data.activeId===id)data.activeId=data.profiles[0].id;persist(data);return readProfiles()}
export function readWatchlist(){const p=active();return Array.isArray(p.watchlist)?p.watchlist.filter(item=>item&&item.id&&["movie","tv"].includes(item.media_type)):[]}
export const isSaved=item=>readWatchlist().some(saved=>saved.id===item.id&&saved.media_type===item.media_type);
export function toggleSaved(item){
  const data=readData(),p=active(data),exists=p.watchlist.some(saved=>saved.id===item.id&&saved.media_type===item.media_type);
  p.watchlist=exists?p.watchlist.filter(saved=>!(saved.id===item.id&&saved.media_type===item.media_type)):[{id:item.id,media_type:item.media_type,title:item.title||item.name||"Untitled",poster_path:item.poster_path||null,backdrop_path:item.backdrop_path||null,overview:item.overview||"",vote_average:item.vote_average||0,release_date:item.release_date||item.first_air_date||"",genre_ids:item.genre_ids||[]},...p.watchlist];
  try{persist(data);return{saved:!exists,list:p.watchlist}}catch{throw new Error("Browser storage is unavailable. Check site storage permissions.")}
}
export function readHistory(){const p=active();return Array.isArray(p.history)?p.history:[]}
export function saveProgress(item,progress){
  if(!item?.id||!["movie","tv"].includes(item.media_type))return;
  const data=readData(),p=active(data),entry={id:item.id,media_type:item.media_type,title:item.title||"Untitled",poster_path:item.poster_path||null,backdrop_path:item.backdrop_path||null,overview:item.overview||"",genre_ids:Array.isArray(item.genre_ids)?item.genre_ids:[],duration:Number(progress.duration)||0,position:Number(progress.position)||0,season:Number(progress.season)||null,episode:Number(progress.episode)||null,updatedAt:Date.now(),completed:Boolean(progress.completed),started:Boolean(progress.started)||Number(progress.position)>15};
  p.history=p.history.filter(x=>!(x.id===entry.id&&x.media_type===entry.media_type&&x.season===entry.season&&x.episode===entry.episode));
  if(entry.started||entry.completed)p.history.unshift(entry);
  p.history=p.history.slice(0,100);persist(data);
}
export function markEpisodeWatched(item,progress){saveProgress(item,{...progress,started:true,completed:true,position:1,duration:1})}
export function clearHistory(){const data=readData();active(data).history=[];persist(data)}
export function clearWatchlist(){const data=readData();active(data).watchlist=[];persist(data)}
