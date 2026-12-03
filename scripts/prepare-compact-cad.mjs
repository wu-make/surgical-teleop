import {gzipSync} from 'node:zlib';
import {decodeCadFrame} from '../src/cad-compact.js';
function packWords(words,lanes){
  const count=words.length/lanes,bytes=Buffer.alloc(words.byteLength);
  for(let lane=0;lane<lanes;lane++){
    let prev=0;const base=lane*4*count;
    for(let i=0;i<count;i++){
      const value=words[i*lanes+lane],delta=(value-prev)|0,z=(delta<<1)^(delta>>31);
      for(let p=0;p<4;p++)bytes[base+i+count*p]=z>>>(8*p);
      prev=value;
    }
  }
  return bytes;
}
function references(words,mode,lanes){
  const dict=new Map(),values=[],refs=[],width=mode==='tuple'?lanes:1;
  let next=0,last=0;
  for(let i=0;i<words.length;i+=width){
    let id=words[i];
    if(mode!=='index'){
      const key=width===1?id:words.subarray(i,i+width).join(',');
      id=dict.get(key);
      if(id===undefined){id=dict.size;dict.set(key,id);for(let k=0;k<width;k++)values.push(words[i+k]);}
    }
    let v=0;
    if(id===next)next++;
    else{const delta=id-last;v=1+(((delta<<1)^(delta>>31))>>>0);}
    last=id;
    while(v>=128){refs.push((v&127)|128);v>>>=7;}
    refs.push(v);
  }
  return {mode,unique:dict.size,bytes:Buffer.concat([packWords(Uint32Array.from(values),width),Buffer.from(refs)])};
}
export function packCompactCad(original){
  const jsonLength=original.readUInt32LE(12),start=28+jsonLength;
  const gltf=JSON.parse(original.toString('utf8',20,20+jsonLength));
  const cuts=new Map();
  for(const a of gltf.accessors){
    const v=gltf.bufferViews[a.bufferView],lanes={SCALAR:1,VEC3:3}[a.type];
    if(!lanes||![5125,5126].includes(a.componentType)||a.byteOffset||a.sparse||v.byteStride||a.count*lanes*4!==v.byteLength)continue;
    cuts.set(start+(v.byteOffset??0),{size:v.byteLength,lanes,indices:a.componentType===5125});
  }
  const blocks=[],parts=[];let pos=0;
  function add(offset,size,lanes,candidate){
    blocks.push([offset,size,candidate.bytes.length,candidate.mode,lanes,candidate.unique??0]);parts.push(candidate.bytes);
  }
  function copyTo(end){if(end>pos)add(pos,end-pos,1,{mode:'copy',bytes:original.subarray(pos,end)});}
  for(const [offset,{size,lanes,indices}] of [...cuts].sort((a,b)=>a[0]-b[0])){
    copyTo(offset);
    const words=new Uint32Array(original.buffer,original.byteOffset+offset,size/4);
    const candidates=[{mode:'delta',bytes:packWords(words,lanes)},...(indices?[references(words,'index',lanes)]:[references(words,'scalar',lanes),references(words,'tuple',lanes)])];
    let best,minimum=Infinity;
    for(const item of candidates){const cost=gzipSync(item.bytes,{level:4}).length;if(cost<minimum){minimum=cost;best=item;}}
    add(offset,size,lanes,best);pos=offset+size;
  }
  copyTo(original.length);
  const header=Buffer.from(JSON.stringify({length:original.length,blocks})),size=Buffer.alloc(4);
  size.writeUInt32LE(header.length);const packed=Buffer.concat([size,header,...parts]);
  if(!Buffer.from(decodeCadFrame(packed.buffer.slice(packed.byteOffset,packed.byteOffset+packed.byteLength))).equals(original))throw new Error('CAD byte verification failed');
  return gzipSync(packed,{level:9});
}
