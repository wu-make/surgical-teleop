import {unpackCad} from './cad-transport.js';
import {decodeCadFrame} from './cad-compact.js';
import {decodeField} from './field-recipe.js';

async function matches(buffer,expected){
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',buffer));
  return Array.from(digest,n=>n.toString(16).padStart(2,'0')).join('')===expected;
}
self.onmessage=async({data:{id,codec,bytes,sha256,name}})=>{
  try{
    let cache,cacheKey;
    if(codec==='field1' && self.caches){
      try{
        cache=await caches.open('mira-decoded-anatomy-v1');
        cacheKey=new URL('./decoded-'+name,self.location.href).href;
        const hit=await cache.match(cacheKey);
        if(hit?.headers.get('x-source-sha256')===sha256){
          const original=await hit.arrayBuffer();
          if(await matches(original,sha256)){self.postMessage({id,original},[original]);return;}
        }
      }catch{/* Private browsing and storage limits still allow reconstruction. */}
    }
    const head=new Uint8Array(bytes,0,2);
    if(head[0]===31&&head[1]===139)
      bytes=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const original=codec==='field1'?decodeField(bytes).buffer:codec==='cad2'?decodeCadFrame(bytes):unpackCad(bytes);
    if(!await matches(original,sha256))
      throw new Error('Decoded model checksum mismatch');
    if(cache&&cacheKey)void cache.put(cacheKey,new Response(original,{headers:{'x-source-sha256':sha256}})).catch(()=>{});
    self.postMessage({id,original},[original]);
  }catch(error){self.postMessage({id,error:error.message});}
};
