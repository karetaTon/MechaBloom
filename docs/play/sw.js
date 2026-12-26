'use strict';
// Each export has its own cache. Existing windows keep playing their build
// until it closes or the player accepts the update on the title screen.
const assets = {"Godot-Copyright.txt": 100108, "Godot-License.txt": 1149, "OFL.txt": 4488, "Outfit-OFL.txt": 4389, "bank.png": 4204, "icon192.png": 3230, "icon512.png": 7709, "index.audio.position.worklet.js": 2973, "index.audio.worklet.js": 7298, "index.html": 34204, "index.js": 279815, "index.pck": 5654416, "index.wasm": 39514754, "manifest.webmanifest": 570, "mask512.png": 7139, "outfit.ttf": 110884, "pixel.ttf": 79160, "score-mixer.js": 1452, "sky.png": 11112, "sound-apex.mp3": 148460, "sound-boss.mp3": 156332, "sound-final.mp3": 166508, "sound-fx16.mp3": 16940, "sound-fx17.mp3": 18668, "sound-fx18.mp3": 21356, "sound-fx19.mp3": 25196, "sound-fx20.mp3": 29420, "sound-fx21.mp3": 33644, "sound-fx23.mp3": 18860, "sound-fx24.mp3": 18860, "sound-fx25.mp3": 18860, "sound-fx26.mp3": 18860, "sound-fx27.mp3": 18860, "sound-fx28.mp3": 18860, "sound-loss.mp3": 111980, "sound-outside.mp3": 96620, "sound-plaza.mp3": 296108, "sound-reactor.mp3": 96620, "sound-title.mp3": 231020, "sound-win.mp3": 65708, "sound-world0.mp3": 212012, "sound-world1.mp3": 197612, "sound-world2.mp3": 235820, "sound-world3.mp3": 191084, "sound-world4.mp3": 171308, "sound-world5.mp3": 201068, "sprout.png": 366, "touch180.png": 3055};
const here = self.registration.scope;
const base = 'mechabloom:' + new URL(here).pathname + ':';
const cacheName = base + 'ae13bedb353e2cec';
const paths = new Map(Object.keys(assets).map(file=>[new URL(file, here).pathname, file]));
paths.set(new URL(here).pathname,'index.html');
const url = file=>new URL(file, here).href;

async function broadcast(message) {
  const tabs=await self.clients.matchAll({includeUncontrolled:true,type:'window'});
  for(const tab of tabs) if(tab.url.startsWith(here)) tab.postMessage(message);
}
// Keep each CacheStorage write small. Some mobile browsers and disk-backed
// Chromium profiles cannot spool a single large streaming response to disk.
const chunkSize=4*1024*1024;
const pieces=file=>Math.ceil(assets[file]/chunkSize);
const part=(file,i)=>pieces(file)===1?url(file):url(file)+'?mb_part='+i;
const keysNeeded=Object.keys(assets).flatMap(f=>Array.from({length:pieces(f)},(_,i)=>part(f,i)));
async function stageFile(cache,file,response,done,total){
  const size=assets[file];
  if(pieces(file)===1){
    const body=await response.arrayBuffer();
    if(body.byteLength!==size)throw Error('Incomplete file: '+file);
    const headers=new Headers(response.headers);
    headers.delete('content-encoding');
    headers.delete('transfer-encoding');
    headers.delete('vary');
    headers.set('content-length',String(size));
    await cache.put(url(file),new Response(body,{headers}));
    return;
  }
  const reader=response.body.getReader();
  let n=0,offset=0,i=0;
  let buf=new Uint8Array(chunkSize);
  while(true){
    const result=await reader.read();
    if(result.done)break;
    const value=result.value;
    if(n+value.byteLength>size)throw Error('Oversize: '+file);
    for(let start=0;start<value.byteLength;){
      const take=Math.min(chunkSize-offset,value.byteLength-start);
      buf.set(value.subarray(start,start+take),offset);
      offset+=take;
      start+=take;
      n+=take;
      if(offset===chunkSize || n===size){
        await cache.put(part(file,i++),new Response(buf.subarray(0,offset)));
        offset=0;
        await broadcast({kind:'progress',done:done+n,total});
      }
    }
  }
  if(n!==size)throw Error('Incomplete file: '+file);
}
async function fromCache(cache,file){
  if(pieces(file)===1)return cache.match(url(file));
  const parts=await Promise.all(Array.from({length:pieces(file)},(_,i)=>cache.match(part(file,i))));
  if(parts.some(p=>!p))return;
  const stream=new ReadableStream({
    async pull(controller){
      controller.enqueue(new Uint8Array(await parts.shift().arrayBuffer()));
      if(!parts.length)controller.close();
    }
  });
  return new Response(stream,{headers:{
    'content-length':String(assets[file]),
    'content-type':file.endsWith('.wasm')?'application/wasm':'application/octet-stream'
  }});
}
async function install(){
  const cache=await caches.open(cacheName);
  const total=Object.values(assets).reduce((a,b)=>a+b,0);
  let done=0;
  try {
    for(const [file,size] of Object.entries(assets)) {
      const response=await fetch(url(file), {cache:'no-store', credentials:'same-origin',redirect:'error'});
      if(!response.ok || response.status!==200) throw Error(file+' '+response.status);
      const type=response.headers.get('content-type')||'';
      if(type.includes('text/html') && file!=='index.html') throw Error('Unexpected login page');
      if(!response.headers.get('content-encoding') && response.headers.get('content-length')
          && Number(response.headers.get('content-length'))!==size) throw Error('Incomplete file: '+file);
      await stageFile(cache,file,response,done,total);
      done+=size;
      await broadcast({kind:'progress',done,total});
    }
  } catch(e) {
    await caches.delete(cacheName);
    await broadcast({kind:'failed',error:String(e)});
    throw e;
  }
}
self.addEventListener('install', event=>event.waitUntil(install()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys()) if(key.startsWith(base) && key!==cacheName) await caches.delete(key);
  await self.clients.claim();
  await broadcast({kind:'ready'});
})()));

self.addEventListener('fetch',event=>{
  const request=event.request, target=new URL(request.url);
  if(request.method!=='GET'|| target.origin!==self.location.origin) return;
  const file=paths.get(target.pathname);
  if(!file) return;
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName);
    const saved=await fromCache(cache,file);
    if(saved) return saved;
    // Keep an incomplete cache from mixing two engine versions.
    await broadcast({kind:'incomplete'});
    return fetch(request);
  })());
});

self.addEventListener('message',event=>{
  if(event.data==='apply') event.waitUntil(self.skipWaiting());
  if(event.data==='inspect') event.waitUntil((async()=>{
    const cache=await caches.open(cacheName);
    const keys=new Set((await cache.keys()).map(req=>req.url));
    event.source.postMessage({kind:keysNeeded.every(key=>keys.has(key))?'ready':'incomplete'});
  })());
});
