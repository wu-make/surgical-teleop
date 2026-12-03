import {assetRoutes} from './asset-routes.js';
let decoder, idleTimer, sequence=0, transferObserver=null;
export function observeAssetTransfer(observer){transferObserver=observer;}
const requests=new Map();
export const assetRetries=[];
function recordRetry(url,error){
  if(assetRetries.length<48)assetRetries.push({file:url.split('/').pop(),host:new URL(url,location.href).hostname,at:Math.round(performance.now()),error:String(error?.message??error)});
}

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

async function receive(url,allowFailover,onProgress) {
  const controller=new AbortController();
  let timer,received=0,lastPing=0;
  function markProgress(waitMs=15000){
    if(!allowFailover)return;
    const now=performance.now();
    if(timer && now-lastPing<500)return;
    lastPing=now;clearTimeout(timer);timer=setTimeout(()=>controller.abort(),waitMs);
  }
  try{
    // A preload can wait behind scripts or other CAD in the browser's socket
    // queue. This first deadline includes that queue, unlike a stalled body.
    markProgress(45000);
    const response=await fetch(url,{cache:'force-cache',signal:controller.signal});
    if(!response.ok)throw new Error('Model download failed');
    if(!response.body || typeof TransformStream!=='function')return await response.arrayBuffer();
    const stream=response.body.pipeThrough(new TransformStream({transform(chunk,writer){
      markProgress();received+=chunk.byteLength;
      onProgress(received);writer.enqueue(chunk);
    }}));
    return await new Response(stream).arrayBuffer();
  }finally{clearTimeout(timer);}
}

async function receiveParts(route,bases,name){
  const output=new Uint8Array(route.bytes),progress=new Uint32Array(route.parts.length);
  let next=0,failed=false;
  async function lane(){
    while(!failed && next<route.parts.length){
      const index=next++,part=route.parts[index];
      let complete=false;
      const health=globalThis.miraCadRouteHealth;
      const sources=index%2 && health?.local && health.mirror?[bases[1],bases[0]]:bases;
      for(const base of sources){
        try{
          const bytes=await receive(base+part.path,true,n=>{
            progress[index]=Math.min(n,part.bytes);
            transferObserver?.(name,progress.reduce((sum,x)=>sum+x,0));
          });
          if(bytes.byteLength!==part.bytes)throw new Error('Incomplete model part');
          output.set(new Uint8Array(bytes),part.offset);complete=true;break;
        }catch(error){recordRetry(base+part.path,error);}
      }
      if(!complete){failed=true;throw new Error('Model part unavailable');}
    }
  }
  const lanes=await Promise.allSettled(Array.from({length:Math.min(4,route.parts.length)},lane));
  if(lanes.some(result=>result.status==='rejected'))throw new Error('Incomplete model');
  return output.buffer;
}

export async function loadAssetBytes(url,fallback){
  const name=url.slice(url.lastIndexOf('/')+1),route=assetRoutes[name];
  if(route && globalThis.Worker && globalThis.DecompressionStream && globalThis.crypto?.subtle){
    const local=url.slice(0,url.length-name.length);
    const mirror=route.codec!=='field1' && globalThis.miraAssetMirror;
    const preferred=mirror && await globalThis.miraCadBase;
    const bases=mirror?(preferred?[mirror,local]:[local,mirror]):[local];
    if(mirror && route.parts.length){
      try{return await decode(await receiveParts(route,bases,name),route,name);}
      catch(error){recordRetry(local+route.path,error);}
    }
    for(let i=0;i<bases.length;i++){
      try {
        const bytes=await receive(bases[i]+route.path,i+1<bases.length,n=>transferObserver?.(name,Math.min(n,route.bytes)));
        return await decode(bytes,route,name);
      }catch(error){recordRetry(bases[i]+route.path,error);}
    }
  }
  return fallback(url);
}
