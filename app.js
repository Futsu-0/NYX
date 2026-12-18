import { tmdb, posterUrl, titleOf, yearOf, mediaTypeOf, hasApiKey } from "./api.js";
import { readWatchlist, isSaved, toggleSaved, readHistory, saveProgress, markEpisodeWatched, clearHistory, clearWatchlist, updateHistoryYear } from "./storage.js";
import { mountAccountPanel } from "./account.js";

const root=document.querySelector("#app"),toast=document.querySelector("#toast");
let searchTimer,searchSequence=0,navigationSequence=0,toastTimer,heroTimer,serviceState=null,currentRouteHash=location.hash,detailReturnHash="#home";
const routes={home,watchlist,history:historyPage,historyPage,settings,support,account};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const config={accent:localStorage.getItem("nyx.accent")||"violet",density:localStorage.getItem("nyx.density")||"comfortable",motion:localStorage.getItem("nyx.motion")!=="off"};
const providers=[["Netflix",8,"netflix"],["Prime Video",9,"primevideo"],["Disney+",337,"disneyplus"],["Apple TV+",350,"appletv"],["Max",1899,"max"],["Hulu",15,"hulu"],["Paramount+",531,"paramountplus"],["Crunchyroll",283,"crunchyroll"]];
const studios=[["Marvel",420,"marvel"],["Warner Bros.",174,"warnerbros"],["Universal",33,"universalpictures"],["Pixar",3,"pixar"],["20th Century",25,"20thcenturystudios"],["Sony Pictures",34,"sonypictures"]];
const genres={movie:[["Action",28],["Adventure",12],["Animation",16],["Comedy",35],["Crime",80],["Drama",18],["Fantasy",14],["Horror",27],["Mystery",9648],["Romance",10749],["Science Fiction",878],["Thriller",53]],tv:[["Action & Adventure",10759],["Animation",16],["Comedy",35],["Crime",80],["Documentary",99],["Drama",18],["Family",10751],["Mystery",9648],["Sci-Fi & Fantasy",10765]]};
const THEMES={violet:["Default","#b9a5ff","#050506","#10525c"],mint:["Teal","#72ddc0","#04100d","#12664f"],forest:["Forest","#9fdc7c","#071007","#2f5f1f"],amber:["Amber","#ffd071","#100c04","#80590f"],crimson:["Crimson","#ff8d99","#110609","#86202f"]};
function applyTheme(){const [,accent,bg,glow]=THEMES[config.accent]||THEMES.violet,el=document.documentElement;const rgb=accent.match(/\w\w/g).map(h=>parseInt(h,16)).join(",");[["--accent",accent],["--accent-rgb",rgb],["--bg",bg],["--glow",glow]].forEach(([k,v])=>el.style.setProperty(k,v))}
function applyPrefs(){applyTheme();document.documentElement.dataset.accent=config.accent;document.documentElement.dataset.density=config.density;document.documentElement.dataset.motion=config.motion?"on":"off"}

