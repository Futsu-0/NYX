import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { URL } from "node:url";
import { lookup } from "node:dns/promises";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8000);
const HOST = process.env.HOST || "127.0.0.1";
const SUPABASE_URL = process.env.SUPABASE_URL?.trim() || "";
const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY?.trim() || "";
const tmdbBuckets = new Map();
const febboxBuckets = new Map();

const febboxPlaybackBuckets = new Map();
const febboxCache = new Map();
let showboxCooldownUntil = 0;
const FEB_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";
const febSleep = ms => new Promise(resolve => setTimeout(resolve, ms));
function febNorm(value){return String(value||"").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g," ").trim()}
function febScore(a,b){const x=febNorm(a),y=febNorm(b);if(!x||!y)return 0;if(x===y)return 1;const grams=s=>{const out=[];for(let i=0;i<s.length-1;i++)out.push(s.slice(i,i+2));return out};const ax=grams(x),by=grams(y);if(!ax.length||!by.length)return 0;let hits=0,pool=[...by];for(const g of ax){const i=pool.indexOf(g);if(i>=0){hits++;pool.splice(i,1)}}return 2*hits/(ax.length+by.length)}
function febDecode(s){return String(s||"").replace(/&amp;/g,"&").replace(/&#39;|&#x27;/gi,"'").replace(/&quot;/g,'"')}
async function febFetch(url,options={}){return fetch(url,{...options,signal:AbortSignal.timeout(20000),headers:{"user-agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36","accept":"text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8","accept-language":"en-US,en;q=0.9","cache-control":"no-cache","pragma":"no-cache","upgrade-insecure-requests":"1","sec-fetch-dest":"document","sec-fetch-mode":"navigate","sec-fetch-site":"same-origin","sec-fetch-user":"?1",...(options.headers||{})}})}
async function febApi(path,token,shareKey,params={}){const u=new URL("https://www.febbox.com"+path);for(const [k,v] of Object.entries(params))u.searchParams.set(k,String(v));const r=await febFetch(u,{headers:{"cookie":"ui="+token,"x-requested-with":"XMLHttpRequest","referer":shareKey?"https://www.febbox.com/share/"+shareKey:"https://www.febbox.com/console","accept":"application/json, text/javascript, */*; q=0.01"}});if(!r.ok)throw new Error(r.status===401||r.status===403?"FEB rejected the saved token. Reconnect it in Settings → Integrations.":"FEB returned an error while resolving this video.");return r.json()}
function febShareKey(link){try{const u=new URL(link);if(!u.hostname.endsWith("febbox.com"))return null;return u.pathname.split("/").filter(Boolean).pop()||null}catch{return null}}
async function febFindShare(title,year,type,altTitles=[]){
 const now=Date.now(),cooldownKey="showbox-failure:"+type+":"+febNorm(title)+":"+year,cachedFailure=febboxCache.get(cooldownKey);
 if(showboxCooldownUntil>now)throw new Error("ShowBox is rate-limiting NYX (HTTP 429). Automatic retries are paused for a few minutes; try again later.");
 if(cachedFailure&&cachedFailure.until>now)throw new Error(cachedFailure.message);
 const queries=[...new Set([title,...altTitles].map(v=>String(v||"").trim()).filter(Boolean))];
 const cacheKey="share:"+type+":"+febNorm(title)+":"+year,old=febboxCache.get(cacheKey);
 if(old&&old.until>Date.now())return old.key;
 let reason="ShowBox did not return a matching FEBBox share.";
 const inspectPage=async path=>{
  const dr=await febFetch("https://www.showbox.media"+path);
  if(!dr.ok){reason="ShowBox title page returned HTTP "+dr.status+".";if(dr.status===429){showboxCooldownUntil=Date.now()+10*60*1000;febboxCache.set(cooldownKey,{message:"ShowBox is rate-limiting NYX (HTTP 429). Automatic retries are paused for 10 minutes; try again later.",until:showboxCooldownUntil});}return null}
  const page=await dr.text();
  const patterns=[
   /url\s*:\s*["']\/index\/share_link["'][\s\S]{0,500}?data\s*:\s*\{[\s\S]{0,180}?["']id["']\s*:\s*(\d+)\s*,\s*["']type["']\s*:\s*(\d)/i,
   /["']id["']\s*:\s*(\d+)\s*,\s*["']type["']\s*:\s*(\d)[\s\S]{0,250}?share_link/i,
   /share_link[\s\S]{0,350}?["']id["']\s*:\s*(\d+)[\s\S]{0,100}?["']type["']\s*:\s*(\d)/i
  ];
  let match=null;for(const pattern of patterns){match=page.match(pattern);if(match)break}
  if(!match){reason="ShowBox opened the title page, but its share-link metadata could not be read.";return null}
  const lr=await febFetch("https://www.showbox.media/index/share_link?id="+match[1]+"&type="+match[2],{headers:{"x-requested-with":"XMLHttpRequest","referer":"https://www.showbox.media"+path}});
  if(!lr.ok){reason="ShowBox title page loaded, but share-link lookup returned HTTP "+lr.status+".";if(lr.status===429){showboxCooldownUntil=Date.now()+10*60*1000;febboxCache.set(cooldownKey,{message:"ShowBox is rate-limiting NYX (HTTP 429). Automatic retries are paused for 10 minutes; try again later.",until:showboxCooldownUntil});}return null}
  const data=await lr.json().catch(()=>null),key=febShareKey(data?.data?.link||"");
  if(!key){reason="ShowBox title page did not return a FEBBox share link.";return null}
  febboxCache.set(cacheKey,{key,until:Date.now()+7200000});return key;
 };
 // Try predictable title pages first. This avoids ShowBox's search endpoint,
 // which can reject automated requests with HTTP 403.
 const kind=type==="tv"?"tv":"movie",prefix=type==="tv"?"t":"m";
 for(const query of queries){
  const slug=febNorm(query).replace(/\s+/g,"-");
  if(!slug||!year)continue;
  const direct="/"+kind+"/"+prefix+"-"+slug+"-"+year;
  const key=await inspectPage(direct);if(key)return key;if(showboxCooldownUntil>Date.now())throw new Error("ShowBox is rate-limiting NYX (HTTP 429). Automatic retries are paused for 10 minutes; try again later.");
 }
 // Search is only a fallback when a direct title page cannot be resolved.
 for(const query of queries){
  const su=new URL("https://www.showbox.media/search");su.searchParams.set("keyword",query);
  let sr;try{sr=await febFetch(su,{headers:{referer:"https://www.showbox.media/"}})}catch(error){reason="Could not reach ShowBox search ("+String(error?.name||"network error")+").";continue}
  if(!sr.ok){reason="ShowBox search returned HTTP "+sr.status+".";if(sr.status===429){showboxCooldownUntil=Date.now()+10*60*1000;const message="ShowBox is rate-limiting NYX (HTTP 429). Automatic retries are paused for 10 minutes; try again later.";febboxCache.set(cooldownKey,{message,until:showboxCooldownUntil});throw new Error(message)}continue}
  const html=await sr.text(),seen=new Set(),candidates=[];
  const re=/<a\b[^>]*?href\s*=\s*(["'])(.*?)\1[^>]*>/gi;let m;
  while((m=re.exec(html))!==null){
   let path=febDecode(m[2]);
   try{const u=new URL(path,"https://www.showbox.media");if(u.hostname!=="www.showbox.media")continue;path=u.pathname}catch{continue}
   const bits=path.match(/^\/(movie|tv)\/(?:m|t)-(.+?)-(\d{4})\/?$/i);if(!bits)continue;
   path=path.replace(/\/$/,"");if(seen.has(path))continue;seen.add(path);
   if((bits[1].toLowerCase()==="tv"?"tv":"movie")!==type)continue;
   let score=febScore(query,bits[2].replace(/-/g," "));const cy=Number(bits[3]);
   if(year&&cy){const diff=Math.abs(year-cy);score+=diff===0?.15:diff===1?-.05:-.35}
   if(score>=.72)candidates.push({path,score});
  }
  candidates.sort((a,b)=>b.score-a.score);
  if(!candidates.length){reason="ShowBox search loaded, but its results contained no confident "+type+" match.";continue}
  for(const c of candidates.slice(0,5)){const key=await inspectPage(c.path);if(key)return key;if(showboxCooldownUntil>Date.now())throw new Error("ShowBox is rate-limiting NYX (HTTP 429). Automatic retries are paused for 10 minutes; try again later.");}
 }
 throw new Error(reason);
}
async function febList(token,key,parent=0){const d=await febApi("/file/file_share_list",token,key,{share_key:key,pwd:"",parent_id:parent,is_html:0});if(!Array.isArray(d?.data?.file_list))throw new Error("FEB could not list files in the matched share.");return d.data.file_list.map(f=>({fid:String(f.fid),name:String(f.file_name||f.name||""),dir:Boolean(f.is_dir)||f.type==="folder"}))}
async function febFiles(token,key,parent=0,depth=0){if(depth>4)return[];const entries=await febList(token,key,parent),out=[];for(const f of entries){if(f.dir){await febSleep(180);out.push(...await febFiles(token,key,f.fid,depth+1))}else out.push(f)}return out}
function febAttr(tag,name){const re=new RegExp(name+"\\s*=\\s*(['\\\"])(.*?)\\1","i"),m=tag.match(re);return m?m[2].replace(/&amp;/g,"&"):""}
async function febLinks(token,key,file){const d=await febApi("/console/video_quality_list",token,key,{fid:file.fid}),html=String(d?.html||""),tags=html.match(/<[^>]*class=["'][^"']*file_quality[^"']*["'][^>]*>/gi)||[],out=[];for(const tag of tags){const raw=febAttr(tag,"data-url");if(!raw)continue;let u;try{u=new URL(raw)}catch{continue}const h=u.hostname.toLowerCase(),hostOk=h==="febbox.com"||h.endsWith(".febbox.com")||h==="shegu.net"||h.endsWith(".shegu.net");if(u.protocol!=="https:"||!hostOk||!/\.(mp4|m4v|webm)(\?|$)/i.test(u.pathname+u.search))continue;const q=(febAttr(tag,"data-quality")+" "+tag).toLowerCase(),quality=/2160|4k/.test(q)?"4K":/1080/.test(q)?"1080p":/720/.test(q)?"720p":/480/.test(q)?"480p":/360/.test(q)?"360p":"Original";out.push({url:u.href,quality,filename:file.name})}return out}
async function febResolve(body){
 const token=String(body.token||"").trim(),title=String(body.title||"").trim(),type=body.type==="tv"?"tv":"movie",year=Number(body.year)||null,season=Number(body.season)||null,episode=Number(body.episode)||null;
 if(token.length<8||token.length>8192||/\s/.test(token))throw new Error("Your saved FEB token is missing or invalid. Reconnect it in Settings → Integrations.");
 if(!title||title.length>180)throw new Error("A valid title is required.");
 const knownShares={"335984":"H20Arjeh"};const knownKey=knownShares[String(body.tmdbId||"")];let titleVariants=Array.isArray(body.altTitles)?body.altTitles:[];const tmdbId=String(body.tmdbId||"").trim();if(!knownKey&&TMDB_API_KEY&&/^\d{1,12}$/.test(tmdbId)){try{const altUrl=new URL("https://api.themoviedb.org/3/"+type+"/"+tmdbId+"/alternative_titles");altUrl.searchParams.set("api_key",TMDB_API_KEY);const altResponse=await fetch(altUrl,{headers:{accept:"application/json"},signal:AbortSignal.timeout(10000)});if(altResponse.ok){const altData=await altResponse.json();const remoteTitles=Array.isArray(altData?.titles)?altData.titles:Array.isArray(altData?.results)?altData.results:[];titleVariants=[...titleVariants,...remoteTitles.map(item=>item?.title||item?.name||"")].filter(Boolean).slice(0,24)}}catch{}}const key=knownKey||await febFindShare(title,year,type,titleVariants);
 let files;
 if(type==="tv"){if(!season||!episode)throw new Error("Choose a season and episode first.");const top=await febList(token,key),folder=top.find(f=>f.dir&&new RegExp("season[^0-9]{0,3}0*"+season+"\\b","i").test(f.name));const all=folder?await febFiles(token,key,folder.fid,1):await febFiles(token,key);const s=String(season).padStart(2,"0"),e=String(episode).padStart(2,"0");files=all.filter(f=>/\.(mp4|m4v|webm)$/i.test(f.name)&&new RegExp("(s"+s+"e"+e+"|\\b"+season+"x"+e+"\\b|season\\s*"+season+".*episode\\s*"+episode+")","i").test(f.name))}
 else files=(await febFiles(token,key)).filter(f=>/\.(mp4|m4v|webm)$/i.test(f.name)).slice(0,8);
 if(!files.length)throw new Error(type==="tv"?"FEBBox couldn't match that episode's filename.":"No browser-compatible MP4/WebM files were found in this FEBBox share.");
 const streams=[];for(const f of files){try{streams.push(...await febLinks(token,key,f))}catch{}await febSleep(180)}
 if(!streams.length)throw new Error("FEBBox did not return a browser-compatible direct video link. Try another server.");
 const rank={"4K":0,"1080p":1,"720p":2,"480p":3,"360p":4,"Original":5};streams.sort((a,b)=>(rank[a.quality]??9)-(rank[b.quality]??9));return {streams:streams.slice(0,12),source:"FEBBox"};
}

async function pstreamResolve(body){
 const id=String(body.tmdbId||"").trim(),type=body.type==="tv"?"tv":"movie",season=Number(body.season)||null,episode=Number(body.episode)||null;
 if(!/^\d{1,12}$/.test(id))throw Error("A valid TMDB ID is required.");
 if(type==="tv"&&(!season||!episode))throw Error("Choose a season and episode first.");
 let imdb=String(body.imdbId||"").trim();
 if(!/^tt\d+$/.test(imdb)){
  if(!TMDB_API_KEY)throw Error("NYX could not supply an IMDb ID and TMDB_API_KEY is not configured on the server.");
  const cacheKey="pstream-imdb:"+type+":"+id,old=febboxCache.get(cacheKey);imdb=old&&old.until>Date.now()?old.value:"";
  if(!imdb){const r=await fetch("https://api.themoviedb.org/3/"+type+"/"+id+"/external_ids?api_key="+encodeURIComponent(TMDB_API_KEY),{headers:{accept:"application/json"},signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error("TMDB could not look up the IMDb ID.");const d=await r.json();imdb=String(d.imdb_id||"");if(!/^tt\d+$/.test(imdb))throw Error("TMDB has no IMDb ID for this title.");febboxCache.set(cacheKey,{value:imdb,until:Date.now()+86400000})}
 }
 const endpoint=type==="movie"?"https://fed-api.pstream.mov/movie/"+imdb:"https://fed-api.pstream.mov/tv/"+imdb+"/"+season+"/"+episode;
 const r=await fetch(endpoint,{headers:{accept:"pstream.org",origin:"https://pstream.mov",referer:"https://pstream.mov/media/tmdb-"+type+"-"+imdb,region:"Asia","user-agent":FEB_UA},signal:AbortSignal.timeout(18000)});
 if(!r.ok)throw Error("PStream returned HTTP "+r.status+".");
 const d=await r.json(),out=[];
 const add=(url,q,label)=>{try{const u=new URL(url);if(u.protocol==="https:"&&/\.(mp4|m4v|webm)(\?|$)/i.test(u.pathname+u.search))out.push({url:u.href,quality:(/2160|4k/i.test(String(q))?"4K":/1080/i.test(String(q))?"1080p":/720/i.test(String(q))?"720p":/480/i.test(String(q))?"480p":/360/i.test(String(q))?"360p":"Auto"),filename:String(label||d.name||"PStream")})}catch{}};
 if(d?.streams&&typeof d.streams==="object"){for(const [q,url] of Object.entries(d.streams))if(typeof url==="string")add(url,q,d.name)}
 else if(Array.isArray(d?.sources)){for(const x of d.sources)add(x.url,x.quality,d.name)}
 else if(Array.isArray(d?.data)){for(const x of d.data)add(x.url||x.file,x.quality||x.label,d.name)}
 if(!out.length)throw Error("PStream returned no browser-compatible MP4/WebM streams.");
 const rank={"4K":0,"1080p":1,"720p":2,"480p":3,"360p":4};out.sort((a,b)=>(rank[a.quality]??5)-(rank[b.quality]??5));
 return {source:"PStream",streams:out.slice(0,12)};
}



async function independentProviderResolve(body,provider){
 const id=String(body.tmdbId||"").trim(),type=body.type==="tv"?"tv":"movie",season=Number(body.season)||null,episode=Number(body.episode)||null;
 if(!/^\d{1,12}$/.test(id))throw Error("A valid TMDB ID is required.");
 if(type==="tv"&&(!season||!episode))throw Error("Choose a season and episode first.");
 const ua="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
 const getJson=async(url,headers={})=>{const r=await fetch(url,{headers:{"user-agent":ua,accept:"application/json, text/plain, */*",...headers},signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error(provider+" returned HTTP "+r.status+".");return r.json()};
 const validStream=(raw,quality,label,kind="file",headers={})=>{try{const u=new URL(raw);if(u.protocol!=="https:")return null;return {url:u.href,quality:String(quality||"Auto").toLowerCase()==="4k"?"4K":/2160|4k/i.test(String(quality))?"4K":/1080/i.test(String(quality))?"1080p":/720/i.test(String(quality))?"720p":/480/i.test(String(quality))?"480p":/360/i.test(String(quality))?"360p":"Auto",filename:String(label||provider),provider,type:/\.m3u8(?:$|\?)/i.test(u.href)?"hls":kind,headers}}catch{return null}};
 if(provider==="Vidlink"){
  const enc=await getJson("https://enc-dec.app/api/enc-vidlink?text="+encodeURIComponent(id));
  const encoded=String(enc?.result||"");if(!encoded)throw Error("Vidlink did not encode this TMDB ID.");
  const path=type==="tv"?"/api/b/tv/"+encodeURIComponent(encoded)+"/"+season+"/"+episode+"?multiLang=0":"/api/b/movie/"+encodeURIComponent(encoded)+"?multiLang=0";
  const d=await getJson("https://vidlink.pro"+path,{referer:"https://vidlink.pro/"});
  const qualities=d?.stream?.qualities;if(!qualities||typeof qualities!=="object")throw Error("Vidlink returned no streams for this title.");
  const streams=Object.entries(qualities).map(([q,v])=>v?.url?validStream(v.url,q,"Vidlink "+q,"file",{Referer:"https://vidlink.pro/"}):null).filter(Boolean);
  if(!streams.length)throw Error("Vidlink returned no usable stream URLs.");
  return {source:"Vidlink",streams};
 }
 if(provider==="Vixsrc"){
  const base="https://vixsrc.to",headers={ "user-agent":ua,"accept":"application/json, text/javascript, */*; q=0.01","accept-language":"en-US,en;q=0.9","referer":base+"/","origin":base};
  const api=type==="tv"?base+"/api/tv/"+id+"/"+season+"/"+episode:base+"/api/movie/"+id;
  const data=await getJson(api,headers);if(!data?.src)throw Error("Vixsrc did not find this title.");
  const embedUrl=new URL(data.src,base);if(embedUrl.origin!==base)throw Error("Vixsrc returned an unexpected embed host.");
  const page=await fetch(embedUrl,{headers:{...headers,accept:"text/html,application/xhtml+xml,*/*"},signal:AbortSignal.timeout(12000)});
  if(!page.ok)throw Error("Vixsrc embed returned HTTP "+page.status+".");
  const html=await page.text(),token=html.match(/token["']\s*:\s*["']([^"']+)/)?.[1],expires=html.match(/expires["']\s*:\s*["']([^"']+)/)?.[1],playlist=html.match(/url\s*:\s*["']([^"']+)/)?.[1];
  if(!token||!expires||!playlist||Number(expires)*1000-60000<Date.now())throw Error("Vixsrc returned an expired or incomplete stream token.");
  const master=new URL(playlist,base);master.searchParams.set("token",token);master.searchParams.set("expires",expires);master.searchParams.set("h","1");
  if(master.protocol!=="https:")throw Error("Vixsrc returned an insecure playlist URL.");
  const manifest=await fetch(master,{headers:{...headers,referer:api},signal:AbortSignal.timeout(12000)});
  if(!manifest.ok)throw Error("Vixsrc playlist returned HTTP "+manifest.status+".");
  const text=await manifest.text(),resolutions=[...text.matchAll(/#EXT-X-STREAM-INF:[^\n]*RESOLUTION=\d+x(\d+)/g)].map(m=>Number(m[1])).filter(Number.isFinite),best=Math.max(0,...resolutions);
  if(!best)throw Error("Vixsrc did not return a readable HLS quality playlist.");
  const stream=validStream(master.href,best+"p","Vixsrc "+best+"p","hls",{"Referer":api,"User-Agent":ua});
  if(!stream)throw Error("Vixsrc returned an invalid playlist URL.");
  return {source:"Vixsrc",streams:[stream]};
 }
 throw Error("Unknown independent provider.");
}



function videasyDecrypt(payload,seed,secondKey){
 const MAGIC=[109,118,109,49],TABLE=[1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580];
 const u=x=>x>>>0,m=(a,b)=>Math.imul(a,b)>>>0,rot=(x,n)=>{x>>>=0;n&=31;return n===0?x:((x<<n)|(x>>>(32-n)))>>>0};
 const hash=x=>{x=u(x);x^=x>>>16;x=m(x,2246822507);x^=x>>>13;x=m(x,3266489909);x^=x>>>16;return u(x)};
 let h=2166136261;for(let i=0;i<seed.length;i++)h=m(h^seed.charCodeAt(i),16777619);h=hash(h);
 let a=u(hash(h^hash(u((Number(secondKey)>>>0)^2654435769)))),S=new Array(61);
 for(let i=0;i<8;i++){if((i*(i+1)&1)===0){const idx=a%61;a=rot(a+u(2654435769),7+(7&i));S[idx]=u(a^hash(a));a=hash(u(a+idx))}else S[i]=TABLE[15&i]}
 let acc=u(hash(2779096485^a));const bytes=Buffer.from(payload.replace(/-/g,"+").replace(/_/g,"/").padEnd(4*Math.ceil(payload.length/4),"="),"base64");
 for(let i=0,ctr=0;i<bytes.length;ctr++){const n=acc%61,inSet=0-Number(n in S),d=S[n]>>>0,x=u(d^m(2654435769,ctr+1)),y=u((acc^x)|(acc&x&inSet)),next=hash(u((rot(u(y+acc),31&n)^rot(acc,31&Math.imul(n,7)))+2654435769));S[n]=next;acc=next;const b=next;bytes[i++]^=b&255;if(i<bytes.length)bytes[i++]^=(b>>>8)&255;if(i<bytes.length)bytes[i++]^=(b>>>16)&255;if(i<bytes.length)bytes[i++]^=(b>>>24)&255}
 for(let i=0;i<MAGIC.length;i++)if(bytes[i]!==MAGIC[i])throw Error("Videasy returned an unreadable source response.");
 return bytes.subarray(MAGIC.length).toString("utf8");
}
async function videasyResolve(body){
 const id=String(body.tmdbId||"").trim(),type=body.type==="tv"?"tv":"movie",season=Number(body.season)||null,episode=Number(body.episode)||null;
 if(!/^\d{1,12}$/.test(id))throw Error("A valid TMDB ID is required.");
 if(type==="tv"&&(!season||!episode))throw Error("Choose a season and episode first.");
 if(!TMDB_API_KEY)throw Error("Videasy requires the TMDB API key configured by NYX.");
 const tmdbUrl=new URL("https://api.themoviedb.org/3/"+type+"/"+id);tmdbUrl.searchParams.set("api_key",TMDB_API_KEY);tmdbUrl.searchParams.set("append_to_response","external_ids");
 const detailsRes=await fetch(tmdbUrl,{headers:{accept:"application/json"},signal:AbortSignal.timeout(10000)});if(!detailsRes.ok)throw Error("TMDB could not load title metadata for Videasy.");
 const details=await detailsRes.json(),title=details.title||details.name||"",year=(details.release_date||details.first_air_date||"").slice(0,4),imdb=details.external_ids?.imdb_id||"";
 if(!title)throw Error("TMDB returned no title for Videasy.");
 const base="https://api.speedracelight.com",headers={"user-agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36","accept":"application/json, text/plain, */*","origin":"https://player.videasy.net","referer":"https://player.videasy.net/"};
 const seedRes=await fetch(base+"/seed?mediaId="+encodeURIComponent(id),{headers,signal:AbortSignal.timeout(10000)});if(!seedRes.ok)throw Error("Videasy seed service returned HTTP "+seedRes.status+".");
 const seedData=await seedRes.json(),seed=String(seedData.seed||"");if(!seed)throw Error("Videasy did not provide a source seed.");
 const servers=[["CDN","cdn"],["LaMovie","lamovie"],...(type==="movie"?[["Meine","meine"]]:[])],out=[],seen=new Set();
 await Promise.all(servers.map(async([name,path])=>{
  const u=new URL(base+"/"+path+"/sources-with-title");u.searchParams.set("title",title);u.searchParams.set("mediaType",type==="tv"?"TV Series":"Movie");u.searchParams.set("year",year);u.searchParams.set("tmdbId",id);u.searchParams.set("imdbId",imdb);if(type==="tv"){u.searchParams.set("seasonId",String(season));u.searchParams.set("episodeId",String(episode))}u.searchParams.set("enc","2");u.searchParams.set("seed",seed);
  try{const r=await fetch(u,{headers,signal:AbortSignal.timeout(10000)});if(!r.ok)return;const raw=await r.text();if(raw.length<20||raw.startsWith("<"))return;const parsed=JSON.parse(videasyDecrypt(raw,seed,id));if(!Array.isArray(parsed.sources))return;
   for(const source of parsed.sources){if(!source?.url||seen.has(source.url))continue;let stream;try{const link=new URL(source.url);if(link.protocol!=="https:")continue;stream={url:link.href,quality:/2160|4k/i.test(String(source.quality))?"4K":/1080/i.test(String(source.quality))?"1080p":/720/i.test(String(source.quality))?"720p":/480/i.test(String(source.quality))?"480p":"Auto",filename:"Videasy "+name,provider:"Videasy",type:/\.m3u8(?:$|\?)/i.test(link.href)?"hls":"file",headers:{"Referer":"https://player.videasy.net/","Origin":"https://player.videasy.net"}}}catch{continue}seen.add(source.url);out.push(stream)}
  }catch{}
 }));
 if(!out.length)throw Error("Videasy returned no playable sources for this title.");
 return {source:"Videasy",streams:out};
}


function stremioPublicAddress(address){
 const value=String(address||"").toLowerCase();
 if(value.includes(":"))return /^2[0-9a-f]{3}:|^3[0-9a-f]{3}:/i.test(value)&&!value.startsWith("::ffff:");
 const p=value.split(".").map(Number);if(p.length!==4||p.some(n=>!Number.isInteger(n)||n<0||n>255))return false;
 const [a,b]=p;
 return !(a===0||a===10||a===127||a>=224||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||(a===192&&b===168)||(a===100&&b>=64&&b<=127)||(a===198&&(b===18||b===19))||(a===192&&b===0));
}
async function stremioSafeUrl(value){
 let u;try{u=new URL(String(value||""))}catch{throw Error("Enter a valid addon URL.")};
 if(u.protocol!=="https:"||u.username||u.password||!u.hostname||u.port&&u.port!=="443")throw Error("Addon URLs must use a public HTTPS address.");
 const host=u.hostname.toLowerCase();
 if(host==="localhost"||host.endsWith(".localhost")||host.endsWith(".local"))throw Error("Private network addon addresses are not allowed.");
 const addresses=await lookup(host,{all:true,verbatim:true});
 if(!addresses.length||addresses.some(a=>!stremioPublicAddress(a.address)))throw Error("This addon address does not resolve to a public internet host.");
 return u;
}
async function stremioFetchJson(value){
 let u=await stremioSafeUrl(value);
 for(let redirects=0;redirects<=3;redirects++){
  const response=await fetch(u,{redirect:"manual",headers:{accept:"application/json","user-agent":FEB_UA},signal:AbortSignal.timeout(12000)});
  if(response.status>=300&&response.status<400){
   const location=response.headers.get("location");if(!location||redirects===3)throw Error("Addon redirected too many times.");
   u=await stremioSafeUrl(new URL(location,u).href);continue;
  }
  if(!response.ok)throw Error("Addon returned HTTP "+response.status+".");
  const text=await response.text();if(text.length>1200000)throw Error("Addon response is too large.");
  try{return JSON.parse(text)}catch{throw Error("This URL did not return a Stremio JSON response. Use the addon's manifest URL.");}
 }
 throw Error("Addon could not be reached.");
}
function stremioManifestUrl(value){
 const u=new URL(value);
 if(!/\/manifest\.json$/i.test(u.pathname))u.pathname=u.pathname.replace(/\/$/,"")+"/manifest.json";
 return u.href;
}
function stremioPlayableStreams(items){
 const out=[],diagnostics={received:Array.isArray(items)?items.length:0,accepted:0,rejected:{torrent:0,notWebReady:0,unsupportedUrl:0,unsupportedContainer:0,unsupportedCodec:0},samples:[]};
 const reject=(reason,item,parsed)=>{
  diagnostics.rejected[reason]++;
  if(diagnostics.samples.length<6){
   const hints=item?.behaviorHints||{};
   diagnostics.samples.push({reason,name:String(item?.name||"Unnamed source").slice(0,100),filename:String(hints.filename||item?.filename||"").slice(0,140),host:parsed?.hostname||"",mime:String(item?.mimeType||hints.mimeType||"").slice(0,80),notWebReady:hints.notWebReady===true});
  }
 };
 for(const item of Array.isArray(items)?items:[]){
  const url=String(item?.url||"").trim(),hints=item?.behaviorHints||{},filename=String(hints.filename||item?.filename||"");
  if(item?.infoHash){reject("torrent",item);continue}
  let parsed;try{parsed=new URL(url)}catch{reject("unsupportedUrl",item);continue}
  if(parsed.protocol!=="https:"){reject("unsupportedUrl",item,parsed);continue}
  if(hints.notWebReady===true){reject("notWebReady",item,parsed);continue}
  const descriptor=(filename+" "+String(item?.name||"")+" "+String(item?.description||"")+" "+parsed.pathname).toLowerCase();
  if(/\.mkv(?:$|[?#\s])/i.test(descriptor)){reject("unsupportedContainer",item,parsed);continue}
  if(/\.(?:avi|mov|wmv|flv|ts|m2ts|mpg|mpeg|iso)(?:$|[?#\s])/i.test(descriptor)){reject("unsupportedContainer",item,parsed);continue}
  if(/\b(dts|truehd|eac3|dolby\s?vision)\b/i.test(descriptor)){reject("unsupportedCodec",item,parsed);continue}
  const path=(filename||parsed.pathname).toLowerCase();
  const ext=path.match(/\.(m3u8|mp4|m4v|webm)(?:$|[?#])/i)?.[1]?.toLowerCase()||"";
  if(/\.(?:srt|vtt|ass|ssa|jpg|jpeg|png|m4a|mp3|aac|flac|zip|rar)(?:$|[?#])/i.test(path)){reject("unsupportedContainer",item,parsed);continue}
  const mime=String(item?.mimeType||hints.mimeType||"").toLowerCase();
  const streamType=ext==="m3u8"||mime.includes("mpegurl")?"hls":"file";
  const streamMime=ext==="webm"||mime.includes("webm")?"video/webm":streamType==="hls"?"application/vnd.apple.mpegurl":mime.startsWith("video/")?mime:"video/mp4";
  out.push({url,name:String(item?.name||"Stremio source").slice(0,160),description:String(item?.description||"").slice(0,240),filename:filename.slice(0,180),quality:(String(item?.name||"")+" "+String(item?.description||"")).match(/(2160p|4k|1080p|720p|480p)/i)?.[1]||"Auto",type:streamType,provider:String(item?.name||"Stremio").slice(0,80),mime:streamMime});
 }
 diagnostics.accepted=out.length;
 return {streams:out,diagnostics};
}
async function stremioAddonManifest(addonUrl){
 const manifestUrl=stremioManifestUrl(addonUrl);
 const manifest=await stremioFetchJson(manifestUrl);
 if(!manifest||typeof manifest!=="object"||!manifest.id||!manifest.name)throw Error("This addon returned an invalid Stremio manifest.");
 const resources=Array.isArray(manifest.resources)?manifest.resources:[];
 if(!resources.some(r=>r==="stream"||r?.name==="stream"))throw Error("This addon does not provide a stream resource.");
 return {manifestUrl,manifest:{id:String(manifest.id).slice(0,160),name:String(manifest.name).slice(0,100),version:String(manifest.version||"").slice(0,40),types:Array.isArray(manifest.types)?manifest.types:[],resources}};
}
async function stremioAddonStreams(addonUrl,type,imdbId,season,episode){
 const {manifestUrl,manifest}=await stremioAddonManifest(addonUrl);
 const mediaType=type==="tv"?"series":"movie";
 if(Array.isArray(manifest.types)&&manifest.types.length&&!manifest.types.includes(mediaType))return {manifest,streams:[]};
 const id=mediaType==="series"?imdbId+":"+season+":"+episode:imdbId;
 const u=new URL(manifestUrl);u.pathname=u.pathname.replace(/manifest\.json$/i,"stream/"+mediaType+"/"+encodeURIComponent(id)+".json");
 const data=await stremioFetchJson(u.href);
 const parsed=stremioPlayableStreams(data?.streams);return {manifest,streams:parsed.streams,diagnostics:parsed.diagnostics};
}

async function readJsonBody(req,max=14000){let raw="";for await(const chunk of req){raw+=chunk;if(raw.length>max)throw new Error("Request is too large.")}return JSON.parse(raw||"{}")}

function rateLimited(req){const key=req.socket.remoteAddress||"unknown",now=Date.now(),bucket=tmdbBuckets.get(key);if(!bucket||now-bucket.startedAt>=60000){tmdbBuckets.set(key,{startedAt:now,count:1});return false}bucket.count++;return bucket.count>180;}
function securityHeaders(){return { "x-content-type-options":"nosniff", "referrer-policy":"strict-origin-when-cross-origin", "x-frame-options":"DENY", "permissions-policy":"camera=(), microphone=(), geolocation=()", "cross-origin-opener-policy":"same-origin" };}
const TMDB_API_KEY = process.env.TMDB_API_KEY?.trim();

const send = (res, status, body) => {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...securityHeaders()
  });
  res.end(JSON.stringify(body));
};

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, { "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "content-type" });
    return res.end();
  }
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

  if(req.method==="POST"&&url.pathname==="/api/stremio/manifest"){
    try{
      const body=await readJsonBody(req,12000),addonUrl=String(body.addonUrl||"").trim();
      if(!addonUrl||addonUrl.length>4096)return send(res,400,{error:"Enter an addon manifest URL."});
      const result=await stremioAddonManifest(addonUrl);
      return send(res,200,{valid:true,...result});
    }catch(error){return send(res,400,{valid:false,error:error?.message||"Addon manifest could not be verified."});}
  }
  if(req.method==="POST"&&url.pathname==="/api/stremio/streams"){
    const ip=req.socket.remoteAddress||"unknown",now=Date.now(),key="stremio:"+ip,b= febboxPlaybackBuckets.get(key);
    if(b&&now-b.startedAt<60000&&b.count>=36)return send(res,429,{error:"Too many addon requests. Wait a moment and try again."});
    if(!b||now-b.startedAt>=60000)febboxPlaybackBuckets.set(key,{startedAt:now,count:1});else b.count++;
    try{
      const body=await readJsonBody(req,16000),addonUrl=String(body.addonUrl||"").trim(),type=String(body.type||""),imdbId=String(body.imdbId||"");
      const season=Number(body.season),episode=Number(body.episode);
      if(!addonUrl||!["movie","tv"].includes(type)||!/^tt\d{5,12}$/.test(imdbId))return send(res,400,{error:"A valid addon URL, title type and IMDb ID are required."});
      if(type==="tv"&&(!Number.isInteger(season)||season<1||season>100||!Number.isInteger(episode)||episode<1||episode>500))return send(res,400,{error:"A valid season and episode are required."});
      const result=await stremioAddonStreams(addonUrl,type,imdbId,season,episode);
      return send(res,200,{addon:result.manifest.name,streams:result.streams,diagnostics:result.diagnostics});
    }catch(error){return send(res,502,{error:error?.message||"Addon could not find streams for this title."});}
  }

  if (req.method === "POST" && url.pathname === "/api/febbox/verify") {
    const ip=req.socket.remoteAddress||"unknown",now=Date.now(),bucket=febboxBuckets.get(ip);
    if(bucket&&now-bucket.startedAt<60000&&bucket.count>=12)return send(res,429,{valid:false,message:"Too many verification attempts. Wait a minute and try again."});
    if(!bucket||now-bucket.startedAt>=60000)febboxBuckets.set(ip,{startedAt:now,count:1});else bucket.count++;
    try {
      let raw="";for await(const chunk of req){raw+=chunk;if(raw.length>12000)break;}
      if(raw.length>12000)return send(res,413,{valid:false,message:"Request is too large."});
      const body=JSON.parse(raw||"{}"),token=String(body.token||"").trim();
      if(!token||token.length>8192||/\s/.test(token))return send(res,400,{valid:false,message:"Enter a valid FEB token."});
      const cookies="ui="+token;
      const upstream=await fetch("https://www.febbox.com/console/user_cards",{method:"GET",headers:{accept:"application/json","cookie":cookies,"referer":"https://www.febbox.com/console","user-agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"},signal:AbortSignal.timeout(12000)});
      const data=await upstream.json().catch(()=>null);
      const valid=upstream.ok&&data&&(Number(data.code)===0||Number(data.code)===1)&&data.data&&typeof data.data==="object"&&data.data.user&&typeof data.data.user==="object";
      if(!valid)return send(res,200,{valid:false,message:"FEB did not accept this token. Make sure you copied the full ui cookie value and that you are still signed in to FEB."});
      return send(res,200,{valid:true,message:"Session verified."});
    } catch {
      return send(res,502,{valid:false,message:"FebBox could not be reached right now. Try again shortly."});
    }
  }


  if (req.method === "POST" && url.pathname === "/api/pstream/resolve") {
    const ip=req.socket.remoteAddress||"unknown",now=Date.now(),key="pstream:"+ip,b=febboxPlaybackBuckets.get(key);
    if(b&&now-b.startedAt<60000&&b.count>=18)return send(res,429,{error:"Too many PStream requests. Wait a moment and try again."});
    if(!b||now-b.startedAt>=60000)febboxPlaybackBuckets.set(key,{startedAt:now,count:1});else b.count++;
    try{return send(res,200,await pstreamResolve(await readJsonBody(req,4000)))}catch(error){return send(res,502,{error:error?.message||"PStream could not resolve this title."})}
  }


  if (req.method === "POST" && url.pathname === "/api/providers/resolve") {
    const ip=req.socket.remoteAddress||"unknown",now=Date.now(),key="independent:"+ip,b=febboxPlaybackBuckets.get(key);
    if(b&&now-b.startedAt<60000&&b.count>=30)return send(res,429,{error:"Too many provider requests. Wait a moment and try again."});
    if(!b||now-b.startedAt>=60000)febboxPlaybackBuckets.set(key,{startedAt:now,count:1});else b.count++;
    try {
      const body=await readJsonBody(req,5000),provider=String(body.provider||"");
      if(!["Vidlink","Vixsrc","Videasy"].includes(provider))return send(res,400,{error:"Unsupported provider."});
      return send(res,200,provider==="Videasy"?await videasyResolve(body):await independentProviderResolve(body,provider));
    } catch(error) { return send(res,502,{error:error?.message||"Provider could not resolve this title."}); }
  }

  if (req.method === "POST" && url.pathname === "/api/febbox/resolve") {
    const ip=req.socket.remoteAddress||"unknown",now=Date.now(),bucket=febboxPlaybackBuckets.get(ip);
    if(bucket&&now-bucket.startedAt<60000&&bucket.count>=24)return send(res,429,{error:"Too many FEB playback requests. Wait a moment and try again."});
    if(!bucket||now-bucket.startedAt>=60000)febboxPlaybackBuckets.set(ip,{startedAt:now,count:1});else bucket.count++;
    try { return send(res,200,await febResolve(await readJsonBody(req))); }
    catch(error){return send(res,502,{error:error?.message||"FEBBox could not resolve this title."});}
  }
  if (req.method !== "GET") return send(res, 405, { error: "Method not allowed." });
  if (url.pathname === "/api/health") return send(res, 200, { ok: true, service: "nyx-api", player: "vidqueen" });
  if (url.pathname.startsWith("/api/tmdb/")) {
    if (!TMDB_API_KEY) return send(res, 503, { error: "TMDB_API_KEY is not configured on the server." });
    const tmdbPath = url.pathname.slice("/api/tmdb".length);
    if (!/^\/(movie|tv|person|search|discover|trending|genre|configuration)\//.test(tmdbPath)) return send(res, 400, { error: "Unsupported TMDB endpoint." });
    const params = new URLSearchParams(url.searchParams);
    params.set("api_key", TMDB_API_KEY);
    params.set("language", params.get("language") || "en-US");
    try {
      const upstream = await fetch(`https://api.themoviedb.org/3${tmdbPath}?${params}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15000) });
      const data = await upstream.json();
      return send(res, upstream.status, data);
    } catch {
      return send(res, 502, { error: "TMDB could not be reached. Try again shortly." });
    }
  }
  // Serve the vanilla frontend from the same origin as the API.
  const requestedPath = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  const safePath = path.resolve(ROOT, "." + requestedPath);
  if (safePath.startsWith(ROOT + path.sep) && requestedPath !== "/server.mjs" && !requestedPath.startsWith("/server/") && !requestedPath.split("/").some(part => part.startsWith("."))) {
    try {
      const body = await readFile(safePath);
      const ext = path.extname(safePath).toLowerCase();
      const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon" };
      res.writeHead(200, { ...securityHeaders(), "content-type": types[ext] || "application/octet-stream", "cache-control": ext === ".html" || requestedPath === "/config.js" ? "no-store" : "public, max-age=3600" });
      return res.end(body);
    } catch { /* fall through to the JSON 404 */ }
  }
  return send(res, 404, { error: "Route not found." });
});

server.listen(PORT, HOST, () => {
  console.log(`NYX API listening at http://${HOST}:${PORT}`);
  if (!TMDB_API_KEY) console.warn("TMDB_API_KEY is not set; TMDB proxy requests will return 503.");
});
process.on("SIGINT", () => server.close(() => process.exit(0)));
process.on("SIGTERM", () => server.close(() => process.exit(0)));
