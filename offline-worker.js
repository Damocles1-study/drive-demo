const version='drive-mainland-20261213-30';
const files=["app.webmanifest","drive-192.png","drive-512.png","session-link.js","recorded-scores.js","recorded-view.js","perception.js","perception-lab.js","perception-view.js","roadside.js","imagery.js","book-lab.js","tracking-view.js","motor-tracking.js","scene-sensing.js","observation-view.js","algorithm-view.js","snapshot.js","simulation-run.js","playback.js","chunks.js","lanes.js","atlas-ui.js", "atlas-world.js", "atlas.css", "cockpit.css", "console.css", "turn-examples.js","dashboard.js", "district.js", "drive-checks.js", "index.html", "itinerary.js", "journey.css", "mainland-roads.js", "mainland.css", "navigation-tiles.js", "network.js", "planner-ui.js", "project-journal.js", "route-planner.js", "shanghai-data.js", "street-kit.js", "street-life.js", "test-worker.js", "traffic-encounters.js", "vehicle.js","vehicle-detail.js", "vendor/leaflet.css", "vendor/leaflet.js", "vendor/three.min.js"];
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const cache=await caches.open(version);
 await cache.addAll(files.map(path=>new Request(path,{cache:'reload'})));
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