applyPrefs();
window.addEventListener("nyx:cloud-data-restored",()=>{config.accent=localStorage.getItem("nyx.accent")||"violet";config.density=localStorage.getItem("nyx.density")||"comfortable";config.motion=localStorage.getItem("nyx.motion")!=="off";applyPrefs()});
function notify(s){toast.textContent=s;toast.classList.add("visible");clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove("visible"),2200)}
function setPage(html,title,navId=navigationSequence){if(navId!==navigationSequence)return;clearInterval(heroTimer);root.innerHTML=html;document.title=title+" — NYX";document.querySelectorAll("[data-route]").forEach(a=>{const on=a.dataset.route===(location.hash.slice(1).split("/")[0]||"home");a.classList.toggle("active",on);if(on)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current")});updateShelfEdges(root);enhanceDetail();enhancePlayer();window.scrollTo({top:0,behavior:"auto"})}
function updateShelfEdges(scope=document){scope.querySelectorAll(".media-row-wrap").forEach(wrap=>{const row=wrap.querySelector(".media-row");if(!row)return;let userMoved=false;row.scrollLeft=0;const update=()=>{const max=Math.max(0,row.scrollWidth-row.clientWidth);wrap.classList.toggle("can-left",userMoved&&row.scrollLeft>4);wrap.classList.toggle("can-right",max-row.scrollLeft>4)};const markUserMove=()=>{userMoved=true;update()};row.addEventListener("wheel",event=>{if(Math.abs(event.deltaX)>0||event.shiftKey)markUserMove()},{passive:true});row.addEventListener("touchstart",markUserMove,{passive:true});row.addEventListener("pointerdown",markUserMove,{passive:true});row.addEventListener("keydown",event=>{if(["ArrowRight","ArrowLeft","Home","End","PageDown","PageUp"].includes(event.key))markUserMove()});update();row.addEventListener("scroll",update,{passive:true});if(typeof ResizeObserver!=="undefined"){const observer=new ResizeObserver(update);observer.observe(row);observer.observe(wrap)}})}
function loading(){return '<div class="loading-stage" role="status" aria-label="Loading"><span class="load-line"></span><small class="load-text">Loading</small></div>'}
function errorHTML(e){return `<div class="state-panel error-panel"><h2>Couldn’t load that</h2><p>${esc(e.message)}</p><button class="button button-secondary" onclick="location.reload()">Try again</button></div>`}
function setup(){return `<section class="setup-panel"><span class="eyebrow">ONE-TIME SETUP</span><h2>Connect NYX to TMDB</h2><p>Copy config.example.js to config.js and add your TMDB API key.</p><p class="notice">Browser-side keys are visible to visitors. Use a server-side proxy for public deployment.</p></section>`}
function card(x){const type=mediaTypeOf(x),poster=posterUrl(x.poster_path),name=titleOf(x);return `<a class="media-card" href="#title/${type}/${x.id}" aria-label="Details for ${esc(name)}"><span class="poster-wrap">${poster?`<img loading="lazy" decoding="async" src="${poster}" alt="">`:'<span class="poster-fallback">NYX</span>'}<span class="rating">${x.vote_average?Number(x.vote_average).toFixed(1):"NR"}</span></span><span class="card-title">${esc(name)}</span><span class="card-meta">${esc(yearOf(x))} · ${type==="tv"?"Series":"Film"}</span></a>`}
function section(name,items){return `<section class="content-section"><div class="section-heading"><h2>${name}</h2></div><div class="media-row-wrap"><div class="media-row">${items.map(card).join("")}</div></div></section>`}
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
  const open=Object.assign(document.createElement("button"),{type:"button",className:"button button-secondary",textContent:"Watch trailer"});actions.insertBefore(open,actions.children[1]||null);
  open.addEventListener("click",()=>{frame.src=src;dialog.showModal()});
  dialog.querySelector("button").addEventListener("click",()=>dialog.close());dialog.addEventListener("close",()=>frame.removeAttribute("src"));
  window.addEventListener("hashchange",()=>dialog.close(),{once:true});
 }
 section?.remove();
}
// Full-screen player: everything except the video lives in a panel that can be opened on top of it.
const BACK_ICON='<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>';
function enhancePlayer(){
 const page=document.querySelector(".playback-page");
 if(!page)return;
 const back=page.querySelector(".playback-back");back.innerHTML=BACK_ICON+"<span>Back</span>";
 back.addEventListener("click",event=>{event.preventDefault();location.replace(back.getAttribute("href"))});
 const panel=Object.assign(document.createElement("div"),{className:"player-panel",hidden:true});
 const select=page.querySelector("#playback-provider");
 const list=document.createElement("div");list.className="server-list";
 const draw=()=>{list.innerHTML="";[...select.options].forEach((option,n)=>{const item=Object.assign(document.createElement("button"),{type:"button",className:"server-option"+(option.selected?" selected":"")});item.setAttribute("aria-pressed",String(option.selected));item.innerHTML="<i>"+(n+1)+"</i><span></span><b>✓</b>";item.querySelector("span").textContent=option.textContent;item.addEventListener("click",()=>{select.value=option.value;draw();select.dispatchEvent(new Event("change",{bubbles:true}))});list.append(item)})};
 draw();
 panel.append(Object.assign(document.createElement("p"),{className:"server-title",textContent:"Choose a server"}),list,page.querySelector(".provider-picker"),page.querySelector("#mark-episode-watched"));
 const toggle=Object.assign(document.createElement("button"),{type:"button",className:"player-chip",textContent:"Servers ▾"});
 toggle.setAttribute("aria-expanded","false");
 toggle.addEventListener("click",()=>{panel.hidden=!panel.hidden;toggle.setAttribute("aria-expanded",String(!panel.hidden))});
 panel.addEventListener("change",event=>{if(event.target.id==="playback-provider"){panel.hidden=true;toggle.setAttribute("aria-expanded","false")}});
 const bar=document.createElement("div");bar.className="player-bar";bar.append(back,toggle);page.append(bar,panel);
}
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
 const history=readHistory().filter(item=>item.started&&!item.completed).sort((a,b)=>b.updatedAt-a.updatedAt);
 if(!history.length)return "";
 return `<section class="content-section continue-section"><div class="section-heading"><div><span class="eyebrow">PICK UP WHERE YOU LEFT OFF</span><h2>Continue watching</h2></div><button class="text-action" id="clear-history">Clear history</button></div><div class="media-row-wrap"><div class="media-row">${history.slice(0,12).map(item=>`<div class="media-card continue-card"><a class="poster-wrap continue-poster-link" href="#play/${item.media_type}/${item.id}" aria-label="Resume ${esc(item.title)}">${item.poster_path?`<img loading="lazy" src="${posterUrl(item.poster_path)}" alt="">`:'<span class="poster-fallback">NYX</span>'}${item.duration>60?`<span class="watch-bar" role="progressbar" aria-label="Approximate progress" aria-valuenow="${Math.round(item.position/item.duration*100)}"><i style="width:${Math.min(96,Math.max(3,item.position/item.duration*100))}%"></i></span>`:""}</a><a class="card-title" href="#title/${item.media_type}/${item.id}">${esc(item.title)}</a><div class="continue-card-meta"><span class="card-meta" data-history-year="${item.media_type}:${item.id}">${esc(String(item.year||item.release_date||item.first_air_date||"").slice(0,4))||"—"} · ${item.media_type==="tv"?"Series":"Movie"}${item.media_type==="tv"&&item.season? ` · S${item.season} E${item.episode}`:""}</span><a class="continue-details-button" href="#title/${item.media_type}/${item.id}" aria-label="More details for ${esc(item.title)}" title="More details">⋯</a></div></div>`).join("")}</div></div></section>`;
}
function activateHero(picks){let active=0;const slides=[...document.querySelectorAll("[data-hero-slide]")];const dots=[...document.querySelectorAll("[data-hero-to]")];const show=i=>{if(!slides.length)return;active=(i+picks.length)%picks.length;slides.forEach((s,n)=>s.classList.toggle("is-active",n===active));dots.forEach((d,n)=>d.classList.toggle("active",n===active));const count=document.querySelector("[data-hero-count]");if(count)count.textContent=String(active+1).padStart(2,"0")};dots.forEach(d=>d.addEventListener("click",()=>{show(Number(d.dataset.heroTo));start()}));document.querySelector("[data-hero-prev]")?.addEventListener("click",()=>{show(active-1);start()});document.querySelector("[data-hero-next]")?.addEventListener("click",()=>{show(active+1);start()});function start(){clearInterval(heroTimer);if(config.motion&&picks.length>1)heroTimer=setInterval(()=>show(active+1),8000)}show(0);start()}
async function home(){
 const navId=++navigationSequence;setPage(loading(),"Discover",navId);
 if(!hasApiKey()){setPage(setup(),"Setup",navId);return}
 try{
  const list=(path,extra)=>tmdb(path,{page:1,...extra}).catch(()=>({results:[]}));
  const [trendMovies,trendShows,popMovies,popShows,anime,acclaimed]=await Promise.all([list("/trending/movie/week"),list("/trending/tv/week"),list("/movie/popular"),list("/tv/popular"),list("/discover/tv",{with_genres:16,with_original_language:"ja",sort_by:"popularity.desc"}),list("/movie/top_rated")]);
  if(navId!==navigationSequence)return;
  const history=readHistory().filter(item=>item.started).sort((a,b)=>b.updatedAt-a.updatedAt);
  const editorIds=[693134,872585,545611,569094,792307,666277,414906,438631];
  let editorPicks=[];try{editorPicks=(await Promise.all(editorIds.map(id=>tmdb("/movie/"+id)))).filter(x=>x&&x.id)}catch{}
  if(navId!==navigationSequence)return;
  const categoryHistory=readHistory().slice().sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
  let tasteIndex=0,activeTaste=categoryHistory[0]||null,similar=[];
  const loadSimilar=async item=>{if(!item)return [];const data=await tmdb("/"+(item.media_type==="tv"?"tv":"movie")+"/"+item.id+"/similar",{page:1});return (data.results||[]).slice(0,20)};
  if(activeTaste){try{similar=await loadSimilar(activeTaste)}catch{}}
  const shelf=(name,items)=>section(name,items||[]);
  const recommendation=()=>activeTaste&&similar.length?'<section class="content-section recommendation-section"><div class="section-heading recommendation-heading"><div><h2>Because You Watched: '+esc(activeTaste.title)+'</h2></div><button type="button" class="recommendation-change" id="change-recommendation" aria-label="Pick another title" title="Pick another title"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6M20 4v7h-7"/></svg></button></div><div class="media-row-wrap"><div class="media-row recommendation-row">'+similar.map(card).join("")+'</div></div></section>':"";
  const shelves=()=>shelf("Editor's Picks",editorPicks)+shelf("Trending Movies",trendMovies.results)+shelf("Trending Series",trendShows.results)+shelf("Popular Movies",popMovies.results)+shelf("Popular Series",popShows.results)+shelf("Anime",anime.results)+shelf("Critically Acclaimed",acclaimed.results);
  let homeSearchSequence=0,homeSearchTimer;
  const searchHomeContent=async query=>{const q=query.trim(),seq=++homeSearchSequence;const host=document.querySelector(".home-search-results"),normal=document.querySelector(".home-default-content");if(!host||!normal)return;if(!q){host.hidden=true;host.innerHTML="";normal.hidden=false;return}normal.hidden=true;host.hidden=false;host.innerHTML=loading();try{const data=await tmdb("/search/multi",{query:q,include_adult:"false"});if(seq!==homeSearchSequence||!host.isConnected)return;const items=(data.results||[]).filter(x=>["movie","tv"].includes(x.media_type));host.innerHTML=items.length?'<section class="content-section home-live-search-results"><div class="section-heading"><h2>Search results</h2><span>'+items.length+' matches</span></div><div class="search-overlay-grid">'+items.slice(0,30).map(card).join("")+'</div></section>':'<p class="muted home-search-empty">No matching titles found.</p>'}catch(e){if(seq===homeSearchSequence&&host.isConnected)host.innerHTML=errorHTML(e)}};
  setPage('<div class="discovery-home"><section class="nyx-search-container"><h1>Find your next favourite story.</h1><form class="nyx-home-search" id="home-search-form"><span aria-hidden="true">⌕</span><input id="home-search-input" type="search" placeholder="What do you want to watch?" autocomplete="off" aria-label="Search movies and TV shows"><button type="submit">Search</button></form></section><div class="home-search-results" hidden></div><div class="home-default-content">'+continueSection()+shelves()+recommendation()+'</div></div>',"Discover",navId);
  document.querySelector("#clear-history")?.addEventListener("click",()=>{if(confirm("Clear your watch history?")){clearHistory();home()}});
  // Older watch-history entries predate year persistence; fill their year from TMDB once and cache it.
  const yearJobs=readHistory().filter(item=>item.started&&!item.completed&&!String(item.year||item.release_date||item.first_air_date||"").slice(0,4)).slice(0,12);
  yearJobs.forEach(async item=>{try{const detail=await tmdb("/"+(item.media_type==="tv"?"tv":"movie")+"/"+encodeURIComponent(item.id));const year=(detail.release_date||detail.first_air_date||"").slice(0,4);if(!year)return;updateHistoryYear(item.id,item.media_type,year);const label=document.querySelector('[data-history-year="'+item.media_type+':'+item.id+'"]');if(label)label.textContent=year+" · "+(item.media_type==="tv"?"Series":"Movie")+(item.media_type==="tv"&&item.season?" · S"+item.season+" E"+item.episode:"")}catch{}});
  const homeSearchInput=document.querySelector("#home-search-input");
  document.querySelector("#home-search-form")?.addEventListener("submit",event=>{event.preventDefault();if(homeSearchInput?.value.trim())searchHomeContent(homeSearchInput.value)});
  homeSearchInput?.addEventListener("input",()=>{clearTimeout(homeSearchTimer);if(homeSearchInput.value.trim()){const normal=document.querySelector(".home-default-content"),host=document.querySelector(".home-search-results");if(normal)normal.hidden=true;if(host){host.hidden=false;host.innerHTML=loading()}}homeSearchTimer=setTimeout(()=>searchHomeContent(homeSearchInput.value),180)});
  const bindRecommendation=()=>{const button=document.querySelector("#change-recommendation");if(!button)return;button.onclick=async()=>{if(categoryHistory.length<2){notify("Watch more titles to rotate these recommendations.");return}tasteIndex=(tasteIndex+1)%categoryHistory.length;activeTaste=categoryHistory[tasteIndex];button.disabled=true;try{similar=await loadSimilar(activeTaste);const host=document.querySelector(".recommendation-section");if(host)host.outerHTML=recommendation();bindRecommendation()}catch{notify("Couldn't refresh recommendations.")}finally{const next=document.querySelector("#change-recommendation");if(next)next.disabled=false}}};
  bindRecommendation();
  document.querySelector(".view-more")?.addEventListener("click",async event=>{event.preventDefault();const link=event.currentTarget,row=link.closest(".recommendation-section")?.querySelector(".recommendation-row");if(!row||!activeTaste)return;link.textContent="Loading…";try{const data=await tmdb("/"+(activeTaste.media_type==="tv"?"tv":"movie")+"/"+activeTaste.id+"/similar",{page:2});const items=data.results||[];row.insertAdjacentHTML("beforeend",items.map(card).join(""));link.textContent=items.length?"View more →":"No more titles"}catch{link.textContent="Try again →"}});
 }catch(e){if(navId===navigationSequence)setPage(errorHTML(e),"Discover",navId)}
}

