import { tmdb, posterUrl, titleOf, yearOf, mediaTypeOf, hasApiKey } from "./api.js";
import { readWatchlist, isSaved, toggleSaved, readHistory, saveProgress, markEpisodeWatched, clearHistory, clearWatchlist, updateHistoryYear, readAvatar, avatarImage, AVATARS } from "./storage.js";
import { mountAccountPanel } from "./account.js";

const root=document.querySelector("#app"),toast=document.querySelector("#toast");
let searchTimer,searchSequence=0,navigationSequence=0,toastTimer,heroTimer,serviceState=null,currentRouteHash=location.hash,detailReturnHash="#home";
const routes={home,watchlist,history:historyPage,historyPage,settings:about,about,support,account};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

if(["stremio","febbox"].includes(localStorage.getItem("nyx.player.provider")))localStorage.setItem("nyx.player.provider","ovidads");

const config={accent:localStorage.getItem("nyx.accent")||"violet",density:localStorage.getItem("nyx.density")||"comfortable",motion:localStorage.getItem("nyx.motion")!=="off"};
const providers=[["Netflix",8,"netflix"],["Prime Video",9,"primevideo"],["Disney+",337,"disneyplus"],["Apple TV+",350,"appletv"],["Max",1899,"max"],["Hulu",15,"hulu"],["Paramount+",531,"paramountplus"],["Crunchyroll",283,"crunchyroll"]];
const studios=[["Marvel",420,"marvel"],["Warner Bros.",174,"warnerbros"],["Universal",33,"universalpictures"],["Pixar",3,"pixar"],["20th Century",25,"20thcenturystudios"],["Sony Pictures",34,"sonypictures"]];
const genres={movie:[["Action",28],["Adventure",12],["Animation",16],["Comedy",35],["Crime",80],["Drama",18],["Fantasy",14],["Horror",27],["Mystery",9648],["Romance",10749],["Science Fiction",878],["Thriller",53]],tv:[["Action & Adventure",10759],["Animation",16],["Comedy",35],["Crime",80],["Documentary",99],["Drama",18],["Family",10751],["Mystery",9648],["Sci-Fi & Fantasy",10765]]};
const THEMES={violet:["Default","#b9a5ff","#050506","#10525c"]};
function applyTheme(){const [,accent,bg,glow]=THEMES[config.accent]||THEMES.violet,el=document.documentElement;const rgb=accent.match(/\w\w/g).map(h=>parseInt(h,16)).join(",");[["--accent",accent],["--accent-rgb",rgb],["--bg",bg],["--glow",glow]].forEach(([k,v])=>el.style.setProperty(k,v))}
function applyPrefs(){applyTheme();document.documentElement.dataset.accent=config.accent;document.documentElement.dataset.density=config.density;document.documentElement.dataset.motion=config.motion?"on":"off"}

