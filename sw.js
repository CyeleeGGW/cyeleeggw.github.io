/* Cyelee & GGW SHOT Show Map - offline service worker.
   Precaches shell, scripts, styles, fonts, icons, and all show data so the map works offline across reloads.
   Bump CACHE_VERSION whenever files change. */
const CACHE_VERSION = "v20";
importScripts("./js/features.js");
const SHOW_FLOOR_PHOTOS = self.SHOW_FLOOR_PHOTOS === true;
const SHOW_PARTNER_DEALS = self.SHOW_PARTNER_DEALS === true;
const CACHE = "cyelee-ggw-shot-map-" + CACHE_VERSION;
const PRECACHE = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/app.css",
  "./css/native.css",
  "./js/app.js",
  "./js/calendar.js",
  "./js/plan.js",
  "./js/routing.js",
  "./js/pwa.js",
  "./js/updates.js",
  "./js/native.js",
  "./js/signup.js",
  "./css/signup.css",
  "./css/clean.css",
  "./privacy.html",
  "./data/floorplan.json",
  "./data/exhibitors.json",
  ...(SHOW_PARTNER_DEALS ? ["./data/deals.json"] : []),
  "./js/features.js",
  ...(SHOW_FLOOR_PHOTOS ? ["./data/feed.json", "./feed/photo-1.jpg"] : []),
  "./data/events.json",
  "./data/updates.json",
  "./brand/cyelee-logo.png",
  "./brand/ggw-horizontal-header-logo.png",
  "./fonts/Abel-Regular.ttf",
  "./fonts/BarlowCondensed-Bold.ttf",
  "./fonts/BarlowCondensed-SemiBold.ttf",
  "./icons/apple-touch-icon.png",
  "./icons/favicon-32.png",
  "./icons/app-phone-qr.svg",
  "./icons/icon-96.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-192.png",
  "./icons/icon-maskable-512.png",
  "./og.jpg"
];
const SCOPE = new URL("./", self.location.href).href;
const abs = rel => new URL(rel, SCOPE).href;
const shellUrl = () => abs("./index.html");
let repairing = null;

async function cleanResponse(res) {
  if (!res || !res.redirected) return res;
  return new Response(await res.blob(), {status:res.status,statusText:res.statusText,headers:res.headers});
}
async function valid(cache, url) {
  const hit=await cache.match(url);
  return !!hit && hit.ok;
}
async function save(cache,url,force) {
  if(!force && await valid(cache,url))return true;
  for(let attempt=0;attempt<3;attempt++){
    try{
      const isData=url.startsWith(new URL("./data/",SCOPE).pathname);
      const res=await fetch(new Request(url,{cache:isData?"no-cache":"reload"}));
      if(res && res.ok && res.type!=="opaque"){
        await cache.put(url,await cleanResponse(res));
        return true;
      }
    }catch(_){}
    if(attempt<2)await new Promise(r=>setTimeout(r,300*(attempt+1)));
  }
  return false;
}
async function status() {
  const cache=await caches.open(CACHE);
  const missing=[];
  await Promise.all(PRECACHE.map(async rel=>{if(!await valid(cache,abs(rel)))missing.push(rel);}));
  return {type:"OFFLINE_STATUS",version:CACHE_VERSION,complete:missing.length===0,missing:missing,total:PRECACHE.length};
}
async function notify() {
  const s=await status();
  const clients=await self.clients.matchAll({type:"window",includeUncontrolled:true});
  clients.forEach(c=>c.postMessage(s));
  return s;
}
function repair(initial=false) {
  if(repairing)return repairing;
  repairing=(async()=>{
    const cache=await caches.open(CACHE);
    const queue=PRECACHE.map(abs);
    const worker=async()=>{while(queue.length){const url=queue.shift();await save(cache,url,initial);}};
    await Promise.all([worker(),worker(),worker(),worker(),worker(),worker()]);
    return await status();
  })().finally(()=>{repairing=null;});
  return repairing;
}

self.addEventListener("install",event=>{
  event.waitUntil((async()=>{
    await repair(true);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    const s=await status();
    // Preserve an older usable copy until the new cache is complete.
    if(s.complete){
      const keys=await caches.keys();
      await Promise.all(keys.filter(k=>k.startsWith("cyelee-ggw-shot-map-")&&k!==CACHE).map(k=>caches.delete(k)));
    }
    await self.clients.claim();
    await notify();
  })());
});

