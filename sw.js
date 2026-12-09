const C='gymlog-v352';
const FILES=['./','index.html','supabase.js','manifest.webmanifest','icon-192.png','icon-512.png','icon-180.png','muscle-front.png','muscle-back.png','muscle-female-art.svg','muscle-female-front.svg','Gerion-Demo.otf','Alatsi-Regular.ttf'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp));return r}).catch(()=>caches.match(e.request).then(m=>m||caches.match('./'))))});

self.addEventListener('message',e=>{
  if(!e.data||e.data.type!=='GYMLOG_REFRESH'||!e.ports[0])return;
  const port=e.ports[0];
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