applyPrefs();
window.addEventListener("nyx:cloud-data-restored",()=>{config.accent=localStorage.getItem("nyx.accent")||"violet";config.density=localStorage.getItem("nyx.density")||"comfortable";config.motion=localStorage.getItem("nyx.motion")!=="off";applyPrefs()});
function notify(s){toast.textContent=s;toast.classList.add("visible");clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove("visible"),2200)}
window.addEventListener("nyx:toast",event=>{if(event.detail)notify(event.detail)});
function updateTopbarAvatar(){
 const host=document.querySelector("#topbar-avatar");if(!host)return;
 const selected=readAvatar(),avatar=AVATARS.find(item=>item.id===selected)||AVATARS[0],src=avatarImage(selected);
 host.innerHTML='<span class="topbar-avatar-fallback">'+(selected==="custom"?"✦":avatar.emoji)+'</span>';
 if(src){const img=document.createElement("img");img.alt="";img.loading="eager";img.src=src;img.addEventListener("error",()=>img.remove(),{once:true});host.append(img)}
}
updateTopbarAvatar();
window.addEventListener("nyx:local-data-changed",updateTopbarAvatar);
window.addEventListener("nyx:cloud-data-restored",updateTopbarAvatar);
function setPage(html,title,navId=navigationSequence){if(navId!==navigationSequence)return;clearInterval(heroTimer);root.innerHTML=html;document.title=title+" — NYX";document.querySelectorAll("[data-route]").forEach(a=>{const on=a.dataset.route===(location.hash.slice(1).split("/")[0]||"home");a.classList.toggle("active",on);if(on)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current")});updateShelfEdges(root);root.querySelectorAll("img").forEach(i=>{if(i.complete&&i.naturalWidth)i.classList.add("is-loaded")});enhanceDetail();enhancePlayer();window.scrollTo({top:0,behavior:"auto"})}
function updateShelfEdges(scope=document){scope.querySelectorAll(".media-row-wrap").forEach(wrap=>{const row=wrap.querySelector(".media-row");if(!row)return;let userMoved=false;row.scrollLeft=0;const update=()=>{const max=Math.max(0,row.scrollWidth-row.clientWidth);wrap.classList.toggle("can-left",userMoved&&row.scrollLeft>4);wrap.classList.toggle("can-right",max-row.scrollLeft>4)};const markUserMove=()=>{userMoved=true;update()};row.addEventListener("wheel",event=>{if(Math.abs(event.deltaX)>0||event.shiftKey)markUserMove()},{passive:true});row.addEventListener("touchstart",markUserMove,{passive:true});row.addEventListener("pointerdown",markUserMove,{passive:true});row.addEventListener("keydown",event=>{if(["ArrowRight","ArrowLeft","Home","End","PageDown","PageUp"].includes(event.key))markUserMove()});update();let edgeRaf=0;row.addEventListener("scroll",()=>{if(edgeRaf)return;edgeRaf=requestAnimationFrame(()=>{edgeRaf=0;update()})},{passive:true});if(typeof ResizeObserver!=="undefined"){const observer=new ResizeObserver(update);observer.observe(row);observer.observe(wrap)}})}
function loading(){return '<div class="loading-stage" role="status" aria-label="Loading"><span class="load-line"></span><small class="load-text">Loading</small></div>'}
function errorHTML(e){return `<div class="state-panel error-panel"><h2>Couldn’t load that</h2><p>${esc(e.message)}</p><button class="button button-secondary" onclick="location.reload()">Try again</button></div>`}
function setup(){return `<section class="setup-panel"><span class="eyebrow">ONE-TIME SETUP</span><h2>Connect NYX to TMDB</h2><p>Copy config.example.js to config.js and add your TMDB API key.</p><p class="notice">Browser-side keys are visible to visitors. Use a server-side proxy for public deployment.</p></section>`}
function card(x){const type=mediaTypeOf(x),poster=posterUrl(x.poster_path),name=titleOf(x);return `<a class="media-card" href="#title/${type}/${x.id}" aria-label="Details for ${esc(name)}"><span class="poster-wrap">${poster?`<img loading="lazy" decoding="async" src="${poster}" alt="">`:'<span class="poster-fallback">NYX</span>'}<span class="rating">${x.vote_average?Number(x.vote_average).toFixed(1):"NR"}</span></span><span class="card-title">${esc(name)}</span><span class="card-meta">${esc(yearOf(x))} · ${type==="tv"?"Series":"Film"}</span></a>`}
function section(name,items){return `<section class="content-section"><div class="section-heading"><h2>${name}</h2></div><div class="media-row-wrap"><div class="media-row">${items.map(card).join("")}</div></div></section>`}
// ---------- Search: instant local matches + TMDB, split into Movies / Series ----------
const searchCache=new Map();let catalogueIndex=null,catalogueLoading=null;
const norm=v=>String(v||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9 ]+/g," ").replace(/\s+/g," ").trim();
// A small in-memory catalogue of popular titles so 1-3 letters already match ("aven" -> Avengers).
function loadCatalogueIndex(){
 if(catalogueLoading)return catalogueLoading;
 if(!hasApiKey())return Promise.resolve([]);
 const jobs=[];
 for(let p=1;p<=5;p++)jobs.push(["movie","/movie/popular",p],["tv","/tv/popular",p]);
 for(let p=1;p<=3;p++)jobs.push(["movie","/movie/top_rated",p],["tv","/tv/top_rated",p]);
 jobs.push(["movie","/trending/movie/week",1],["tv","/trending/tv/week",1],["tv","/discover/tv",1]);
 catalogueLoading=Promise.all(jobs.map(([type,path,page])=>tmdb(path,type==="tv"&&path==="/discover/tv"?{page,with_genres:16,with_original_language:"ja",sort_by:"popularity.desc"}:{page}).then(d=>(d.results||[]).map(x=>({...x,media_type:type}))).catch(()=>[]))).then(lists=>{
  const seen=new Map();
  lists.flat().forEach(x=>{if(!x||!x.id)return;const key=x.media_type+":"+x.id;if(!seen.has(key))seen.set(key,{...x,_n:norm(titleOf(x))})});
  catalogueIndex=[...seen.values()];return catalogueIndex;
 });
 return catalogueLoading;
}
function matchScore(item,qn,words){
 const t=item._n||(item._n=norm(titleOf(item)));if(!t)return 0;
 if(t===qn)return 100;if(t.startsWith(qn))return 85;
 const tw=t.split(" ");
 if(words.every(w=>tw.some(x=>x.startsWith(w))))return 60;
 if(t.includes(qn))return 45;
 if(words.every(w=>t.includes(w)))return 30;
 return 0;
}
function splitResults(map){
 const all=[...map.values()].sort((a,b)=>b._r-a._r);
 return {movies:all.filter(x=>x.media_type==="movie").slice(0,30),series:all.filter(x=>x.media_type==="tv").slice(0,30),firstType:all[0]?all[0].media_type:"movie"};
}
async function searchCatalogue(query,onPartial){
 const q=query.trim(),qn=norm(q),empty={movies:[],series:[],firstType:"movie"};
 if(!qn)return empty;
 if(searchCache.has(qn))return searchCache.get(qn);
 const words=qn.split(" "),found=new Map();
 const add=(item,minScore,base)=>{
  if(!item||!item.id)return;
  const score=Math.max(matchScore(item,qn,words),base);if(score<minScore)return;
  const key=item.media_type+":"+item.id,rank=score*1000+(item.poster_path?500:0)+Math.min(item.popularity||0,499),prev=found.get(key);
  if(!prev||prev._r<rank)found.set(key,{...item,_r:rank});
 };
 const addLocal=()=>catalogueIndex.forEach(x=>add(x,30,0));
 let localDone=false;
 if(catalogueIndex){addLocal();localDone=true;if(found.size&&onPartial)onPartial(splitResults(found))}
 else loadCatalogueIndex();
 if(qn.length<2){return found.size?splitResults(found):empty}
 let failed=0;
 const fetchType=(type,term,page)=>tmdb("/search/"+type,{query:term,include_adult:"false",page}).then(d=>(d.results||[]).map(x=>({...x,media_type:type}))).catch(()=>{failed++;return []});
 const jobs=[fetchType("movie",q,1),fetchType("tv",q,1)];
 if(qn.length>=3)jobs.push(fetchType("movie",q,2),fetchType("tv",q,2));
 // "harry pot": TMDB handles whole words best, so also search the finished words and keep titles that start with what was typed.
 const lead=words.length>1?words.slice(0,-1).join(" "):"",leadJobs=lead?[fetchType("movie",lead,1),fetchType("tv",lead,1),fetchType("movie",lead,2),fetchType("tv",lead,2)]:[];
 const [main,leads]=await Promise.all([Promise.all(jobs),Promise.all(leadJobs)]);
 if(failed>=jobs.length+leadJobs.length&&!found.size)throw new Error("Couldn’t reach the catalogue. Check your connection and try again.");
 main.flat().forEach(x=>add(x,10,10));
 leads.flat().forEach(x=>add(x,60,0));
 if(!localDone&&catalogueIndex)addLocal();
 const result=found.size?splitResults(found):empty;
 if(catalogueIndex)searchCache.set(qn,result);
 return result;
}
const SHELF_DEFS=[["movie","Movies"],["tv","Series"]];
const ghostCards=(n,cls)=>Array.from({length:n},()=>'<span class="media-card '+cls+'" aria-hidden="true"><span class="poster-wrap"></span><span class="card-title">&nbsp;</span><span class="card-meta">&nbsp;</span></span>').join("");
// Both shelves always exist in a fixed order with fixed-height cards, so nothing moves while results stream in.
function paintSearch(host,res,q){
 let wrap=host.querySelector(".search-split");
 if(!wrap){
  host.innerHTML='<div class="search-split">'+SHELF_DEFS.map(([k,n])=>'<section class="content-section search-shelf" data-shelf="'+k+'"><div class="section-heading"><h2>'+n+'</h2><span></span></div><div class="media-row-wrap"><div class="media-row">'+ghostCards(8,"is-skeleton")+'</div></div></section>').join("")+'</div>';
  wrap=host.querySelector(".search-split");updateShelfEdges(wrap);
 }
 if(!res)return;
 SHELF_DEFS.forEach(([k])=>{
  const list=k==="movie"?res.movies:res.series,sec=wrap.querySelector('[data-shelf="'+k+'"]'),row=sec.querySelector(".media-row"),sig=list.length?list.map(x=>x.id).join(","):"empty:"+q;
  sec.querySelector(".section-heading span").textContent=list.length?list.length+(list.length===1?" match":" matches"):"";
  if(row.dataset.sig===sig)return;
  row.dataset.sig=sig;row.scrollLeft=0;
  row.innerHTML=list.length?list.map(card).join(""):ghostCards(2,"is-ghost")+'<p class="search-empty-row">'+(q.trim().length<2?"Keep typing to see matches.":"No "+(k==="movie"?"movies":"series")+" match “"+esc(q)+"”.")+'</p>';
  row.dispatchEvent(new Event("scroll"));
 });
}
// The embedded player does not report its position, so estimate it from time spent on the player page.
let watchTimer;
function trackWatch(item,season,episode,duration){
 clearInterval(watchTimer);
 let position=readHistory().find(h=>h.id===item.id&&h.media_type===item.media_type&&(h.season||null)===(season||null)&&(h.episode||null)===(episode||null))?.position||1;
 const save=()=>saveProgress(item,{started:true,position,duration,season,episode});
 save();
 const route=location.hash;
 watchTimer=setInterval(()=>{if(location.hash!==route){clearInterval(watchTimer);return}if(document.visibilityState==="visible"){position=Math.min(duration,position+15);save()}},15000);
}
function enhanceDetail(){
 const page=document.querySelector(".detail-page");if(!page)return;
 const section=page.querySelector(".trailer-section"),frame=section?.querySelector("iframe"),actions=page.querySelector(".detail-actions");
 if(frame&&actions){
  const src=frame.src,dialog=document.createElement("dialog");dialog.className="trailer-dialog";
  dialog.innerHTML='<button type="button" aria-label="Close trailer">✕</button>';dialog.append(frame);frame.removeAttribute("src");frame.removeAttribute("loading");page.append(dialog);
  const open=Object.assign(document.createElement("button"),{type:"button",className:"button button-secondary",textContent:"Watch trailer"});const serverMenu=actions.querySelector(".detail-server-menu");if(serverMenu)actions.insertBefore(open,serverMenu);else actions.append(open);
  open.addEventListener("click",()=>{frame.src=src;dialog.showModal()});
  dialog.querySelector("button").addEventListener("click",()=>dialog.close());dialog.addEventListener("close",()=>frame.removeAttribute("src"));
  window.addEventListener("hashchange",()=>dialog.close(),{once:true});
 }
 section?.remove();
}
// Playback route contains only the embedded video surface.
function enhancePlayer(){const page=document.querySelector(".playback-page");if(page)page.querySelectorAll(":scope > :not(.cinema-player)").forEach(node=>node.remove())}

function driftCast(){
 const row=document.querySelector(".detail-page .cast-grid");
 if(!row||!config.motion||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
 if(row.scrollWidth<=row.clientWidth+20)return;
 const cards=[...row.children];
 cards.forEach(card=>{const copy=card.cloneNode(true);copy.setAttribute("aria-hidden","true");copy.querySelectorAll("a,button").forEach(el=>el.tabIndex=-1);row.append(copy)});
 let paused=false,position=0,last=performance.now();
 ["pointerenter","focusin","touchstart"].forEach(n=>row.addEventListener(n,()=>paused=true,{passive:true}));
 ["pointerleave","focusout","touchend"].forEach(n=>row.addEventListener(n,()=>paused=false,{passive:true}));
 const step=now=>{
  if(!row.isConnected)return;
  const loop=row.children[cards.length].offsetLeft-row.children[0].offsetLeft;
  if(paused)position=row.scrollLeft;else{position=(position+Math.min(now-last,50)*.03)%loop;row.scrollLeft=position}
  last=now;requestAnimationFrame(step);
 };
 requestAnimationFrame(step);
}
function continueSection(){
 const sorted=readHistory().filter(item=>item.started&&!item.completed).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
 // Keep one Continue Watching card per title; the newest episode entry wins.
 const latestByTitle=new Map();
 sorted.forEach(item=>{const key=item.media_type+":"+item.id;if(!latestByTitle.has(key))latestByTitle.set(key,item)});
 const history=[...latestByTitle.values()];
 if(!history.length)return "";
 return `<section class="content-section continue-section"><div class="section-heading"><div><span class="eyebrow">PICK UP WHERE YOU LEFT OFF</span><h2>Continue watching</h2></div><button class="text-action" id="clear-history">Clear history</button></div><div class="media-row-wrap"><div class="media-row continue-row">${history.slice(0,12).map(item=>{const progress=item.duration>0?Math.min(96,Math.max(3,item.position/item.duration*100)):0,art=posterUrl(item.backdrop_path||item.poster_path,"w780"),episode=item.media_type==="tv"&&item.season?"S"+item.season+" · E"+item.episode:"";return `<article class="continue-card"><a class="continue-landscape" href="#play/${item.media_type}/${item.id}" aria-label="Resume ${esc(item.title)}" style="${art?"--continue-art:url('"+art+"')":""}"><span class="continue-landscape-shade"></span><span class="continue-landscape-copy"><strong>${esc(item.title)}</strong><small>${esc(episode|| (item.media_type==="tv"?"Series":"Movie"))}</small></span>${item.duration>60?`<span class="continue-progress" role="progressbar" aria-label="Approximate progress" aria-valuenow="${Math.round(progress)}"><i style="width:${progress}%"></i></span>`:""}</a><a class="continue-details-button" href="#title/${item.media_type}/${item.id}" aria-label="More details for ${esc(item.title)}" title="More details"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="1.8" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="1.8" fill="currentColor" stroke="none"/></svg></a></article>`}).join("")}</div></div></section>`;
}
function activateHero(picks){let active=0;const slides=[...document.querySelectorAll("[data-hero-slide]")];const dots=[...document.querySelectorAll("[data-hero-to]")];const show=i=>{if(!slides.length)return;active=(i+picks.length)%picks.length;slides.forEach((s,n)=>s.classList.toggle("is-active",n===active));dots.forEach((d,n)=>d.classList.toggle("active",n===active));const count=document.querySelector("[data-hero-count]");if(count)count.textContent=String(active+1).padStart(2,"0")};dots.forEach(d=>d.addEventListener("click",()=>{show(Number(d.dataset.heroTo));start()}));document.querySelector("[data-hero-prev]")?.addEventListener("click",()=>{show(active-1);start()});document.querySelector("[data-hero-next]")?.addEventListener("click",()=>{show(active+1);start()});function start(){clearInterval(heroTimer);if(config.motion&&picks.length>1)heroTimer=setInterval(()=>show(active+1),8000)}show(0);start()}
async function home(){
 const navId=++navigationSequence;setPage(loading(),"Discover",navId);
 if(!hasApiKey()){setPage(setup(),"Setup",navId);return}
 try{
  const list=(path,extra)=>tmdb(path,{page:1,...extra}).catch(()=>({results:[]}));
  const editorIds=[693134,872585,545611,569094,792307,666277,414906,438631];
  const editorPromise=Promise.all(editorIds.map(id=>tmdb("/movie/"+id).catch(()=>null))).then(r=>r.filter(x=>x&&x.id)).catch(()=>[]);
  const firstTaste=readHistory().slice().sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0))[0]||null;
  const similarPromise=firstTaste?tmdb("/"+(firstTaste.media_type==="tv"?"tv":"movie")+"/"+firstTaste.id+"/similar",{page:1}).then(d=>(d.results||[]).slice(0,20)).catch(()=>[]):Promise.resolve([]);
  const [trendMovies,trendShows,popMovies,popShows,anime,acclaimed]=await Promise.all([list("/trending/movie/week"),list("/trending/tv/week"),list("/movie/popular"),list("/tv/popular"),list("/discover/tv",{with_genres:16,with_original_language:"ja",sort_by:"popularity.desc"}),list("/movie/top_rated")]);
  if(navId!==navigationSequence)return;
  const history=readHistory().filter(item=>item.started).sort((a,b)=>b.updatedAt-a.updatedAt);
  const editorPicks=await editorPromise;
  if(navId!==navigationSequence)return;
  const categoryHistory=readHistory().slice().sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
  let tasteIndex=0,activeTaste=categoryHistory[0]||null,similar=[];
  const loadSimilar=async item=>{if(!item)return [];const data=await tmdb("/"+(item.media_type==="tv"?"tv":"movie")+"/"+item.id+"/similar",{page:1});return (data.results||[]).slice(0,20)};
  if(activeTaste)similar=await similarPromise;
  const shelf=(name,items)=>section(name,items||[]);
  const recommendation=()=>activeTaste&&similar.length?'<section class="content-section recommendation-section"><div class="section-heading recommendation-heading"><div><h2>Because You Watched: '+esc(activeTaste.title)+'</h2></div><button type="button" class="recommendation-change" id="change-recommendation" aria-label="Pick another title" title="Pick another title"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6M20 4v7h-7"/></svg></button></div><div class="media-row-wrap"><div class="media-row recommendation-row">'+similar.map(card).join("")+'</div></div></section>':"";
  const shelves=()=>shelf("Editor's Picks",editorPicks)+shelf("Trending Movies",trendMovies.results)+shelf("Trending Series",trendShows.results)+shelf("Popular Movies",popMovies.results)+shelf("Popular Series",popShows.results)+shelf("Anime",anime.results)+shelf("Critically Acclaimed",acclaimed.results);
  let homeSearchSequence=0,homeSearchTimer;
  const searchHomeContent=async query=>{const q=query.trim(),seq=++homeSearchSequence;const host=document.querySelector(".home-search-results"),normal=document.querySelector(".home-default-content");if(!host||!normal)return;if(!q){host.hidden=true;host.innerHTML="";normal.hidden=false;return}normal.hidden=true;host.hidden=false;if(!host.querySelector(".search-split"))paintSearch(host,null,"");try{const res=await searchCatalogue(q,partial=>{if(seq===homeSearchSequence&&host.isConnected)paintSearch(host,partial,q)});if(seq!==homeSearchSequence||!host.isConnected)return;paintSearch(host,res,q);}catch(e){if(seq===homeSearchSequence&&host.isConnected)host.innerHTML=errorHTML(e)}};
  const HERO_WORDS=[["story","#1b7f8f"],["thriller","#8a2433"],["comfort show","#a8651f"],["obsession","#6a32a0"],["late-night watch","#274a9c"],["weekend binge","#1f8060"]];
  const HERO_MOODS=[
   {label:"Mind-bending",path:"/discover/movie",params:{with_genres:"878|9648",vote_average_gte:7}},
   {label:"Edge of your seat",path:"/discover/movie",params:{with_genres:"53|80",vote_average_gte:7}},
   {label:"Cozy night",path:"/discover/movie",params:{with_genres:"35|10749|10751",vote_average_gte:6.8}},
   {label:"Feel-good",path:"/discover/movie",params:{with_genres:"35|16|10751",vote_average_gte:7}},
   {label:"Cry a little",path:"/discover/movie",params:{with_genres:"18,10749",vote_average_gte:7.2}},
   {label:"Under 95 min",path:"/discover/movie",params:{with_runtime_lte:95,with_runtime_gte:60,vote_average_gte:6.8}},
   {label:"Anime",path:"/discover/tv",params:{with_genres:"16",with_original_language:"ja",vote_average_gte:7.3}}
  ];
  const wallPosters=[...trendMovies.results,...trendShows.results].filter(x=>x&&x.poster_path).slice(0,24);
  const wallRow=(items,dur,dir)=>{const imgs=items.map(x=>'<img src="'+posterUrl(x.poster_path,"w185")+'" alt="" loading="lazy" decoding="async">').join("");return '<div class="hero-wall-row"><div class="hero-wall-track" style="--dur:'+dur+'s;--dir:'+dir+'">'+imgs+imgs+'</div></div>'};
  const heroWall=wallPosters.length>=12?'<div class="hero-wall" aria-hidden="true">'+wallRow(wallPosters.slice(0,8),95,"normal")+wallRow(wallPosters.slice(8,16),120,"reverse")+wallRow(wallPosters.slice(16,24).length>=6?wallPosters.slice(16,24):wallPosters.slice(0,8),105,"normal")+'</div>':"";
  const heroMarkup='<section class="nyx-search-container" id="nyx-hero">'+heroWall+'<h1>Find your next<br>favourite <span class="hero-word" id="hero-word">story</span>.</h1><div class="hero-search-stack"><form class="nyx-home-search" id="home-search-form"><span aria-hidden="true">⌕</span><input id="home-search-input" type="search" placeholder="What do you want to watch?" autocomplete="off" aria-label="Search movies and TV shows"><button type="submit">Search</button></form><div class="hero-moods" role="group" aria-label="Browse by mood">'+HERO_MOODS.map((m,i)=>'<button type="button" class="hero-mood" data-mood="'+i+'">'+esc(m.label)+'</button>').join("")+'<button type="button" class="hero-mood hero-surprise" id="hero-surprise">✦ Surprise me</button></div></div></section>';
  setPage('<div class="discovery-home">'+heroMarkup+'<div class="home-search-results" hidden></div><div class="home-default-content">'+continueSection()+shelves()+recommendation()+'</div></div>',"Discover",navId);
  document.querySelector("#clear-history")?.addEventListener("click",()=>{if(confirm("Clear your watch history?")){clearHistory();home()}});
  // Older watch-history entries predate year persistence; fill their year from TMDB once and cache it.
  const yearJobs=readHistory().filter(item=>item.started&&!item.completed&&!String(item.year||item.release_date||item.first_air_date||"").slice(0,4)).slice(0,12);
  yearJobs.forEach(async item=>{try{const detail=await tmdb("/"+(item.media_type==="tv"?"tv":"movie")+"/"+encodeURIComponent(item.id));const year=(detail.release_date||detail.first_air_date||"").slice(0,4);if(!year)return;updateHistoryYear(item.id,item.media_type,year);const label=document.querySelector('[data-history-year="'+item.media_type+':'+item.id+'"]');if(label)label.textContent=year+" · "+(item.media_type==="tv"?"Series":"Movie")+(item.media_type==="tv"&&item.season?" · S"+item.season+" E"+item.episode:"")}catch{}});
  const homeSearchInput=document.querySelector("#home-search-input");homeSearchInput?.addEventListener("focus",()=>loadCatalogueIndex(),{once:true});document.querySelector("#home-search-form")?.addEventListener("pointerenter",()=>loadCatalogueIndex(),{once:true,passive:true});
  document.querySelector("#home-search-form")?.addEventListener("submit",event=>{event.preventDefault();if(homeSearchInput?.value.trim())searchHomeContent(homeSearchInput.value)});
  homeSearchInput?.addEventListener("input",()=>{clearTimeout(homeSearchTimer);if(homeSearchInput.value.trim()){const normal=document.querySelector(".home-default-content"),host=document.querySelector(".home-search-results");if(normal)normal.hidden=true;if(host){host.hidden=false;if(!host.querySelector(".search-split"))paintSearch(host,null,"")}}homeSearchTimer=setTimeout(()=>searchHomeContent(homeSearchInput.value),140)});
  const bindRecommendation=()=>{const button=document.querySelector("#change-recommendation");if(!button)return;button.onclick=async()=>{if(categoryHistory.length<2){notify("Watch more titles to rotate these recommendations.");return}tasteIndex=(tasteIndex+1)%categoryHistory.length;activeTaste=categoryHistory[tasteIndex];button.disabled=true;try{similar=await loadSimilar(activeTaste);const host=document.querySelector(".recommendation-section");if(host)host.outerHTML=recommendation();bindRecommendation()}catch{notify("Couldn't refresh recommendations.")}finally{const next=document.querySelector("#change-recommendation");if(next)next.disabled=false}}};
  bindRecommendation();
  {
   const hero=document.querySelector("#nyx-hero"),wordEl=document.querySelector("#hero-word"),reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
   const host=()=>document.querySelector(".home-search-results"),normal=()=>document.querySelector(".home-default-content");
   const clearMoods=()=>document.querySelectorAll(".hero-mood").forEach(b=>b.classList.remove("is-active"));
   const resetHome=()=>{homeSearchSequence++;const h=host(),n=normal();if(h){h.hidden=true;h.innerHTML=""}if(n)n.hidden=false};
   const runMood=async(m,shuffle)=>{
    const seq=++homeSearchSequence,h=host(),n=normal();if(!h||!n)return;
    n.hidden=true;h.hidden=false;h.innerHTML=loading();
    try{
     const page=shuffle?1+Math.floor(Math.random()*5):1,params={include_adult:"false","vote_count.gte":400,sort_by:"popularity.desc",page};
     Object.entries(m.params).forEach(([k,v])=>{params[k.replace(/_(gte|lte)$/,".$1")]=v});
     const data=await tmdb(m.path,params);if(seq!==homeSearchSequence||!h.isConnected)return;
     const items=(data.results||[]).filter(x=>x.poster_path);
     h.innerHTML=items.length?'<section class="content-section home-live-search-results"><div class="section-heading"><h2>'+esc(m.label)+'</h2><button type="button" class="recommendation-change" id="mood-shuffle" aria-label="Show different picks" title="Show different picks">↻</button></div><div class="search-overlay-grid">'+items.slice(0,24).map(card).join("")+'</div></section>':'<p class="muted home-search-empty">Nothing found for this mood.</p>';
     document.querySelector("#mood-shuffle")?.addEventListener("click",()=>runMood(m,true));
    }catch(e){if(seq===homeSearchSequence&&h.isConnected)h.innerHTML=errorHTML(e)}
   };
   document.querySelectorAll("[data-mood]").forEach(btn=>btn.addEventListener("click",()=>{
    const active=btn.classList.contains("is-active");clearMoods();
    if(active){resetHome();return}
    btn.classList.add("is-active");if(homeSearchInput)homeSearchInput.value="";runMood(HERO_MOODS[Number(btn.dataset.mood)],false);
   }));
   homeSearchInput?.addEventListener("input",clearMoods);
   document.querySelector("#hero-surprise")?.addEventListener("click",async e=>{
    const btn=e.currentTarget;btn.disabled=true;
    try{
     const kind=Math.random()<.65?"movie":"tv",page=1+Math.floor(Math.random()*8);
     const data=await tmdb("/discover/"+kind,{include_adult:"false","vote_count.gte":kind==="movie"?1500:800,"vote_average.gte":7.2,sort_by:"popularity.desc",page});
     const items=(data.results||[]).filter(x=>x&&x.id);const pick=items[Math.floor(Math.random()*items.length)];
     if(pick)location.hash="#title/"+kind+"/"+pick.id;else notify("Couldn't pick one right now.");
    }catch{notify("Couldn't pick one right now.")}finally{btn.disabled=false}
   });
   if(hero&&typeof IntersectionObserver!=="undefined"){
    const io=new IntersectionObserver(([entry])=>hero.classList.toggle("is-offscreen",!entry.isIntersecting),{rootMargin:"60px"});
    io.observe(hero);window.addEventListener("hashchange",()=>io.disconnect(),{once:true});
   }
   if(hero&&wordEl&&!reduce){
    let i=0;hero.style.setProperty("--hero-tint",HERO_WORDS[0][1]);
    const timer=setInterval(()=>{
     if(!hero.isConnected){clearInterval(timer);return}
     if(document.hidden||hero.classList.contains("is-offscreen")||document.activeElement===homeSearchInput)return;
     wordEl.animate([{opacity:1,transform:"translateY(0)"},{opacity:0,transform:"translateY(-.35em)"}],{duration:260,fill:"forwards"}).onfinish=()=>{
      i=(i+1)%HERO_WORDS.length;wordEl.textContent=HERO_WORDS[i][0];hero.style.setProperty("--hero-tint",HERO_WORDS[i][1]);
      wordEl.animate([{opacity:0,transform:"translateY(.35em)"},{opacity:1,transform:"translateY(0)"}],{duration:340,fill:"forwards",easing:"ease-out"});
     };
    },2900);
    // The hero no longer drifts toward the cursor; it stays put.
   }
  }
  document.querySelector(".view-more")?.addEventListener("click",async event=>{event.preventDefault();const link=event.currentTarget,row=link.closest(".recommendation-section")?.querySelector(".recommendation-row");if(!row||!activeTaste)return;link.textContent="Loading…";try{const data=await tmdb("/"+(activeTaste.media_type==="tv"?"tv":"movie")+"/"+activeTaste.id+"/similar",{page:2});const items=data.results||[];row.insertAdjacentHTML("beforeend",items.map(card).join(""));link.textContent=items.length?"View more →":"No more titles"}catch{link.textContent="Try again →"}});
 }catch(e){if(navId===navigationSequence)setPage(errorHTML(e),"Discover",navId)}
}

function historyPage(){
 const items=readHistory().sort((a,b)=>b.updatedAt-a.updatedAt);
 const cards=items.map(item=>'<a class="media-card history-card" href="#play/'+item.media_type+'/'+item.id+'"><span class="poster-wrap">'+(item.poster_path?'<img loading="lazy" decoding="async" src="'+posterUrl(item.poster_path)+'" alt="">':'<span class="poster-fallback">NYX</span>')+'<span class="continue-play">▶</span></span><span class="card-title">'+esc(item.title)+'</span><span class="card-meta">'+(item.media_type==="tv"&&item.season?'S'+item.season+' · E'+item.episode+' · ':'')+(item.completed?'Completed':'In progress')+'</span></a>').join("");
 setPage('<section class="page-heading"><span class="eyebrow">YOUR RECENT ACTIVITY</span><h1>Watch History<span>.</span></h1><p>Pick up a title again or revisit something you watched before.</p></section>'+(items.length?'<div class="results-grid history-grid">'+cards+'</div>':'<div class="state-panel"><h2>Your history is clear.</h2><p>Titles you start watching will appear here, ready to continue.</p><a class="button" href="#home">Back to Discover</a></div>'),"Watch History");
}


async function studioCollection(name,id){const navId=navigationSequence;setPage(loading(),"Studio",navId);try{const [m,t]=await Promise.all([tmdb("/discover/movie",{with_companies:id,sort_by:"popularity.desc"}),tmdb("/discover/tv",{with_companies:id,sort_by:"popularity.desc"})]);if(navId!==navigationSequence)return;setPage(`<div class="collection-page"><a class="back-link" href="#home">← Back to search</a><section class="collection-banner"><span class="eyebrow">STUDIO COLLECTION</span><h1>${esc(name)}</h1><p>Explore films and series from this studio.</p></section>${section("Films",m.results||[])}${section("Series",t.results||[])}</div>`,""+name,navId)}catch(e){setPage(errorHTML(e),"Studio",navId)}}
async function runSearch(q){if(!hasApiKey()){document.querySelector("#search-results").innerHTML=setup();return}const seq=++searchSequence,target=document.querySelector("#search-results");if(!target)return;if(!target.querySelector(".search-split"))paintSearch(target,null,"");try{const res=await searchCatalogue(q);if(seq!==searchSequence||!target.isConnected)return;paintSearch(target,res,q);}catch(e){if(seq===searchSequence&&target.isConnected)target.innerHTML=errorHTML(e)}}
async function servicePage(id,name){serviceState={id,name,kind:"movie",genre:"",year:"",sort:"popularity.desc",rating:"",page:1};await renderService(true)}
async function renderService(reset){const navId=navigationSequence,s=serviceState;if(!s)return;if(reset)s.page=1;setPage(loading()," "+s.name);try{const endpoint=s.kind==="movie"?"/discover/movie":"/discover/tv";const args={with_watch_providers:s.id,watch_region:"US",with_watch_monetization_types:"flatrate",sort_by:s.sort,page:s.page};if(s.genre)args.with_genres=s.genre;if(s.year)args[s.kind==="movie"?"primary_release_year":"first_air_date_year"]=s.year;if(s.rating)args["vote_average.gte"]=s.rating;const data=await tmdb(endpoint,args);if(navId!==navigationSequence||s!==serviceState)return;const rows=data.results||[];setPage(`<div class="collection-page"><a class="back-link" href="#home">← All discovery</a><section class="service-banner"><div class="service-brand-orb">${esc(s.name.slice(0,1))}</div><div><span class="eyebrow">STREAMING COLLECTION</span><h1>${esc(s.name)}</h1><p>Explore films and series available through this service. Availability depends on your region and subscription.</p></div></section><section class="service-controls"><div class="service-tabs"><button class="${s.kind==="movie"?"selected":""}" data-kind="movie">Movies</button><button class="${s.kind==="tv"?"selected":""}" data-kind="tv">TV shows</button></div><div class="filter-grid"><label>Genre<select id="filter-genre"><option value="">All genres</option>${genres[s.kind].map(([n,v])=>`<option value="${v}" ${String(s.genre)===String(v)?"selected":""}>${n}</option>`).join("")}</select></label><label>Year<select id="filter-year"><option value="">Any year</option>${Array.from({length:35},(_,i)=>new Date().getFullYear()-i).map(y=>`<option ${String(s.year)===String(y)?"selected":""}>${y}</option>`).join("")}</select></label><label>Sort by<select id="filter-sort">${[["popularity.desc","Most popular"],["vote_average.desc","Top rated"],[s.kind==="movie"?"primary_release_date.desc":"first_air_date.desc","Newest first"],["revenue.desc","Highest grossing"]].map(([v,n])=>`<option value="${v}" ${s.sort===v?"selected":""}>${n}</option>`).join("")}</select></label><label>Minimum rating<select id="filter-rating">${[["","Any rating"],["6","6+ / 10"],["7","7+ / 10"],["8","8+ / 10"]].map(([v,n])=>`<option value="${v}" ${String(s.rating)===v?"selected":""}>${n}</option>`).join("")}</select></label><button class="button filter-apply" id="apply-filters">Apply filters</button></div></section><div class="service-results-head"><h2>${s.kind==="movie"?"Movies":"TV shows"} on ${esc(s.name)}</h2><span>${data.total_results||rows.length} results</span></div><div class="results-grid service-grid">${rows.map(card).join("")||'<p class="muted">No titles match these filters. Try widening your search.</p>'}</div><div class="load-more-wrap">${s.page<(data.total_pages||1)?'<button class="button button-secondary" id="load-more">Load more titles</button>':'<span class="muted">You’ve reached the end of this collection.</span>'}</div></div>`,s.name);document.querySelectorAll("[data-kind]").forEach(b=>b.addEventListener("click",()=>{s.kind=b.dataset.kind;s.genre="";s.sort="popularity.desc";renderService(true)}));document.querySelector("#apply-filters").addEventListener("click",()=>{s.genre=document.querySelector("#filter-genre").value;s.year=document.querySelector("#filter-year").value;s.sort=document.querySelector("#filter-sort").value;s.rating=document.querySelector("#filter-rating").value;renderService(true)});document.querySelector("#load-more")?.addEventListener("click",async()=>{s.page++;await appendServicePage()})}catch(e){if(navId===navigationSequence&&s===serviceState)setPage(errorHTML(e),s.name,navId)}}
async function appendServicePage(){const navId=navigationSequence,s=serviceState,grid=document.querySelector(".service-grid"),button=document.querySelector("#load-more");if(!grid||!button)return;button.disabled=true;button.innerHTML='<span class="button-inline-orbit"></span> Loading';try{const endpoint=s.kind==="movie"?"/discover/movie":"/discover/tv",args={with_watch_providers:s.id,watch_region:"US",with_watch_monetization_types:"flatrate",sort_by:s.sort,page:s.page};if(s.genre)args.with_genres=s.genre;if(s.year)args[s.kind==="movie"?"primary_release_year":"first_air_date_year"]=s.year;if(s.rating)args["vote_average.gte"]=s.rating;const data=await tmdb(endpoint,args);if(navId!==navigationSequence||s!==serviceState||!grid.isConnected)return;grid.insertAdjacentHTML("beforeend",(data.results||[]).map(card).join(""));document.querySelector(".service-results-head span").textContent=data.total_results+" results";if(s.page>=(data.total_pages||1))button.remove();else{button.disabled=false;button.textContent="Load more titles"}}catch(e){if(navId===navigationSequence&&s===serviceState&&grid.isConnected){s.page--;button.disabled=false;button.textContent="Try again";notify(e.message)}}}
// Public wallet addresses can be added here once the receiving wallets are ready.
const SUPPORT={Bitcoin:"","USDT (TRC20)":"",Ethereum:"",PayPal:"","M-Pesa":"0713734075"};
const SOCIAL_LINKS={GitHub:"https://github.com/Futsu-0",Discord:"",Telegram:""};
function support(){
 const methods=Object.entries(SUPPORT).map(([name,value])=>'<div class="support-row"><strong>'+esc(name)+'</strong><code>'+esc(value||(name==="PayPal"?"PayPal link to be added":"Wallet address to be added"))+'</code>'+(value?'<button type="button" class="button button-secondary" data-copy="'+esc(value)+'">Copy</button>':'')+'</div>').join("");
 setPage('<section class="support-page"><a class="back-link" href="#home">← Back</a><span class="eyebrow">KEEP NYX GOING</span><h1>Support the developer</h1><p>NYX is built by Peter. If you enjoy it, you can help keep it growing.</p><div class="support-methods">'+methods+'</div><p class="support-about-link">Looking for GitHub, Discord or Telegram? <a href="#about/community">They live on the About page →</a></p></section>',"Support");
 document.querySelectorAll("[data-copy]").forEach(b=>b.addEventListener("click",()=>navigator.clipboard.writeText(b.dataset.copy).then(()=>notify("Copied."),()=>notify("Couldn’t copy."))));
}
function account(){
 setPage(`<section class="account-page"><h1>Account</h1><div class="account-panel" id="account-panel"><p>Loading…</p></div></section>`,"Account");
 mountAccountPanel(document.querySelector("#account-panel"),account);
}
function watchlist(){const items=readWatchlist();setPage(`<section class="page-heading"><span class="eyebrow">YOUR PERSONAL COLLECTION</span><h1>My <em>list.</em></h1><p>Everything you’ve saved, ready when you are.</p></section>${items.length?`<div class="results-grid">${items.map(card).join("")}</div>`:'<div class="state-panel"><h2>Your list is waiting.</h2><p>Save a title and it will appear here.</p><a class="button" href="#home">Back to Discover</a></div>'}`,"My list")}

// Messages from the developer: add {date:"2026-12-20",title:"…",text:"…"} entries here.
const NOTICES=[];
const CONTACT_EMAIL=""; // used by the DMCA and privacy sections
// ---------- About ----------
const SOCIAL_ICONS={
 GitHub:'<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 .9a11.1 11.1 0 0 0-3.51 21.63c.56.1.76-.24.76-.54v-2.1c-3.1.67-3.76-1.32-3.76-1.32-.5-1.28-1.23-1.62-1.23-1.62-1.01-.69.08-.68.08-.68 1.12.08 1.71 1.15 1.71 1.15 1 1.71 2.63 1.22 3.27.93.1-.72.39-1.22.71-1.5-2.48-.28-5.09-1.24-5.09-5.53 0-1.22.44-2.22 1.15-3-.12-.28-.5-1.42.11-2.96 0 0 .94-.3 3.05 1.15a10.6 10.6 0 0 1 5.55 0c2.11-1.45 3.05-1.15 3.05-1.15.61 1.54.23 2.68.11 2.96.72.78 1.15 1.78 1.15 3 0 4.3-2.62 5.25-5.12 5.52.4.35.76 1.03.76 2.08v3.08c0 .3.2.65.77.54A11.1 11.1 0 0 0 12 .9Z"/></svg>',
 Discord:'<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M19.7 5.1a18 18 0 0 0-4.4-1.4l-.55 1.12a16.6 16.6 0 0 0-5.5 0L8.7 3.7a18 18 0 0 0-4.4 1.4C1.5 9.2.75 13.2 1.12 17.2a18 18 0 0 0 5.4 2.75l1.17-1.9a11.7 11.7 0 0 1-1.85-.9l.45-.35a12.9 12.9 0 0 0 11.42 0l.45.35a11.7 11.7 0 0 1-1.85.9l1.17 1.9a18 18 0 0 0 5.4-2.75c.44-4.65-.75-8.6-3.18-12.1ZM8.8 14.8c-1.1 0-2-.99-2-2.2s.88-2.2 2-2.2 2 .99 2 2.2-.9 2.2-2 2.2Zm6.4 0c-1.1 0-2-.99-2-2.2s.88-2.2 2-2.2 2 .99 2 2.2-.9 2.2-2 2.2Z"/></svg>',
 Telegram:'<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="m21.8 4.3-3.3 15.5c-.25 1.1-.9 1.38-1.82.86l-5.03-3.7-2.43 2.34c-.27.27-.5.5-1.02.5l.36-5.12 9.32-8.42c.4-.36-.09-.56-.62-.2L5.7 13.3.75 11.75c-1.08-.34-1.1-1.08.23-1.6L20.3 2.6c.9-.33 1.68.22 1.5 1.7Z"/></svg>'
};
function about(){
 const contact=CONTACT_EMAIL?'<a href="mailto:'+esc(CONTACT_EMAIL)+'">'+esc(CONTACT_EMAIL)+'</a>':"the contact address (coming soon)";
 const chev='<svg class="acc-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
 const acc=(group,items)=>'<div class="acc-group">'+items.map(([title,body],i)=>{const id="acc-"+group+"-"+i;return '<div class="acc"><button type="button" class="acc-head" id="'+id+'-btn" aria-expanded="false" aria-controls="'+id+'"><span>'+esc(title)+'</span>'+chev+'</button><div class="acc-body" id="'+id+'" role="region" aria-labelledby="'+id+'-btn" inert><div class="acc-inner"><div class="acc-content">'+body+'</div></div></div></div>'}).join("")+'</div>';
 const tabIcon=p=>'<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">'+p+'</svg>';
 const social=Object.keys(SOCIAL_ICONS).map(name=>{const url=SOCIAL_LINKS[name];return url?'<a class="social-card" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer"><span class="social-mark">'+SOCIAL_ICONS[name]+'</span><span class="social-text"><strong>'+name+'</strong><small>Open '+name+'</small></span><span class="social-go" aria-hidden="true">↗</span></a>':'<div class="social-card is-soon" aria-disabled="true"><span class="social-mark">'+SOCIAL_ICONS[name]+'</span><span class="social-text"><strong>'+name+'</strong><small>Coming soon</small></span></div>'}).join("");
 const tabs=[
  ["overview","About NYX","What NYX is",tabIcon('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/>')],
  ["faq","FAQ","Common questions",tabIcon('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17v.01"/>')],
  ["privacy","Privacy policy","Your data",tabIcon('<path d="M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6z"/>')],
  ["legal","Legal & DMCA","Rights and removals",tabIcon('<path d="M12 3v18M5 7h14M5 7l-2.5 6a3 3 0 0 0 5 0zM19 7l-2.5 6a3 3 0 0 0 5 0zM8 21h8"/>')],
  ["community","Community","Links and contact",tabIcon('<circle cx="9" cy="8" r="3.2"/><path d="M3 20c.6-3.4 3-5 6-5s5.4 1.6 6 5M16 5.2a3.2 3.2 0 0 1 0 5.6M18 15.3c1.7.6 2.7 2 3 4.7"/>')]
 ];
 const panels={
  overview:'<span class="eyebrow">ABOUT</span><h2>NYX, your cinema companion.</h2><p class="about-lead">Discover films and series, keep your own list and pick up exactly where you left off. NYX is built and maintained by Peter.</p><div class="about-tiles"><div><strong>Discover</strong><span>Moods, trending shelves and a Surprise me button.</span></div><div><strong>Your list</strong><span>Save titles and find them again anywhere you sign in.</span></div><div><strong>Continue watching</strong><span>Resume a title or episode in one tap.</span></div></div><p class="about-note">Catalogue data and artwork come from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.</p>'+acc("overview",[["Supporters","<p>No supporters listed yet. <a href=\"#support\">Support the developer</a> to be the first.</p>"],["Updates from the developer",NOTICES.length?NOTICES.map(m=>'<p><strong>'+esc(m.title)+'</strong> <span class="acc-date">'+esc(m.date)+'</span><br>'+esc(m.text)+'</p>').join(""):"<p>No messages yet. Announcements will appear here.</p>"]]),
  faq:'<span class="eyebrow">FAQ</span><h2>Questions, answered.</h2>'+acc("faq",[
   ["Where do the titles and artwork come from?","<p>All catalogue data, posters and backdrops come from TMDB (The Movie Database). NYX is not endorsed or certified by TMDB.</p>"],
   ["Does NYX host the videos?","<p>No. NYX does not upload or store video files. Players are embedded from third-party services that NYX does not control.</p>"],
   ["A title will not play. What can I do?","<p>Open the title page and use the server menu next to the Play button to switch to another server. Third-party players come and go, so a different server or a retry later often fixes it.</p>"],
   ["Where are my list and watch history saved?","<p>In this browser. If you sign in with Google they are also saved to your account so they sync between your devices.</p>"],
   ["How does Continue watching know where I stopped?","<p>The embedded player does not report its position, so NYX estimates progress from the time you spend on the player page. Treat the progress bar as approximate.</p>"],
   ["Why does a streaming collection show different titles than I expect?","<p>Collections use availability in the United States, and what you can actually watch depends on your region and subscriptions.</p>"],
   ["How do I find something quickly?","<p>Search finds titles as you type and splits them into Movies and Series. On the home page you can also pick a mood or press Surprise me.</p>"],
   ["How do I report a problem or ask for a removal?","<p>For removal requests, follow the steps under Legal &amp; DMCA. For anything else, use the links on the Community tab.</p>"]]),
  privacy:'<span class="eyebrow">PRIVACY POLICY</span><h2>What NYX stores, and where.</h2>'+acc("privacy",[
   ["What is stored on your device","<p>Your list, watch history and preferences are stored in this browser.</p>"],
   ["Cloud sync with Google sign-in","<p>If you sign in with Google, your list, watch history and preferences are also saved to our cloud database (Supabase) together with your account email, so they can sync between devices.</p>"],
   ["Third parties that receive requests","<p>Loading pages sends requests to TMDB and Google Fonts. Trailers come from YouTube and playback from third-party players. These services receive your IP address and may set their own cookies.</p>"],
   ["Your choices","<p>You can clear your data here or in your browser. To delete synced data, contact "+contact+".</p><div class=\"about-actions\"><button type=\"button\" class=\"button button-secondary\" id=\"clear-list\">Clear my list</button><button type=\"button\" class=\"button button-secondary\" id=\"clear-watch-history\">Clear watch history</button></div>"]]),
  legal:'<span class="eyebrow">LEGAL</span><h2>Legal and DMCA.</h2>'+acc("legal",[
   ["Disclaimer","<p>NYX does not upload or store video files. Players are embedded from third-party services, which NYX does not control. You are responsible for following the laws where you live.</p>"],
   ["Copyright removal requests (DMCA)","<p>Rights holders can request removal of a link by sending: the work concerned, the address of the page, your contact details, a statement of good-faith belief that the use is unauthorised, a statement under penalty of perjury that the notice is accurate and that you may act for the owner, and your signature.</p><p>Send it to "+contact+".</p>"],
   ["TMDB attribution","<p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>"]]),
  community:'<span class="eyebrow">COMMUNITY</span><h2>Find NYX elsewhere.</h2><p class="about-lead">Follow the project, report issues or just say hello.</p><div class="social-grid">'+social+'</div><a class="about-support" href="#support"><span>♥</span><span><strong>Support the developer</strong><small>If you enjoy NYX, you can help keep it growing.</small></span><span aria-hidden="true">→</span></a>'
 };
 const want=location.hash.split("/")[1],first=want==="faq"||tabs.some(t=>t[0]===want)?want:"overview";
 setPage('<section class="about-page"><header class="about-hero"><span class="eyebrow">ABOUT</span><h1>About NYX<span>.</span></h1><p>Everything you may want to know, in one place.</p></header><div class="about-shell"><nav class="about-nav" role="tablist" aria-label="About sections">'+tabs.map(([k,n,d,icon])=>'<button type="button" role="tab" class="about-tab" id="tab-'+k+'" data-tab="'+k+'" aria-controls="panel-'+k+'" aria-selected="false">'+icon+'<span><strong>'+n+'</strong><small>'+d+'</small></span></button>').join("")+'</nav><div class="about-stage">'+tabs.map(([k])=>'<section class="about-panel" role="tabpanel" id="panel-'+k+'" aria-labelledby="tab-'+k+'" data-panel="'+k+'" hidden>'+panels[k]+'</section>').join("")+'</div></div></section>',"About");
 const tabEls=[...document.querySelectorAll(".about-tab")],panelEls=[...document.querySelectorAll(".about-panel")];
 const show=(key,fromUser)=>{
  tabEls.forEach(t=>{const on=t.dataset.tab===key;t.classList.toggle("active",on);t.setAttribute("aria-selected",String(on));t.tabIndex=on?0:-1;if(on&&fromUser)t.scrollIntoView({block:"nearest",inline:"center",behavior:"smooth"})});
  panelEls.forEach(p=>{const on=p.dataset.panel===key;if(on&&p.hidden){p.hidden=false;p.classList.remove("is-entering");void p.offsetWidth;p.classList.add("is-entering")}else if(!on)p.hidden=true});
  if(fromUser)history.replaceState(null,"","#about/"+key);
 };
 tabEls.forEach((t,i)=>{t.addEventListener("click",()=>show(t.dataset.tab,true));t.addEventListener("keydown",e=>{const d=e.key==="ArrowRight"||e.key==="ArrowDown"?1:e.key==="ArrowLeft"||e.key==="ArrowUp"?-1:0;if(!d)return;e.preventDefault();const n=tabEls[(i+d+tabEls.length)%tabEls.length];n.focus();show(n.dataset.tab,true)})});
 document.querySelector(".about-stage").addEventListener("click",e=>{
  const head=e.target.closest(".acc-head");if(!head)return;
  const item=head.closest(".acc"),open=!item.classList.contains("open");
  item.parentElement.querySelectorAll(".acc.open").forEach(o=>{if(o!==item){o.classList.remove("open");o.querySelector(".acc-head").setAttribute("aria-expanded","false");o.querySelector(".acc-body").inert=true}});
  item.classList.toggle("open",open);head.setAttribute("aria-expanded",String(open));item.querySelector(".acc-body").inert=!open;
  if(open)setTimeout(()=>{const r=item.getBoundingClientRect();if(r.bottom>innerHeight-16)item.scrollIntoView({block:"nearest",behavior:"smooth"})},330);
 });
 document.querySelector("#clear-list")?.addEventListener("click",()=>{if(confirm("Remove all saved titles from this profile?")){clearWatchlist();notify("Watchlist cleared.")}});
 document.querySelector("#clear-watch-history")?.addEventListener("click",()=>{if(confirm("Clear your watch history?")){clearHistory();notify("Watch history cleared.")}});
 show(first,false);
}
async function details(type,id){const navId=navigationSequence;setPage(loading(),"Title",navId);if(!hasApiKey()){setPage(setup(),"Setup",navId);return}try{const x=await tmdb(`/${type}/${id}`,{append_to_response:"credits,videos,watch/providers"});if(navId!==navigationSequence)return;const saved=isSaved({...x,media_type:type}),resumeItem=readHistory().find(h=>h.id===x.id&&h.media_type===type&&h.started&&!h.completed),resumeLabel=resumeItem?"Resume":"Play",trailer=(x.videos?.results||[]).find(v=>v.site==="YouTube"&&v.type==="Trailer")||(x.videos?.results||[]).find(v=>v.site==="YouTube"),cast=(x.credits?.cast||[]).slice(0,10),genresList=(x.genres||[]).map(g=>g.name),back=detailReturnHash||"#home",backdrop=x.backdrop_path?posterUrl(x.backdrop_path,"w1280"):"",providersFound=x["watch/providers"]?.results?.US?.flatrate||[];let episodes="";if(type==="tv"&&x.seasons?.length)episodes=`<section class="detail-section"><div class="section-heading"><h2>Seasons & episodes</h2><span>${x.number_of_seasons||x.seasons.length} seasons</span></div><label class="season-pick">Season <select id="season-pick">${x.seasons.filter(s=>s.season_number>0||x.seasons.length===1).map(s=>`<option value="${s.season_number}">${esc(s.name)} (${s.episode_count||0} episodes)</option>`).join("")}</select></label><div id="episode-list"></div></section>`;setPage(`<div class="detail-page"><a class="back-link" href="${back}">← Back</a><section class="detail-hero" style="${backdrop?`--detail-image:url('${backdrop}')`:""}"><div class="detail-shade"></div><div class="detail-main"><div class="detail-poster">${x.poster_path?`<img src="${posterUrl(x.poster_path)}" alt="${esc(titleOf(x))} poster">`:""}</div><div class="detail-copy"><span class="eyebrow">${type==="tv"?"SERIES":"FEATURE FILM"} · ${esc(yearOf(x))}</span><h1>${esc(titleOf(x))}</h1><div class="detail-meta"><span>★ ${x.vote_average?Number(x.vote_average).toFixed(1):"NR"} / 10</span><span>${esc(type==="tv"?(x.number_of_seasons||0)+" seasons":(x.runtime||"—")+" min")}</span><span>${esc(genresList.join(" · "))}</span></div><p class="detail-overview">${esc(x.overview||"No description available.")}</p><div class="detail-actions"><div class="detail-primary-actions"><a class="button play-title-button" href="${type==="tv"?(resumeItem?.season&&resumeItem?.episode?`#play/tv/${x.id}/${resumeItem.season}/${resumeItem.episode}`:"#episode-list"):`#play/movie/${x.id}`}">${type==="tv"&&!resumeItem?"Choose episode":resumeLabel}</a><button class="button button-secondary save-title-button" id="save-title">${saved?"✓ In my list":"＋ Add to my list"}</button></div><div class="detail-server-menu"><button type="button" class="detail-server-trigger" id="detail-server-trigger" aria-haspopup="true" aria-expanded="false"><span>PLAYER</span><span class="detail-server-chevron" aria-hidden="true"></span></button><button type="button" class="detail-server-info" id="detail-server-info" aria-label="About player choices" aria-expanded="false"><span aria-hidden="true">i</span><span class="detail-server-tooltip" role="tooltip">If a player is slow or has no working link, switch to another option here.</span></button><div class="detail-server-dropdown" id="detail-server-dropdown" hidden>${[["ovidads","0VidAds"],["vidqueen","VidQueen"],["vidy","Vidy"],["vidnest","VidNest"],["viduki","Viduki"]].map(([key,label])=>`<button type="button" class="detail-server-option${key===(localStorage.getItem("nyx.player.provider")||"ovidads")?" is-selected":""}" data-server="${key}" aria-pressed="${key===(localStorage.getItem("nyx.player.provider")||"ovidads")?"true":"false"}">${label}${key===(localStorage.getItem("nyx.player.provider")||"ovidads")?'<span class="server-check">✓</span>':""}</button>`).join("")}</div></div></div></div></section><div class="detail-content">${trailer?`<section class="trailer-section"><div class="section-heading"><div><span class="eyebrow">OFFICIAL VIDEO</span><h2>Watch the trailer</h2></div><span>YouTube</span></div><div class="trailer-frame"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(trailer.key)}?rel=0" title="${esc(titleOf(x))} trailer" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div></section>`:'<section class="trailer-section trailer-unavailable"><div class="section-heading"><h2>Trailer</h2></div><p class="muted">A YouTube trailer isn’t available for this title yet.</p></section>'}${episodes}<section class="detail-section"><div class="section-heading"><h2>Cast & crew</h2><span>Featured cast</span></div><div class="cast-grid">${cast.map(p=>`<div class="cast-card">${p.profile_path?`<img loading="lazy" src="${posterUrl(p.profile_path,"w185")}" alt="">`:'<div class="cast-placeholder">NYX</div>'}<strong>${esc(p.name)}</strong><span>${esc(p.character||"")}</span></div>`).join("")}</div></section>${providersFound.length?`<section class="detail-section"><h2>Available to stream</h2><div class="provider-row">${providersFound.map(p=>`<span class="provider-pill">${p.logo_path?`<img src="${posterUrl(p.logo_path,"w92")}" alt="">`:""}${esc(p.provider_name)}</span>`).join("")}</div></section>`:""}</div></div>`,titleOf(x));const serverTrigger=document.querySelector("#detail-server-trigger"),serverDropdown=document.querySelector("#detail-server-dropdown");
serverTrigger?.addEventListener("click",()=>{const open=serverTrigger.getAttribute("aria-expanded")==="true";serverTrigger.setAttribute("aria-expanded",String(!open));if(serverDropdown)serverDropdown.hidden=open});
const serverInfo=document.querySelector("#detail-server-info");serverInfo?.addEventListener("click",()=>{const open=serverInfo.getAttribute("aria-expanded")==="true";serverInfo.setAttribute("aria-expanded",String(!open))});document.addEventListener("click",event=>{if(serverInfo&&!serverInfo.contains(event.target))serverInfo.setAttribute("aria-expanded","false")});
serverDropdown?.querySelectorAll(".detail-server-option").forEach(button=>button.addEventListener("click",()=>{localStorage.setItem("nyx.player.provider",button.dataset.server);serverDropdown.querySelectorAll(".detail-server-option").forEach(option=>{option.classList.toggle("is-selected",option===button);option.setAttribute("aria-pressed",String(option===button));const mark=option.querySelector(".server-check");if(mark)mark.remove();if(option===button)option.insertAdjacentHTML("beforeend",'<span class="server-check">✓</span>')});if(serverTrigger)serverTrigger.setAttribute("aria-expanded","false");if(serverDropdown)serverDropdown.hidden=true}));
if(type==="tv"&&!resumeItem)document.querySelector(".play-title-button")?.addEventListener("click",event=>{event.preventDefault();document.querySelector("#episode-list")?.scrollIntoView({behavior:"smooth",block:"start"})});document.querySelector("#save-title").addEventListener("click",()=>{try{const r=toggleSaved({...x,media_type:type,backdrop_path:x.backdrop_path,genre_ids:(x.genres||[]).map(g=>g.id)});notify(r.saved?"Added to your list.":"Removed from your list.");document.querySelector("#save-title").textContent=r.saved?"✓ In my list":"＋ Add to my list"}catch(e){notify(e.message)}});const pick=document.querySelector("#season-pick");if(pick){const last=readHistory().find(h=>h.id===x.id&&h.media_type==="tv")?.season;if([...pick.options].some(o=>Number(o.value)===last))pick.value=String(last);pick.addEventListener("change",()=>loadEpisodes(id,pick.value));loadEpisodes(id,pick.value)}}catch(e){setPage(errorHTML(e),"Title",navId)}}
async function playback(type,id){
 const navId=navigationSequence;
 if(!["movie","tv"].includes(type)){setPage(errorHTML(new Error("Unsupported title type.")),"Playback",navId);return}
 setPage(loading(),"Now playing",navId);
 try{
  const x=await tmdb("/"+type+"/"+encodeURIComponent(id));
  if(navId!==navigationSequence)return;
  const name=titleOf(x),historyItem=readHistory().find(item=>item.id===x.id&&item.media_type===type&&item.started&&!item.completed);
  const [routeSeason,routeEpisode]=location.hash.split("/").slice(3).map(Number);
  const selectedSeason=routeSeason||historyItem?.season||null;
  const selectedEpisode=routeEpisode||historyItem?.episode||null;
  if(type==="tv"&&(!selectedSeason||!selectedEpisode)){
   setPage('<main class="playback-page playback-choice-page"><section class="playback-choice"><span class="eyebrow">ONE MORE STEP</span><h1>Choose an episode</h1><p>Pick a season and episode on the title page before starting playback.</p><a class="button" href="#title/tv/'+encodeURIComponent(id)+'">Back to episodes</a></section></main>',"Choose episode",navId);
   return;
  }
  const providerNames={ovidads:"0VidAds",vidqueen:"VidQueen",vidy:"Vidy",vidnest:"VidNest",viduki:"Viduki · API 1"};
  const storedProvider=localStorage.getItem("nyx.player.provider");
  const selectedProvider=Object.prototype.hasOwnProperty.call(providerNames,storedProvider)?storedProvider:"ovidads";
  const episodePath="/"+encodeURIComponent(selectedSeason)+"/"+encodeURIComponent(selectedEpisode);
  const movie=type==="movie",baseId=encodeURIComponent(id);
  let providerUrl="";

  switch(selectedProvider){
   case "ovidads":providerUrl="https://0vidads.top/embed/"+(movie?"movie/"+baseId:"tv/"+baseId+episodePath);break;
   case "viduki":providerUrl="https://www.viduki.net/1/"+(movie?"movie/"+baseId:"tv/"+baseId+episodePath)+"?color=c21a35";break;
   case "vidy":providerUrl="https://vidy.st/"+(movie?"movie/"+baseId:"tv/"+baseId+episodePath)+"?color=c21a35&nextEpisode=true&episodeSelector=true&autoplayNextEpisode=true";break;
   case "vidnest":providerUrl="https://vidnest.fun/"+(movie?"movie/"+baseId:"tv/"+baseId+episodePath);break;
   default:providerUrl=movie?"https://vidqueen.st/embed/movie/"+baseId+"?showNextEpisode=true&primarycolor=c21a35&secondarycolor=0a0708&icon=outline&iconsize=1.25":"https://vidqueen.st/embed/tv/"+baseId+episodePath+"?showNextEpisode=true&primarycolor=c21a35&secondarycolor=0a0708&icon=outline&iconsize=1.25";
  }
  setPage('<main class="playback-page"><section class="cinema-player ovidads-player" id="cinema-player"><iframe class="nyx-stream-embed" src="'+providerUrl+'" title="'+esc(name)+' on '+esc(providerNames[selectedProvider])+'" allowfullscreen allow="encrypted-media; autoplay *; fullscreen *; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin"></iframe></section></main>',"Now playing · "+name,navId);
  trackWatch({...x,media_type:type,genre_ids:(x.genres||[]).map(g=>g.id)},type==="tv"?selectedSeason:null,type==="tv"?selectedEpisode:null,(x.runtime||x.episode_run_time?.[0]||45)*60);
 }catch(error){if(navId===navigationSequence)setPage(errorHTML(error),"Playback",navId)}
}
let episodeRequest=0;
async function loadEpisodes(id,season){
 const navId=navigationSequence,request=++episodeRequest,target=document.querySelector("#episode-list");if(!target)return;
 const stale=()=>navId!==navigationSequence||request!==episodeRequest||!target.isConnected;
 target.innerHTML=loading();
 try{
  const d=await tmdb(`/tv/${id}/season/${season}`);if(stale())return;
  target.innerHTML=`<div class="episode-list">${(d.episodes||[]).map(ep=>`<a class="episode-row" href="#play/tv/${encodeURIComponent(id)}/${Number(season)}/${Number(ep.episode_number)}"><span class="episode-still">${ep.still_path?`<img loading="lazy" src="${posterUrl(ep.still_path,"w300")}" alt="">`:""}<b>▶</b></span><span class="episode-text"><strong>${Number(ep.episode_number)}. ${esc(ep.name)}</strong><span>${ep.runtime?ep.runtime+" min":""}</span><p>${esc(ep.overview||"")}</p></span></a>`).join("")||"<p>No episodes listed yet.</p>"}</div>`;
 }catch(e){if(!stale())target.innerHTML=errorHTML(e)}
}
function navigate(){document.body.classList.remove("search-page-open");if(typeof searchOverlay!=="undefined"&&searchOverlay&&!searchOverlay.hidden){searchOverlay.hidden=true;document.body.classList.remove("search-open")}navigationSequence++;searchSequence++;clearTimeout(searchTimer);const nextHash=location.hash,parts=nextHash.slice(1).split("/"),route=parts[0]||"home";if(route==="title"&&parts[1]&&parts[2]){if(!currentRouteHash.startsWith("#title/")&&!currentRouteHash.startsWith("#play/"))detailReturnHash=currentRouteHash||"#home";details(parts[1],parts[2])}else if(route==="service"&&parts[1])servicePage(parts[1],decodeURIComponent(parts[2]||"Streaming service"));else if(route==="studio"&&parts[1])studioCollection(decodeURIComponent(parts[2]||"Studio"),parts[1]);else if(route==="play"&&parts[1]&&parts[2])playback(parts[1],parts[2]);else{serviceState=null;(routes[route]||home)()}currentRouteHash=nextHash}

function openSearch(initialQuery=""){
 const appRoot=document.querySelector("#app");if(!appRoot)return;
 document.body.classList.add("search-page-open");
 appRoot.innerHTML='<section class="full-search-page"><div class="full-search-top"><a class="brand" href="#home">✦ <span>NYX</span></a><button type="button" id="close-full-search" aria-label="Back to Discover">✕</button></div><div class="full-search-content"><span class="eyebrow">FIND YOUR NEXT WATCH</span><h1>Search movies &amp; TV shows</h1><form id="full-search-form"><span>⌕</span><input id="full-search-input" type="search" placeholder="Search for a title…" autocomplete="off" aria-label="Search for a title"><button type="submit">Search</button></form><div id="full-search-results" aria-live="polite"><p class="muted">Start typing to explore the catalogue.</p></div></div></section>';
 const input=document.querySelector("#full-search-input"),results=document.querySelector("#full-search-results");let timer;
 let localSearchSequence=0;loadCatalogueIndex();
 const search=async query=>{const q=query.trim(),seq=++localSearchSequence;if(!q){results.innerHTML='<p class="muted">Start typing to explore the catalogue.</p>';return}if(!results.querySelector(".search-split"))paintSearch(results,null,"");try{const res=await searchCatalogue(q,partial=>{if(seq===localSearchSequence&&results.isConnected)paintSearch(results,partial,q)});if(seq!==localSearchSequence||!results.isConnected)return;paintSearch(results,res,q);}catch(e){if(seq===localSearchSequence&&results.isConnected)results.innerHTML=errorHTML(e)}};
 input.value=initialQuery;if(initialQuery)search(initialQuery);input.addEventListener("input",()=>{clearTimeout(timer);timer=setTimeout(()=>search(input.value),130)});
 document.querySelector("#full-search-form").addEventListener("submit",event=>{event.preventDefault();clearTimeout(timer);search(input.value)});
 document.querySelector("#close-full-search").addEventListener("click",()=>{document.body.classList.remove("search-page-open");home()});input.focus();
}


document.querySelector(".nyx-menu")?.addEventListener("click",event=>{if(!event.target.closest("a"))return;const menu=document.querySelector(".topbar-menu");if(!menu)return;menu.classList.add("closing");setTimeout(()=>{menu.removeAttribute("open");menu.classList.remove("closing")},150)});document.addEventListener("click",event=>{const menu=document.querySelector(".topbar-menu");if(menu&&!menu.contains(event.target))menu.removeAttribute("open")});
window.addEventListener("hashchange",navigate);navigate();

const quickSearch=Object.assign(document.createElement("button"),{type:"button",className:"quick-search",innerHTML:'<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><span>What do you want to watch?</span>',hidden:true});
const toTop=Object.assign(document.createElement("button"),{type:"button",className:"to-top",innerHTML:'<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',ariaLabel:"Back to top",title:"Back to top",hidden:true});
document.body.append(quickSearch,toTop);
let scrollTick=false,lastDeep=null,lastSearch=null;
const onScroll=()=>{const deep=window.scrollY>420,hasSearch=!!document.querySelector("#home-search-input");if(deep===lastDeep&&hasSearch===lastSearch)return;lastDeep=deep;lastSearch=hasSearch;document.body.classList.toggle("scrolled",deep&&hasSearch);toTop.hidden=!deep;quickSearch.hidden=!deep||!hasSearch};
window.addEventListener("scroll",()=>{if(scrollTick)return;scrollTick=true;requestAnimationFrame(()=>{scrollTick=false;onScroll()})},{passive:true});
window.addEventListener("hashchange",()=>{lastDeep=null;onScroll()});
toTop.addEventListener("click",()=>window.scrollTo({top:0,behavior:config.motion?"smooth":"auto"}));
quickSearch.addEventListener("click",()=>{window.scrollTo({top:0});document.querySelector("#home-search-input")?.focus({preventScroll:true})});


document.addEventListener("click",event=>{
 const menu=document.querySelector(".topbar-menu[open]");if(!menu)return;
 const toggle=event.target.closest(".topbar-menu>summary");
 if(!toggle&&menu.contains(event.target))return;
 if(toggle){event.preventDefault();event.stopPropagation()}
 menu.classList.add("closing");setTimeout(()=>{menu.open=false;menu.classList.remove("closing")},160);
},true);

// One back button, in the same place on every page.
const trail=[location.hash||"#home"];
const backButton=Object.assign(document.createElement("button"),{type:"button",className:"back-button",innerHTML:'<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg><span>Back</span>'});
document.body.append(backButton);
const placeBack=()=>{const page=location.hash.slice(1).split("/")[0]||"home",show=page!=="home"&&page!=="play";backButton.hidden=!show;backButton.classList.remove("scroll-away");document.body.classList.toggle("has-back",show)};
window.addEventListener("scroll",()=>{
 const page=location.hash.slice(1).split("/")[0]||"home";
 if(page==="home"||page==="play"){backButton.classList.remove("scroll-away");return}
 if(window.scrollY>64)backButton.classList.add("scroll-away");
 else backButton.classList.remove("scroll-away");
},{passive:true});
window.addEventListener("hashchange",()=>{const next=location.hash||"#home";// The player is never kept as a step to go back to, so Back cannot loop into it.
 if(trail[trail.length-1]?.startsWith("#play/"))trail.pop();
 const seen=trail.indexOf(next);if(seen>=0)trail.length=seen+1;else trail.push(next);placeBack()});
backButton.addEventListener("click",()=>{location.replace(trail[trail.length-2]||"#home")});placeBack();
// Horizontal shelves have no decorative edge fades; keep their scrolling native.

// Smoothness: posters fade in as they arrive instead of popping, and idle animations pause in background tabs.
document.documentElement.classList.add("img-fade");
{const mark=event=>{const t=event.target;if(t&&t.tagName==="IMG")t.classList.add("is-loaded")};document.addEventListener("load",mark,true);document.addEventListener("error",mark,true)}
document.addEventListener("visibilitychange",()=>document.documentElement.classList.toggle("tab-hidden",document.hidden));

// Dropdown menu: fits any screen, highlights the current page, closes with Escape.
{
 const menu=document.querySelector(".topbar-menu"),panel=menu?.querySelector(".nyx-menu");
 if(menu&&panel){
  const place=()=>{if(!menu.open)return;const r=menu.getBoundingClientRect(),vw=document.documentElement.clientWidth,pad=12,w=Math.min(264,vw-pad*2),edge=Math.min(Math.max(r.right,pad+w),vw-pad);panel.style.width=w+"px";panel.style.right=(r.right-edge)+"px";panel.style.maxHeight=Math.max(220,window.innerHeight-r.bottom-pad*2-4)+"px"};
  menu.addEventListener("toggle",place);window.addEventListener("resize",place,{passive:true});
  document.addEventListener("keydown",event=>{if(event.key==="Escape"&&menu.open){menu.open=false;menu.querySelector("summary")?.focus()}});
  const mark=()=>{const route=location.hash.slice(1).split("/")[0]||"home",key=route==="settings"?"about":route==="historyPage"?"history":route;panel.querySelectorAll("[data-nm]").forEach(a=>{const on=a.dataset.nm===key;a.classList.toggle("active",on);if(on)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current")})};
  window.addEventListener("hashchange",mark);mark();
 }
}
