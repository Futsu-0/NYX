const KEY="nyx.watchlist.v1";
const HISTORY_KEY="nyx.history.v1";
const AVATAR_KEY="nyx.avatar.v1";
const CUSTOM_AVATAR_KEY="nyx.avatar.custom.v1";
export const AVATARS=[{"id":"avatar-01","name":"Aiko","group":"Anime","style":"adventurer","seed":"NYX-Aiko","bg":"b6d8f5","emoji":"🌸"},{"id":"avatar-02","name":"Kaito","group":"Anime","style":"adventurer","seed":"NYX-Kaito","bg":"d5c5f4","emoji":"⚡"},{"id":"avatar-03","name":"Hana","group":"Anime","style":"lorelei","seed":"NYX-Hana","bg":"f6c7d5","emoji":"🌺"},{"id":"avatar-04","name":"Ren","group":"Anime","style":"adventurer","seed":"NYX-Ren","bg":"b8dfd2","emoji":"🗡️"},{"id":"avatar-05","name":"Noir","group":"Cinema","style":"lorelei","seed":"NYX-Noir","bg":"c9c8e8","emoji":"🎬"},{"id":"avatar-06","name":"Nova","group":"Cinema","style":"notionists","seed":"NYX-Nova","bg":"f0c7a9","emoji":"⭐"},{"id":"avatar-07","name":"Atlas","group":"Cinema","style":"notionists","seed":"NYX-Atlas","bg":"b9d6dc","emoji":"🎭"},{"id":"avatar-08","name":"Echo","group":"Cinema","style":"lorelei","seed":"NYX-Echo","bg":"e2c7a8","emoji":"🎞️"},{"id":"avatar-09","name":"Orbit","group":"Sci-fi","style":"bottts","seed":"NYX-Orbit","bg":"c7d0ef","emoji":"👾"},{"id":"avatar-10","name":"Pixel","group":"Sci-fi","style":"bottts","seed":"NYX-Pixel","bg":"b8dfd2","emoji":"🤖"},{"id":"avatar-11","name":"Ember","group":"Fantasy","style":"fun-emoji","seed":"NYX-Ember","bg":"f3c2a5","emoji":"🐉"},{"id":"avatar-12","name":"Frost","group":"Fantasy","style":"fun-emoji","seed":"NYX-Frost","bg":"c5d9f2","emoji":"🦊"}];
export function avatarImage(id){if(id==="custom")return readCustomAvatar();const avatar=AVATARS.find(item=>item.id===id)||AVATARS[0];return "https://api.dicebear.com/9.x/"+avatar.style+"/svg?seed="+encodeURIComponent(avatar.seed)+"&backgroundColor="+avatar.bg}
export function readCustomAvatar(){const value=localStorage.getItem(CUSTOM_AVATAR_KEY)||"";try{const url=new URL(value);return ["http:","https:"].includes(url.protocol)?url.href:""}catch{return ""}}
function readArray(key){try{const value=JSON.parse(localStorage.getItem(key)||"[]");return Array.isArray(value)?value:[]}catch{return[]}}
function emit(){if(typeof window!=="undefined")window.dispatchEvent(new Event("nyx:local-data-changed"))}
function readLegacy(){
 try{const data=JSON.parse(localStorage.getItem("nyx.profiles.v1")||"null");if(data&&Array.isArray(data.profiles)){const lists=data.profiles.flatMap(p=>Array.isArray(p.watchlist)?p.watchlist:[]),history=data.profiles.flatMap(p=>Array.isArray(p.history)?p.history:[]);return{lists,history}}}catch{}
 return{lists:[],history:[]}
}
function migrate(){
 if(localStorage.getItem("nyx.profiles.v1")!==null){
  const old=readLegacy(),lists=[...readArray(KEY),...old.lists],history=[...readArray(HISTORY_KEY),...old.history];
  const unique=(items,key)=>[...new Map(items.filter(x=>x&&x.id).map(x=>[key(x),x])).values()];
  localStorage.setItem(KEY,JSON.stringify(unique(lists,x=>x.media_type+":"+x.id)));
  localStorage.setItem(HISTORY_KEY,JSON.stringify(unique(history,x=>x.media_type+":"+x.id+":"+x.season+":"+x.episode).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0)).slice(0,100)));
  localStorage.removeItem("nyx.profiles.v1");
 }
}
migrate();
export function readWatchlist(){return readArray(KEY).filter(x=>x&&x.id&&["movie","tv"].includes(x.media_type))}
export const isSaved=item=>readWatchlist().some(x=>x.id===item.id&&x.media_type===item.media_type);
export function toggleSaved(item){
 const list=readWatchlist(),exists=list.some(x=>x.id===item.id&&x.media_type===item.media_type),next=exists?list.filter(x=>!(x.id===item.id&&x.media_type===item.media_type)):[{id:item.id,media_type:item.media_type,title:item.title||item.name||"Untitled",poster_path:item.poster_path||null,backdrop_path:item.backdrop_path||null,overview:item.overview||"",vote_average:item.vote_average||0,release_date:item.release_date||item.first_air_date||"",genre_ids:item.genre_ids||[]},...list];
 localStorage.setItem(KEY,JSON.stringify(next));emit();return{saved:!exists,list:next};
}
export function readHistory(){return readArray(HISTORY_KEY)}
export function saveProgress(item,progress){
 if(!item?.id||!["movie","tv"].includes(item.media_type))return;
 const entry={id:item.id,media_type:item.media_type,title:item.title||item.name||"Untitled",poster_path:item.poster_path||null,backdrop_path:item.backdrop_path||null,overview:item.overview||"",year:item.release_date||item.first_air_date||item.year||"",genre_ids:Array.isArray(item.genre_ids)?item.genre_ids:[],duration:Number(progress.duration)||0,position:Number(progress.position)||0,season:Number(progress.season)||null,episode:Number(progress.episode)||null,updatedAt:Date.now(),completed:Boolean(progress.completed),started:Boolean(progress.started)||Number(progress.position)>0};
 const history=readHistory().filter(x=>!(x.id===entry.id&&x.media_type===entry.media_type&&x.season===entry.season&&x.episode===entry.episode));
 if(entry.started||entry.completed)history.unshift(entry);
 localStorage.setItem(HISTORY_KEY,JSON.stringify(history.slice(0,100)));emit();
}
export function markEpisodeWatched(item,progress){saveProgress(item,{...progress,started:true,completed:true,position:1,duration:1})}
export function clearHistory(){localStorage.setItem(HISTORY_KEY,"[]");emit()}
export function clearWatchlist(){localStorage.setItem(KEY,"[]");emit()}
export function readAvatar(){return localStorage.getItem(AVATAR_KEY)||"avatar-01"}
export function setAvatar(value){if(value!=="custom"&&!/^avatar-(0[1-9]|1[0-2])$/.test(value))return;localStorage.setItem(AVATAR_KEY,value);emit()}
export function setCustomAvatar(value){let url;try{url=new URL(String(value).trim())}catch{return false}if(!["http:","https:"].includes(url.protocol))return false;localStorage.setItem(CUSTOM_AVATAR_KEY,url.href);localStorage.setItem(AVATAR_KEY,"custom");emit();return true}

export function updateHistoryYear(id,mediaType,year){
 if(!id||!["movie","tv"].includes(mediaType)||!/^\d{4}$/.test(String(year)))return;
 const history=readHistory();
 let changed=false;
 const next=history.map(item=>{if(item.id===id&&item.media_type===mediaType&&item.year!==year){changed=true;return{...item,year}}return item});
 if(changed)localStorage.setItem(HISTORY_KEY,JSON.stringify(next));
}
