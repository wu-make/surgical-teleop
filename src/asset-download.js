import {assetRoutes} from './asset-routes.js';
let decoder, idleTimer, sequence=0, transferObserver=null;
export function observeAssetTransfer(observer){transferObserver=observer;}
const requests=new Map();

function closeWorker() { decoder?.terminate();decoder=null; }
function decode(bytes,route,name) {
  clearTimeout(idleTimer);
  if(!decoder){
    decoder=new Worker(new URL('./asset-decode-worker.js',import.meta.url),{type:'module'});
    decoder.onmessage=({data})=>{
      const pending=requests.get(data.id);
      if(!pending)return;
      requests.delete(data.id);
      if(data.error)pending.reject(new Error(data.error));else pending.resolve(data.original);
      if(!requests.size)idleTimer=setTimeout(closeWorker,2000);
    };
    decoder.onerror=()=>{
      for(const request of requests.values())request.reject(new Error('Asset decoder unavailable'));
      requests.clear();closeWorker();
    };
  }
  const id=++sequence;
  return new Promise((resolve,reject)=>{
    requests.set(id,{resolve,reject});
    try {decoder.postMessage({id,bytes,name,codec:route.codec,sha256:route.sha256},[bytes]);}
    catch(error){requests.delete(id);reject(error);}
  });
}

export async function loadAssetBytes(url,fallback){
  const name=url.slice(url.lastIndexOf('/')+1),route=assetRoutes[name];
  if(route && globalThis.Worker && globalThis.DecompressionStream && globalThis.crypto?.subtle){
    try{
      // The content-keyed URL matches the HTML preload and survives repeat visits.
      const response=await fetch(url.slice(0,url.length-name.length)+route.path,{cache:'force-cache'});
      if(!response.ok)throw new Error('Model download failed');
      let body=response;
      const observer=transferObserver;
      if(observer && response.body && typeof TransformStream==='function'){
        let received=0;
        const stream=response.body.pipeThrough(new TransformStream({transform(chunk,controller){
          received+=chunk.byteLength;observer(name,Math.min(received,route.bytes));controller.enqueue(chunk);
        }}));
        body=new Response(stream);
      }
      return await decode(await body.arrayBuffer(),route,name);
    }catch{/* Reuse the existing lossless source and older-browser recovery path. */}
  }
  return fallback(url);
}
