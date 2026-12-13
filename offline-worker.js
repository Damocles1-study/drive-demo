const version='drive-mainland-20261213-31';
const files=["app.webmanifest","drive-192.png","drive-512.png","session-link.js","recorded-scores.js","recorded-view.js","perception.js","perception-lab.js","perception-view.js","roadside.js","imagery.js","book-lab.js","tracking-view.js","motor-tracking.js","scene-sensing.js","observation-view.js","algorithm-view.js","snapshot.js","simulation-run.js","playback.js","chunks.js","lanes.js","atlas-ui.js", "atlas-world.js", "atlas.css", "cockpit.css", "console.css", "turn-examples.js","dashboard.js", "district.js", "drive-checks.js", "index.html", "itinerary.js", "journey.css", "mainland-roads.js", "mainland.css", "navigation-tiles.js", "network.js", "planner-ui.js", "project-journal.js", "route-planner.js", "shanghai-data.js", "street-kit.js", "street-life.js", "test-worker.js", "traffic-encounters.js", "vehicle.js","vehicle-detail.js", "vendor/leaflet.css", "vendor/leaflet.js", "vendor/three.min.js"];
const release='5a973e54dc9c5261692e786b40baff1b62fd8babd5bc53773500677132e71cc6';
async function sha(bytes){
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}
async function inspect(cache){
 const entries=[];
 if((await cache.keys()).length!==files.length)throw Error('离线文件数量异常');
 for(const path of files){
  const response=await cache.match(path);
  if(!response?.ok)throw Error('离线文件缺失 '+path);
  entries.push([path,await sha(await response.arrayBuffer())]);
 }
 const actual=await sha(new TextEncoder().encode(JSON.stringify(entries)));
 if(actual!==release)throw Error('离线文件与发布版本不符');
 return {version,release,files:entries.length};
}
self.addEventListener('message',e=>{
 if(e.data!=='drive-audit'||!e.ports[0])return;
 e.waitUntil((async()=>{
  const port=e.ports[0];
  try{
   const keys=(await caches.keys()).filter(key=>key.startsWith('drive-mainland-'));
   if(keys.length!==1||keys[0]!==version)throw Error('离线版本缺失或正在升级');
   port.postMessage(await inspect(await caches.open(version)));
  }catch(err){port.postMessage({error:err.message});}
 })());
});
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const cache=await caches.open(version);
 try{
  await cache.addAll(files.map(path=>new Request(path,{cache:'reload'})));
  await inspect(cache);
 }catch(err){
  await caches.delete(version);
  throw err;
 }
 await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith('drive-mainland-')&&key!==version)await caches.delete(key);
 await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
 const local=u.href.split('?')[0].slice(self.registration.scope.length);
 if(!(files.includes(local)||local===''))return;
 e.respondWith(caches.open(version).then(async c=>(await c.match(local||'index.html'))||fetch(e.request)));
});
