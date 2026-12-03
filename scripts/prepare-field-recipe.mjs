import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {predictField,decodeField} from '../src/field-recipe.js';

export function prepareFieldRecipe(name,root,manifest) {
  const liver=name==='liver-volume', label=liver?'liver':'pelvic';
  const mask=gunzipSync(fs.readFileSync(new URL('./field-masks/'+label+'.bits.gz',import.meta.url)));
  const original=fs.readFileSync(new URL(name+'.bin',root));
  const meta=JSON.parse(fs.readFileSync(new URL(name+'.json',root)));
  const hash=data=>createHash('sha256').update(data).digest('hex');
  const spec={dims:meta.dims,pitch:meta.spacing[0],precision:liver?32:64,sha256:hash(original),
    kernel:liver?[.49867645200647487,.22831071645846548,.021910314171364808,.00044074336693235674]:
      [.8551257072390708,.07239322239427816,.000043923986186353615]};
  const prediction=new Uint32Array(predictField(spec,mask).buffer);
  const words=new Uint32Array(original.buffer,original.byteOffset,prediction.length), patch=[];
  function append(value) {
    value>>>=0;
    while(value>=128){patch.push((value&127)|128);value>>>=7;}
    patch.push(value);
  }
  let last=-1;
  for(let i=0;i<words.length;i++) if(words[i]!==prediction[i]){
    append(i-last-1);append(words[i]^prediction[i]);last=i;
  }
  const header=Buffer.from(JSON.stringify(spec)), size=Buffer.alloc(4);
  size.writeUInt32LE(header.length);
  const packed=Buffer.concat([size,header,mask,Buffer.from(patch)]);
  if(!Buffer.from(decodeField(packed.buffer.slice(packed.byteOffset,packed.byteOffset+packed.byteLength)).buffer).equals(original))
    throw new Error('Field recipe round trip failed: '+name);
  const bytes=gzipSync(packed,{level:9}),file=name+'.bin.field1.gz';
  fs.writeFileSync(new URL(file,root),bytes);
  manifest.files[file]={bytes:bytes.length,sha256:hash(bytes)};
}