function historyPage(){
 const items=readHistory().sort((a,b)=>b.updatedAt-a.updatedAt);
 const cards=items.map(item=>'<a class="media-card history-card" href="#play/'+item.media_type+'/'+item.id+'"><span class="poster-wrap">'+(item.poster_path?'<img loading="lazy" decoding="async" src="'+posterUrl(item.poster_path)+'" alt="">':'<span class="poster-fallback">NYX</span>')+'<span class="continue-play">▶</span></span><span class="card-title">'+esc(item.title)+'</span><span class="card-meta">'+(item.media_type==="tv"&&item.season?'S'+item.season+' · E'+item.episode+' · ':'')+(item.completed?'Completed':'In progress')+'</span></a>').join("");
 setPage('<section class="page-heading"><span class="eyebrow">YOUR RECENT ACTIVITY</span><h1>Watch History<span>.</span></h1><p>Pick up a title again or revisit something you watched before.</p></section>'+(items.length?'<div class="results-grid history-grid">'+cards+'</div>':'<div class="state-panel"><h2>Your history is clear.</h2><p>Titles you start watching will appear here, ready to continue.</p><a class="button" href="#home">Back to Discover</a></div>'),"Watch History");
}


async function studioCollection(name,id){const navId=navigationSequence;setPage(loading(),"Studio",navId);try{const [m,t]=await Promise.all([tmdb("/discover/movie",{with_companies:id,sort_by:"popularity.desc"}),tmdb("/discover/tv",{with_companies:id,sort_by:"popularity.desc"})]);if(navId!==navigationSequence)return;setPage(`<div class="collection-page"><a class="back-link" href="#home">← Back to search</a><section class="collection-banner"><span class="eyebrow">STUDIO COLLECTION</span><h1>${esc(name)}</h1><p>Explore films and series from this studio.</p></section>${section("Films",m.results||[])}${section("Series",t.results||[])}</div>`,""+name,navId)}catch(e){setPage(errorHTML(e),"Studio",navId)}}
async function runSearch(q){if(!hasApiKey()){document.querySelector("#search-results").innerHTML=setup();return}const seq=++searchSequence,target=document.querySelector("#search-results");if(!target)return;target.innerHTML=loading();try{const data=await tmdb("/search/multi",{query:q,include_adult:"false"});if(seq!==searchSequence||!target.isConnected)return;const items=(data.results||[]).filter(x=>["movie","tv"].includes(x.media_type));target.innerHTML=items.length?`<div class="section-heading collection-heading"><h2>Results</h2><span>${items.length} matches</span></div><div class="results-grid">${items.map(card).join("")}</div>`:'<p class="muted empty-hint">No matching titles found.</p>'}catch(e){if(seq===searchSequence&&target.isConnected)target.innerHTML=errorHTML(e)}}
async function servicePage(id,name){serviceState={id,name,kind:"movie",genre:"",year:"",sort:"popularity.desc",rating:"",page:1};await renderService(true)}
async function renderService(reset){const navId=navigationSequence,s=serviceState;if(!s)return;if(reset)s.page=1;setPage(loading()," "+s.name);try{const endpoint=s.kind==="movie"?"/discover/movie":"/discover/tv";const args={with_watch_providers:s.id,watch_region:"US",with_watch_monetization_types:"flatrate",sort_by:s.sort,page:s.page};if(s.genre)args.with_genres=s.genre;if(s.year)args[s.kind==="movie"?"primary_release_year":"first_air_date_year"]=s.year;if(s.rating)args["vote_average.gte"]=s.rating;const data=await tmdb(endpoint,args);if(navId!==navigationSequence||s!==serviceState)return;const rows=data.results||[];setPage(`<div class="collection-page"><a class="back-link" href="#home">← All discovery</a><section class="service-banner"><div class="service-brand-orb">${esc(s.name.slice(0,1))}</div><div><span class="eyebrow">STREAMING COLLECTION</span><h1>${esc(s.name)}</h1><p>Explore films and series available through this service. Availability depends on your region and subscription.</p></div></section><section class="service-controls"><div class="service-tabs"><button class="${s.kind==="movie"?"selected":""}" data-kind="movie">Movies</button><button class="${s.kind==="tv"?"selected":""}" data-kind="tv">TV shows</button></div><div class="filter-grid"><label>Genre<select id="filter-genre"><option value="">All genres</option>${genres[s.kind].map(([n,v])=>`<option value="${v}" ${String(s.genre)===String(v)?"selected":""}>${n}</option>`).join("")}</select></label><label>Year<select id="filter-year"><option value="">Any year</option>${Array.from({length:35},(_,i)=>new Date().getFullYear()-i).map(y=>`<option ${String(s.year)===String(y)?"selected":""}>${y}</option>`).join("")}</select></label><label>Sort by<select id="filter-sort">${[["popularity.desc","Most popular"],["vote_average.desc","Top rated"],[s.kind==="movie"?"primary_release_date.desc":"first_air_date.desc","Newest first"],["revenue.desc","Highest grossing"]].map(([v,n])=>`<option value="${v}" ${s.sort===v?"selected":""}>${n}</option>`).join("")}</select></label><label>Minimum rating<select id="filter-rating">${[["","Any rating"],["6","6+ / 10"],["7","7+ / 10"],["8","8+ / 10"]].map(([v,n])=>`<option value="${v}" ${String(s.rating)===v?"selected":""}>${n}</option>`).join("")}</select></label><button class="button filter-apply" id="apply-filters">Apply filters</button></div></section><div class="service-results-head"><h2>${s.kind==="movie"?"Movies":"TV shows"} on ${esc(s.name)}</h2><span>${data.total_results||rows.length} results</span></div><div class="results-grid service-grid">${rows.map(card).join("")||'<p class="muted">No titles match these filters. Try widening your search.</p>'}</div><div class="load-more-wrap">${s.page<(data.total_pages||1)?'<button class="button button-secondary" id="load-more">Load more titles</button>':'<span class="muted">You’ve reached the end of this collection.</span>'}</div></div>`,s.name);document.querySelectorAll("[data-kind]").forEach(b=>b.addEventListener("click",()=>{s.kind=b.dataset.kind;s.genre="";s.sort="popularity.desc";renderService(true)}));document.querySelector("#apply-filters").addEventListener("click",()=>{s.genre=document.querySelector("#filter-genre").value;s.year=document.querySelector("#filter-year").value;s.sort=document.querySelector("#filter-sort").value;s.rating=document.querySelector("#filter-rating").value;renderService(true)});document.querySelector("#load-more")?.addEventListener("click",async()=>{s.page++;await appendServicePage()})}catch(e){if(navId===navigationSequence&&s===serviceState)setPage(errorHTML(e),s.name,navId)}}
async function appendServicePage(){const navId=navigationSequence,s=serviceState,grid=document.querySelector(".service-grid"),button=document.querySelector("#load-more");if(!grid||!button)return;button.disabled=true;button.innerHTML='<span class="button-inline-orbit"></span> Loading';try{const endpoint=s.kind==="movie"?"/discover/movie":"/discover/tv",args={with_watch_providers:s.id,watch_region:"US",with_watch_monetization_types:"flatrate",sort_by:s.sort,page:s.page};if(s.genre)args.with_genres=s.genre;if(s.year)args[s.kind==="movie"?"primary_release_year":"first_air_date_year"]=s.year;if(s.rating)args["vote_average.gte"]=s.rating;const data=await tmdb(endpoint,args);if(navId!==navigationSequence||s!==serviceState||!grid.isConnected)return;grid.insertAdjacentHTML("beforeend",(data.results||[]).map(card).join(""));document.querySelector(".service-results-head span").textContent=data.total_results+" results";if(s.page>=(data.total_pages||1))button.remove();else{button.disabled=false;button.textContent="Load more titles"}}catch(e){if(navId===navigationSequence&&s===serviceState&&grid.isConnected){s.page--;button.disabled=false;button.textContent="Try again";notify(e.message)}}}
// Fill in the values below when you are ready to accept support.
const SUPPORT={PayPal:"",Bitcoin:"",Ethereum:"","USDT (TRC20)":"","M-Pesa":""};
function support(){
 setPage(`<section class="support-page"><a class="back-link" href="#home">← Back</a><h1>Support the developer</h1><p>NYX is built by one person. If you enjoy it, you can help keep it going.</p>${Object.entries(SUPPORT).map(([name,value])=>`<div class="support-row"><strong>${esc(name)}</strong><code>${value?esc(value):"Coming soon"}</code>${value?`<button type="button" class="button button-secondary" data-copy="${esc(value)}">Copy</button>`:""}</div>`).join("")}</section>`,"Support");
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
function settings(){
 setPage(`<div class="settings-shell"><aside class="settings-nav"><span>SETTINGS</span>${[["appearance",'<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor"/></svg>',"Appearance"],["integrations",'<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3v5M15 3v5M7 8h10v3a5 5 0 0 1-10 0zM12 16v5"/></svg>',"Integrations"],["notifications",'<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/></svg>',"Notifications"],["about",'<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/></svg>',"About"]].map(([k,icon,n],index)=>`<button type="button" data-tab="${k}" class="${index?"":"active"}"><i>${icon}</i>${n}</button>`).join("")}</aside><div class="settings-main">
 <div class="settings-layout">
  <section class="settings-panel" data-panel="appearance"><span class="eyebrow">APPEARANCE</span><h2>Theme</h2><p>Changes the background, glow and accent colour. Your choice is saved on this device.</p><div class="theme-grid">${Object.entries(THEMES).map(([v,[n,accent,bg,glow]])=>`<button class="swatch theme-card ${config.accent===v?"selected":""}" data-accent="${v}" aria-pressed="${config.accent===v}" style="--a:${accent};--b:${bg};--g:${glow}"><span class="theme-preview"><i></i><b></b><em></em></span>${n}</button>`).join("")}</div><h2>Browsing density</h2><p>Choose how much content you want to see at once.</p><div class="choice-row"><button class="choice ${config.density==="comfortable"?"selected":""}" data-density="comfortable">Comfortable</button><button class="choice ${config.density==="compact"?"selected":""}" data-density="compact">Compact</button></div><h2>Motion effects</h2><p>Keep transitions subtle or turn them off for a calmer experience.</p><label class="toggle-row"><span>Interface animations</span><input type="checkbox" id="motion-toggle" ${config.motion?"checked":""}><span class="toggle-ui"></span></label></section>
  <section class="settings-panel" data-panel="integrations"><span class="eyebrow">INTEGRATIONS</span><h2>Connect your services</h2>${[["FebBox","Add your access key"],["Trakt","Sync what you watch"],["Simkl","Track films, series and anime"]].map(([name,text])=>`<div class="soon-row"><div><strong>${name}</strong><p>${text}</p></div><span>Coming soon</span></div>`).join("")}</section>
  <section class="settings-panel" data-panel="notifications"><span class="eyebrow">NOTIFICATIONS</span><h2>From the developer</h2>${NOTICES.map(m=>`<div class="soon-row"><div><strong>${esc(m.title)}</strong><p>${esc(m.text)}</p></div><span>${esc(m.date)}</span></div>`).join("")||"<p>No messages yet.</p>"}</section>
  <section class="settings-panel about-panel" data-panel="about"><span class="eyebrow">ABOUT</span><h2>NYX, your cinema companion.</h2><p>Discover films and series and keep your own list. Catalogue data and artwork come from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
   <details><summary>Legal and DMCA</summary><p>NYX does not upload or store video files. Players are embedded from third-party services, which NYX does not control. You are responsible for following the laws where you live.</p><p>Rights holders can request removal of a link by sending: the work concerned, the address of the page, your contact details, a statement of good-faith belief that the use is unauthorised, a statement under penalty of perjury that the notice is accurate and that you may act for the owner, and your signature. Send it to ${CONTACT_EMAIL?esc(CONTACT_EMAIL):"(contact address coming soon)"}.</p></details>
   <details><summary>Privacy policy</summary><p>Your list, watch history and preferences are stored in this browser. If you sign in with Google, they are also saved to our cloud database (Supabase) with your account email, so they can sync between devices.</p><p>Loading pages sends requests to TMDB and Google Fonts. Trailers come from YouTube and playback from third-party players; these services receive your IP address and may set their own cookies.</p><p>You can clear your data below or in your browser. For deletion of synced data, contact ${CONTACT_EMAIL?esc(CONTACT_EMAIL):"the developer (contact coming soon)"}.</p></details>
   <details><summary>Supporters and contributions</summary><p>No supporters listed yet. <a href="#support">Support the developer</a>.</p></details>
   <details><summary>FAQ</summary><p>Questions and answers are coming soon.</p></details>
   <button class="button button-secondary" id="clear-list">Clear my list</button></section>
 </div></div></div>`,"Settings");
 const tabs=[...document.querySelectorAll("[data-tab]")];
 const show=key=>{tabs.forEach(t=>t.classList.toggle("active",t.dataset.tab===key));document.querySelectorAll("[data-panel]").forEach(p=>p.hidden=p.dataset.panel!==key)};
 tabs.forEach(t=>t.addEventListener("click",()=>show(t.dataset.tab)));
 const want=location.hash.split("/")[1];show(want==="faq"?"about":tabs.some(t=>t.dataset.tab===want)?want:"appearance");
 document.querySelectorAll("[data-accent]").forEach(b=>b.addEventListener("click",()=>{const next=b.dataset.accent;if(!Object.hasOwn(THEMES,next)||next===config.accent)return;config.accent=next;localStorage.setItem("nyx.accent",next);window.dispatchEvent(new Event("nyx:local-data-changed"));applyPrefs();document.querySelectorAll("[data-accent]").forEach(swatch=>{const selected=swatch===b;swatch.classList.toggle("selected",selected);swatch.setAttribute("aria-pressed",String(selected))})}));
 document.querySelectorAll("[data-density]").forEach(b=>b.addEventListener("click",()=>{const next=b.dataset.density;if(!["comfortable","compact"].includes(next)||next===config.density)return;config.density=next;localStorage.setItem("nyx.density",next);window.dispatchEvent(new Event("nyx:local-data-changed"));applyPrefs();document.querySelectorAll("[data-density]").forEach(choice=>{const selected=choice===b;choice.classList.toggle("selected",selected);choice.setAttribute("aria-pressed",String(selected))})}));
 document.querySelector("#motion-toggle").addEventListener("change",e=>{config.motion=e.target.checked;localStorage.setItem("nyx.motion",config.motion?"on":"off");window.dispatchEvent(new Event("nyx:local-data-changed"));applyPrefs()});
 document.querySelector("#clear-list").addEventListener("click",()=>{if(confirm("Remove all saved titles from this profile?")){clearWatchlist();notify("Watchlist cleared.");settings()}});
}async function details(type,id){const navId=navigationSequence;setPage(loading(),"Title",navId);if(!hasApiKey()){setPage(setup(),"Setup",navId);return}try{const x=await tmdb(`/${type}/${id}`,{append_to_response:"credits,videos,watch/providers"});if(navId!==navigationSequence)return;const saved=isSaved({...x,media_type:type}),resumeItem=readHistory().find(h=>h.id===x.id&&h.media_type===type&&h.started&&!h.completed),resumeLabel=resumeItem?"Resume":"Play",trailer=(x.videos?.results||[]).find(v=>v.site==="YouTube"&&v.type==="Trailer")||(x.videos?.results||[]).find(v=>v.site==="YouTube"),cast=(x.credits?.cast||[]).slice(0,10),genresList=(x.genres||[]).map(g=>g.name),back=detailReturnHash||"#home",backdrop=x.backdrop_path?posterUrl(x.backdrop_path,"w1280"):"",providersFound=x["watch/providers"]?.results?.US?.flatrate||[];let episodes="";if(type==="tv"&&x.seasons?.length)episodes=`<section class="detail-section"><div class="section-heading"><h2>Seasons & episodes</h2><span>${x.number_of_seasons||x.seasons.length} seasons</span></div><label class="season-pick">Season <select id="season-pick">${x.seasons.filter(s=>s.season_number>0||x.seasons.length===1).map(s=>`<option value="${s.season_number}">${esc(s.name)} (${s.episode_count||0} episodes)</option>`).join("")}</select></label><div id="episode-list"></div></section>`;setPage(`<div class="detail-page"><a class="back-link" href="${back}">← Back</a><section class="detail-hero" style="${backdrop?`--detail-image:url('${backdrop}')`:""}"><div class="detail-shade"></div><div class="detail-main"><div class="detail-poster">${x.poster_path?`<img src="${posterUrl(x.poster_path)}" alt="${esc(titleOf(x))} poster">`:""}</div><div class="detail-copy"><span class="eyebrow">${type==="tv"?"SERIES":"FEATURE FILM"} · ${esc(yearOf(x))}</span><h1>${esc(titleOf(x))}</h1><div class="detail-meta"><span>★ ${x.vote_average?Number(x.vote_average).toFixed(1):"NR"} / 10</span><span>${esc(type==="tv"?(x.number_of_seasons||0)+" seasons":(x.runtime||"—")+" min")}</span><span>${esc(genresList.join(" · "))}</span></div><p class="detail-overview">${esc(x.overview||"No description available.")}</p><div class="detail-actions"><a class="button play-title-button" href="#play/${type}/${x.id}">${resumeLabel}</a><button class="button button-secondary save-title-button" id="save-title">${saved?"✓ In my list":"＋ Add to my list"}</button></div></div></div></section><div class="detail-content">${trailer?`<section class="trailer-section"><div class="section-heading"><div><span class="eyebrow">OFFICIAL VIDEO</span><h2>Watch the trailer</h2></div><span>YouTube</span></div><div class="trailer-frame"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(trailer.key)}?rel=0" title="${esc(titleOf(x))} trailer" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div></section>`:'<section class="trailer-section trailer-unavailable"><div class="section-heading"><h2>Trailer</h2></div><p class="muted">A YouTube trailer isn’t available for this title yet.</p></section>'}${episodes}<section class="detail-section"><div class="section-heading"><h2>Cast & crew</h2><span>Featured cast</span></div><div class="cast-grid">${cast.map(p=>`<div class="cast-card">${p.profile_path?`<img loading="lazy" src="${posterUrl(p.profile_path,"w185")}" alt="">`:'<div class="cast-placeholder">NYX</div>'}<strong>${esc(p.name)}</strong><span>${esc(p.character||"")}</span></div>`).join("")}</div></section>${providersFound.length?`<section class="detail-section"><h2>Available to stream</h2><div class="provider-row">${providersFound.map(p=>`<span class="provider-pill">${p.logo_path?`<img src="${posterUrl(p.logo_path,"w92")}" alt="">`:""}${esc(p.provider_name)}</span>`).join("")}</div></section>`:""}</div></div>`,titleOf(x));document.querySelector("#save-title").addEventListener("click",()=>{try{const r=toggleSaved({...x,media_type:type,backdrop_path:x.backdrop_path,genre_ids:(x.genres||[]).map(g=>g.id)});notify(r.saved?"Added to your list.":"Removed from your list.");document.querySelector("#save-title").textContent=r.saved?"✓ In my list":"＋ Add to my list"}catch(e){notify(e.message)}});const pick=document.querySelector("#season-pick");if(pick){const last=readHistory().find(h=>h.id===x.id&&h.media_type==="tv")?.season;if([...pick.options].some(o=>Number(o.value)===last))pick.value=String(last);pick.addEventListener("change",()=>loadEpisodes(id,pick.value));loadEpisodes(id,pick.value)}}catch(e){setPage(errorHTML(e),"Title",navId)}}
async function playback(type,id){
 const navId=navigationSequence;
 if(!["movie","tv"].includes(type)){setPage(errorHTML(new Error("Unsupported title type.")),"Playback",navId);return}
 setPage(loading(),"Now playing",navId);
 try{
  const x=await tmdb("/"+type+"/"+encodeURIComponent(id));
  if(navId!==navigationSequence)return;
  const name=titleOf(x),year=yearOf(x),backdrop=x.backdrop_path?posterUrl(x.backdrop_path,"w1280"):"",historyItem=readHistory().find(item=>item.id===x.id&&item.media_type===type),seasons=(x.seasons||[]).filter(season=>season.season_number>0);
  const [linkSeason,linkEpisode]=location.hash.split("/").slice(3).map(Number);
  let selectedSeason=linkSeason||historyItem?.season||seasons[0]?.season_number||1,selectedEpisode=linkEpisode||(linkSeason?1:historyItem?.episode)||1,seasonRequest=0;
  const episodePath=()=>"/"+encodeURIComponent(selectedSeason)+"/"+encodeURIComponent(selectedEpisode);
  const providerNames={zxcstream:"ZXCStream",vidqueen:"VidQueen",vidy:"Vidy",vidstuck:"VidStuck",vidnest:"VidNest",viduki:"Viduki · API 1"};
  let selectedProvider=Object.keys(providerNames)[0];
  const providerUrl=()=>{
   const movie=type==="movie",baseId=encodeURIComponent(id),ep=episodePath();
   switch(selectedProvider){
    case "zxcstream":return "https://zxcstream.cc/player/"+(movie?"movie/"+baseId:"tv/"+baseId+ep);
     case "viduki":return "https://www.viduki.net/1/"+(movie?"movie/"+baseId:"tv/"+baseId+ep)+"?color=c21a35";
    case "vidy":return "https://vidy.st/"+(movie?"movie/"+baseId:"tv/"+baseId+ep)+"?color=c21a35&nextEpisode=true&episodeSelector=true&autoplayNextEpisode=true";
    case "vidnest":return "https://vidnest.fun/"+(movie?"movie/"+baseId:"tv/"+baseId+ep);
    case "vidstuck":return "https://vidstuck.cc/embed/"+(movie?"movie/"+baseId:"tv/"+baseId+ep);
    default:return movie?"https://vidqueen.st/embed/movie/"+baseId+"?showNextEpisode=true&primarycolor=c21a35&secondarycolor=0a0708&icon=outline&iconsize=1.25":"https://vidqueen.st/embed/tv/"+baseId+ep+"?showNextEpisode=true&primarycolor=c21a35&secondarycolor=0a0708&icon=outline&iconsize=1.25";
   }
  };
  let html='<main class="playback-page"><a class="back-link playback-back" href="#title/'+type+'/'+encodeURIComponent(id)+'">← Back to title</a>';
  html+='<section class="playback-heading"><div><span class="eyebrow">NYX CINEMA</span><h1>'+esc(name)+'</h1><p>'+esc(year)+' · '+(type==="tv"?"Series":"Feature film")+'</p></div><span class="playback-status service-ready"><i></i> Select a playback source</span></section>';
  html+='<section class="episode-source-picker provider-picker"><div><span class="eyebrow">PLAYBACK SOURCE</span><h2>Choose a server</h2></div><label>Server<select id="playback-provider">'+Object.entries(providerNames).map(([key,label])=>'<option value="'+key+'" '+(selectedProvider===key?"selected":"")+'>'+label+'</option>').join("")+'</select></label></section>';
  if(type==="tv"){
   html+='<section class="episode-source-picker"><div><span class="eyebrow">EPISODE</span><h2>Choose an episode</h2></div><label>Season<select id="source-season">'+seasons.map(season=>'<option value="'+season.season_number+'" '+(Number(selectedSeason)===season.season_number?"selected":"")+'>'+esc(season.name||"Season "+season.season_number)+'</option>').join("")+'</select></label><label>Episode<select id="source-episode"><option value="">Loading episodes…</option></select></label></section>';
  }
  html+='<section class="cinema-player vidqueen-player" id="cinema-player" style="'+(backdrop?'--player-backdrop:url(\''+backdrop+'\')':'')+'"><div class="player-provider-placeholder"><span class="load-line"></span><small class="load-text">Loading</small><p>Preparing player…</p></div></section>';
  html+='<section class="playback-info"><div><span class="eyebrow">PLAYBACK</span><h2 id="playback-provider-name">'+esc(providerNames[selectedProvider])+'</h2><p>Playback is supplied by the selected third-party embed provider. NYX saves the title and episode you select so you can continue later; exact timestamps depend on provider support.</p></div><button class="button button-secondary" id="mark-episode-watched">Mark watched</button><a class="button button-secondary" href="#title/'+type+'/'+encodeURIComponent(id)+'">Title details</a></section></main>';
  setPage(html,"Now playing · "+name,navId);
  const playerHost=document.querySelector("#cinema-player");
  const renderProvider=()=>{
   if(!playerHost?.isConnected)return;
   playerHost.innerHTML='<iframe class="nyx-stream-embed" src="'+providerUrl()+'" title="'+esc(name)+' on '+esc(providerNames[selectedProvider])+'" allowfullscreen allow="encrypted-media; autoplay *; fullscreen *; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin"></iframe>';
   trackWatch({...x,media_type:type,genre_ids:(x.genres||[]).map(g=>g.id)},type==="tv"?selectedSeason:null,type==="tv"?selectedEpisode:null,(x.runtime||x.episode_run_time?.[0]||45)*60);
   const providerName=document.querySelector("#playback-provider-name");if(providerName)providerName.textContent=providerNames[selectedProvider];
  };
  document.querySelector("#playback-provider")?.addEventListener("change",event=>{
   selectedProvider=event.target.value;
   renderProvider();
  });
  const loadSeason=async season=>{
   const request=++seasonRequest;selectedSeason=Number(season);
   const episodeSelect=document.querySelector("#source-episode");if(!episodeSelect)return;
   episodeSelect.innerHTML='<option value="">Loading…</option>';
   try{
    const data=await tmdb("/tv/"+encodeURIComponent(id)+"/season/"+selectedSeason);
    if(request!==seasonRequest||navId!==navigationSequence)return;
    const episodes=data.episodes||[];
    episodeSelect.innerHTML=episodes.map(ep=>'<option value="'+ep.episode_number+'">E'+String(ep.episode_number).padStart(2,"0")+' · '+esc(ep.name)+'</option>').join("")||'<option value="">No episodes found</option>';
    selectedEpisode=request===1&&linkEpisode&&episodes.some(e=>e.episode_number===linkEpisode)?linkEpisode:historyItem?.season===selectedSeason?historyItem.episode||episodes[0]?.episode_number||1:episodes[0]?.episode_number||1;
    episodeSelect.value=String(selectedEpisode);
    renderProvider();
   }catch(error){if(request===seasonRequest&&navId===navigationSequence)episodeSelect.innerHTML='<option value="">Unable to load episodes</option>'}
  };
  document.querySelector("#mark-episode-watched")?.addEventListener("click",()=>{markEpisodeWatched({...x,media_type:type,genre_ids:(x.genres||[]).map(g=>g.id)},{season:type==="tv"?selectedSeason:null,episode:type==="tv"?selectedEpisode:null});notify(type==="tv"?"Episode marked as watched.":"Title marked as watched.");});
  if(type==="tv"){
   document.querySelector("#source-season")?.addEventListener("change",event=>loadSeason(event.target.value));
   document.querySelector("#source-episode")?.addEventListener("change",event=>{selectedEpisode=Number(event.target.value);renderProvider()});
   await loadSeason(selectedSeason);
  }else renderProvider();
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
 let localSearchSequence=0;
 const search=async query=>{const q=query.trim(),seq=++localSearchSequence;if(!q){results.innerHTML='<p class="muted">Start typing to explore the catalogue.</p>';return}results.innerHTML=loading();try{const data=await tmdb("/search/multi",{query:q,include_adult:"false"});if(seq!==localSearchSequence||!results.isConnected)return;const items=(data.results||[]).filter(x=>["movie","tv"].includes(x.media_type));results.innerHTML=items.length?'<div class="search-overlay-grid">'+items.slice(0,24).map(card).join("")+'</div>':'<p class="muted">No matching titles found.</p>'}catch(e){if(seq===localSearchSequence&&results.isConnected)results.innerHTML=errorHTML(e)}};
 input.value=initialQuery;if(initialQuery)search(initialQuery);input.addEventListener("input",()=>{clearTimeout(timer);timer=setTimeout(()=>search(input.value),160)});
 document.querySelector("#full-search-form").addEventListener("submit",event=>{event.preventDefault();clearTimeout(timer);search(input.value)});
 document.querySelector("#close-full-search").addEventListener("click",()=>{document.body.classList.remove("search-page-open");home()});input.focus();
}


document.querySelector(".topbar-menu-panel")?.addEventListener("click",event=>{if(event.target.closest("a"))document.querySelector(".topbar-menu")?.removeAttribute("open")});document.addEventListener("click",event=>{const menu=document.querySelector(".topbar-menu");if(menu&&!menu.contains(event.target))menu.removeAttribute("open")});
window.addEventListener("hashchange",navigate);navigate();

const quickSearch=Object.assign(document.createElement("button"),{type:"button",className:"quick-search",innerHTML:'<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><span>What do you want to watch?</span>',hidden:true});
const toTop=Object.assign(document.createElement("button"),{type:"button",className:"to-top",innerHTML:'<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',ariaLabel:"Back to top",title:"Back to top",hidden:true});
document.body.append(quickSearch,toTop);
const onScroll=()=>{const deep=window.scrollY>420;document.body.classList.toggle("scrolled",deep&&!!document.querySelector("#home-search-input"));toTop.hidden=!deep;quickSearch.hidden=!deep||!document.querySelector("#home-search-input")};
window.addEventListener("scroll",onScroll,{passive:true});window.addEventListener("hashchange",onScroll);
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
let previousDetailScroll=window.scrollY;
window.addEventListener("scroll",()=>{
 const isDetail=!!document.querySelector(".detail-page"),current=window.scrollY;
 if(!isDetail){backButton.classList.remove("scroll-away");previousDetailScroll=current;return}
 if(current<36||current<previousDetailScroll-2)backButton.classList.remove("scroll-away");
 else if(current>previousDetailScroll+2)backButton.classList.add("scroll-away");
 previousDetailScroll=current;
},{passive:true});
window.addEventListener("hashchange",()=>{const next=location.hash||"#home";// The player is never kept as a step to go back to, so Back cannot loop into it.
 if(trail[trail.length-1]?.startsWith("#play/"))trail.pop();
 const seen=trail.indexOf(next);if(seen>=0)trail.length=seen+1;else trail.push(next);placeBack()});
backButton.addEventListener("click",()=>{location.replace(trail[trail.length-2]||"#home")});placeBack();
// Horizontal shelves have no decorative edge fades; keep their scrolling native.
