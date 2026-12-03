// Independent HTTP-cacheable files keep a single slow transfer from gating the scene.
export const cadPartBytes=256*1024;
export function cadParts(path,bytes){
  if(bytes<=cadPartBytes*2)return [];
  const [name,revision]=path.split('?');
  return Array.from({length:Math.ceil(bytes/cadPartBytes)},(_,index)=>({
    path:name+'.p'+index+(revision?'?'+revision:''),
    offset:index*cadPartBytes,bytes:Math.min(cadPartBytes,bytes-index*cadPartBytes)
  }));
}