self.addEventListener("message",event=>{
  const data=event.data;
  if(data==="SKIP_WAITING"){event.waitUntil(self.skipWaiting());return;}
  if(data==="GET_OFFLINE_STATUS"||data==="REPAIR_OFFLINE"){
    const task=(async()=>{
      let s=await status();
      const port=event.ports&&event.ports[0];
      if(port)port.postMessage(s);
      if(!s.complete&&data==="REPAIR_OFFLINE"){
        s=await repair(false);
        if(s.complete){
          const keys=await caches.keys();
          await Promise.all(keys.filter(k=>k.startsWith("cyelee-ggw-shot-map-")&&k!==CACHE).map(k=>caches.delete(k)));
        }
      }
      await notify();
    })();
    event.waitUntil(task);
  }
});

async function findCached(req) {
  const current=await caches.open(CACHE);
  let hit=await current.match(req,{ignoreSearch:true});
  if(hit)return hit;
  const keys=(await caches.keys()).filter(k=>k.startsWith("cyelee-ggw-shot-map-")&&k!==CACHE).reverse();
  for(const k of keys){
    hit=await (await caches.open(k)).match(req,{ignoreSearch:true});
    if(hit)return hit;
  }
  return null;
}

self.addEventListener("fetch",event=>{
  const req=event.request;
  if(req.method!=="GET")return;
  const url=new URL(req.url);
  if(url.origin!==self.location.origin)return;
  if(!SHOW_FLOOR_PHOTOS && (url.pathname.startsWith(new URL("./feed/",SCOPE).pathname) || url.pathname===new URL("./data/feed.json",SCOPE).pathname)){
    event.respondWith(fetch(req));
    return;
  }

  if(url.pathname===new URL("./version.json",SCOPE).pathname || url.pathname===new URL("./sw.js",SCOPE).pathname){
    event.respondWith(fetch(new Request(url.href,{cache:"no-cache"})).catch(()=>new Response("",{status:504})));
    return;
  }
  if(url.pathname.startsWith(new URL("./data/",SCOPE).pathname)&&url.pathname.endsWith(".json")){
    const key=new URL(url.href);key.search="";
    const refresh=async()=>{
      try{
        const net=await fetch(new Request(key.href,{cache:"no-cache"}));
        if(!net.ok)return new Response("",{status:504});
        const cleaned=await cleanResponse(net);
        JSON.parse(await cleaned.clone().text());
        await (await caches.open(CACHE)).put(key.href,cleaned.clone());
        return cleaned;
      }catch(_){return new Response("",{status:504});}
    };
    if(req.headers.get("X-Shot-Map-Refresh")==="1"){
      event.respondWith(refresh());
      return;
    }
    const cachedPromise=findCached(req).catch(()=>null);
    event.waitUntil(cachedPromise.then(cached=>{if(cached)return refresh();}).catch(()=>{}));
    event.respondWith(cachedPromise.then(cached=>cached||refresh()));
    return;
  }

  if(req.mode==="navigate"){
    event.respondWith((async()=>{
      const privacy=/\/privacy(?:\.html)?\/?$/.test(url.pathname);
      try{
        const cached=privacy
          ? await findCached(new Request(abs("./privacy.html")))
          : (await (await caches.open(CACHE)).match(shellUrl()))
            || (await findCached(req))
            || (await findCached(new Request(shellUrl())))
            || (await findCached(new Request(abs("./"))));
        if(cached)return cached;
      }catch(_){}
      try{
        const res=await fetch(req);
        if(res&&res.ok){
          try{
            const cache=await caches.open(CACHE);
            await cache.put(privacy?abs("./privacy.html"):shellUrl(),await cleanResponse(res.clone()));
          }catch(_){}
        }
        return res;
      }catch(_){
        return new Response("The map has not been saved for offline use yet. Connect once and reopen the map.",{status:503,headers:{"Content-Type":"text/plain; charset=utf-8"}});
      }
    })());
    return;
  }

  event.respondWith((async()=>{
    try{const cached=await findCached(req);if(cached)return cached;}catch(_){}
    try{
      const res=await fetch(req);
      if(res&&res.ok&&res.type!=="opaque"){
        try{
          const cache=await caches.open(CACHE);
          const key=new URL(url.href);key.search="";
          await cache.put(key.href,await cleanResponse(res.clone()));
        }catch(_){}
      }
      return res;
    }catch(_){
      return new Response("",{status:504});
    }
  })());
});
