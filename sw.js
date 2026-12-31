const C='gymlog-v384';
const FILES=['./','index.html','supabase.js','manifest.webmanifest','icon-192.png','icon-512.png','icon-180.png','muscle-front.png','muscle-back.png','muscle-female-hd.png','Gerion-Demo.otf','Alatsi-Regular.ttf','gym-log-schedule.png','gym-log-workout.png','gym-log-performance.png','gym-log-gains.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
const shellUrl=new URL('index.html',self.registration.scope).href;
const checkKey=new URL('__daily-update-check',self.registration.scope).href;
let dailyCheck;
async function checkShell(cache){
  if(dailyCheck)return dailyCheck;
  dailyCheck=(async()=>{
    const day=new Date().toDateString();
    const previous=await cache.match(checkKey);
    if(previous&&await previous.text()===day)return false;
    // Record the attempt before fetching so later openings do not retry today.
    await cache.put(checkKey,new Response(day));
    const old=await cache.match(shellUrl);
    const fresh=await fetch(shellUrl,{cache:'no-cache',signal:AbortSignal.timeout(8000)});
    if(!fresh.ok)return false;
    const changed=!old||await old.text()!==await fresh.clone().text();
    await cache.put(shellUrl,fresh);
    return changed;
  })();
  try{return await dailyCheck;}finally{dailyCheck=null;}
}
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin)return;
  if(request.mode==='navigate'&&(url.pathname===new URL(self.registration.scope).pathname||url.pathname===new URL(shellUrl).pathname)){
    event.respondWith((async()=>{
      const cache=await caches.open(C);
      if(url.searchParams.has('refresh')){
        try{
          const fresh=await fetch(request,{cache:'reload'});
          if(fresh.ok){await cache.put(shellUrl,fresh.clone());return fresh;}
        }catch(error){}
      }else if(self.navigator.onLine){
        try{await checkShell(cache);}catch(error){}
      }
      return await cache.match(shellUrl)||fetch(request);
    })());
  }else if(FILES.some(path=>new URL(path,self.registration.scope).href===url.href)){
    event.respondWith(caches.open(C).then(async cache=>await cache.match(request)||fetch(request)));
  }
});

self.addEventListener('message',e=>{
  if(!e.data||!e.ports[0])return;
  const port=e.ports[0];
  if(e.data.type==='GYMLOG_DAILY_UPDATE'){
    e.waitUntil(caches.open(C).then(checkShell).then(changed=>port.postMessage({changed}),()=>port.postMessage({changed:false})));
    return;
  }
  if(e.data.type!=='GYMLOG_REFRESH')return;
  e.waitUntil((async()=>{
    try{
      const fresh=await Promise.all(FILES.map(async path=>{
        const url=new URL(path,self.registration.scope);
        const response=await fetch(url.href,{cache:'reload'});
        if(!response.ok)throw new Error('Unable to fetch '+path);
        return [url.href,response];
      }));
      const cache=await caches.open(C);
      await Promise.all(fresh.map(([url,response])=>cache.put(url,response)));
      port.postMessage({ok:true});
    }catch(err){port.postMessage({ok:false});}
  })());
});
