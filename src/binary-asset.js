// Static hosting cannot configure Content-Encoding. Prefer lossless gzip CAD
// files, then use the unchanged original file if decoding is unavailable.
import {loadAssetBytes} from './asset-download.js';
import {unpackVolume} from './volume-transport.js';
import {unpackCad} from './cad-transport.js';
const validGLB=buffer=>buffer.byteLength>=12&&new DataView(buffer).getUint32(0,true)===0x46546c67&&new DataView(buffer).getUint32(8,true)===buffer.byteLength;
export async function fetchModelBytes(url,{fetchImpl=globalThis.fetch,Decompressor=globalThis.DecompressionStream}={}){
  if(Decompressor){
    try{
      const response=await fetchImpl(url+'.cad1.gz');
      if(response.ok){
        let buffer=await response.arrayBuffer();const bytes=new Uint8Array(buffer);
        if(bytes[0]===0x1f&&bytes[1]===0x8b)buffer=await new Response(new Blob([buffer]).stream().pipeThrough(new Decompressor('gzip'))).arrayBuffer();
        const original=validGLB(buffer)?buffer:unpackCad(buffer);
        if(validGLB(original))return original;
      }
    }catch{/* The raw source remains a complete compatibility/retry path. */}
  }
  const response=await fetchImpl(url);if(!response.ok)throw new Error('无法载入模型：'+url);
  const buffer=await response.arrayBuffer();if(!validGLB(buffer))throw new Error('模型文件不完整：'+url);return buffer;
}
export async function loadModel(loader,url,onLoaded){
  const bytes=await loadAssetBytes(url,fetchModelBytes);
  onLoaded?.();
  return loader.parseAsync(bytes,url.slice(0,url.lastIndexOf('/')+1));
}

/** Lossless volume transport. A corrupt/unsupported gzip retries the unchanged
 * raw field; the tissue loader subsequently checks every sample and dimension. */
export async function fetchVolumeBytes(url,{fetchImpl=globalThis.fetch,Decompressor=globalThis.DecompressionStream}={}){
  if(Decompressor)try{
    const response=await fetchImpl(url+'.sfv1.gz');
    if(response.ok){
      let buffer=await response.arrayBuffer();
      const bytes=new Uint8Array(buffer);
      if(bytes[0]===31&&bytes[1]===139)buffer=await new Response(new Blob([bytes]).stream().pipeThrough(new Decompressor('gzip'))).arrayBuffer();
      return unpackVolume(buffer);
    }
  }catch{/* Retry the exact original field. */}
  const response=await fetchImpl(url);if(!response.ok)throw new Error('无法载入组织体积：'+url);return response.arrayBuffer();
}
