// Each accessor is independently encoded without changing triangle order, bit
// patterns, node names or GLB layout. Other chunks are copied verbatim.
export function unpackWords(bytes,count,lanes) {
  const out=new Uint32Array(count*lanes);
  for(let lane=0;lane<lanes;lane++){
    let prev=0;const base=lane*4*count;
    for(let i=0;i<count;i++){
      const at=base+i;
      const z=bytes[at]|(bytes[at+count]<<8)|(bytes[at+2*count]<<16)|(bytes[at+3*count]<<24);
      prev+=((z>>>1)^-(z&1));prev>>>=0;out[i*lanes+lane]=prev;
    }
  }
  return out;
}
export function decodeCadFrame(buffer){
  const bytes=new Uint8Array(buffer), head=new DataView(buffer);
  const size=head.getUint32(0,true);
  if(size>1000000 || size+4>bytes.length)throw new Error('Invalid CAD frame');
  const {length,blocks}=JSON.parse(new TextDecoder().decode(bytes.subarray(4,4+size)));
  if(!Number.isSafeInteger(length)||length<28||length>32000000)throw new Error('Invalid GLB length');
  const result=new Uint8Array(length);let pos=4+size;
  for(const [offset,rawSize,packedSize,mode,lanes,unique] of blocks){
    const payload=bytes.subarray(pos,pos+packedSize);pos+=packedSize;
    if(payload.length!==packedSize||offset<0||offset+rawSize>length)throw new Error('Incomplete CAD frame');
    if(mode==='copy'){result.set(payload,offset);continue;}
    const stride=4*lanes,count=rawSize/stride;
    if(mode==='delta'){result.set(new Uint8Array(unpackWords(payload,count,lanes).buffer),offset);continue;}
    const out=new Uint32Array(result.buffer,offset,count*lanes);
    const width=mode==='tuple'?lanes:1;
    const dictionary=mode==='index'?null:unpackWords(payload,unique,width);
    let p=dictionary?unique*width*4:0, next=0,last=0;
    for(let i=0;i<out.length;i+=width){
      let v=0,shift=0;
      for(;;){
        if(p>=payload.length||shift>28)throw new Error('Invalid CAD reference');
        const b=payload[p++];v|=(b&127)<<shift;
        if(b<128)break;shift+=7;
      }
      let id;
      if(v===0)id=next++;
      else{const z=v-1;id=last+((z>>>1)^-(z&1));}
      last=id;
      if(dictionary){
        if(id<0||id>=unique)throw new Error('Invalid CAD dictionary index');
        for(let k=0;k<width;k++)out[i+k]=dictionary[id*width+k];
      }else out[i]=id;
    }
  }
  if(pos!==bytes.length || new DataView(result.buffer).getUint32(0,true)!==0x46546c67)throw new Error('Incomplete GLB');
  return result.buffer;
}
