import {prepareFieldRecipe} from './prepare-field-recipe.mjs';
import {packCompactCad} from './prepare-compact-cad.mjs';
import {cadParts} from '../src/cad-parts.js';
import fs from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {packVolume,unpackVolume} from '../src/volume-transport.js';
import {packCad,unpackCad} from '../src/cad-transport.js';
const root=new URL('../public/assets/',import.meta.url),manifestPath=new URL('asset-manifest.json',root),manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8'));
let originalBytes=0,compressedBytes=0;
for(const name of ['g1','z1','needle-driver','scissors','endoscope','patient-skin','hepatobiliary-context']){
  const original=fs.readFileSync(new URL(name+'.glb',root)),compressed=gzipSync(original,{level:9});
  if(!gunzipSync(compressed).equals(original))throw new Error('Lossless asset validation failed: '+name);
  fs.writeFileSync(new URL(name+'.glb.gz',root),compressed);manifest.files[name+'.glb.gz']={bytes:compressed.length,sha256:createHash('sha256').update(compressed).digest('hex')};originalBytes+=original.length;compressedBytes+=compressed.length;
  const transport=gzipSync(new Uint8Array(packCad(original.buffer.slice(original.byteOffset,original.byteOffset+original.byteLength))),{level:9});
  const decoded=gunzipSync(transport);
  if(!Buffer.from(unpackCad(decoded.buffer.slice(decoded.byteOffset,decoded.byteOffset+decoded.byteLength))).equals(original))throw new Error('CAD round-trip failed: '+name);
  if (['z1','needle-driver','scissors'].includes(name)){
    const packed=packCompactCad(original), filename=name+'.glb.cad2.gz';
    fs.writeFileSync(new URL(filename,root),packed);
    manifest.files[filename]={bytes:packed.length,sha256:createHash('sha256').update(packed).digest('hex')};
  }
  const file=name+'.glb.cad1.gz';
  fs.writeFileSync(new URL(file,root),transport);
  manifest.files[file]={bytes:transport.length,sha256:createHash('sha256').update(transport).digest('hex')};
}
for(const file of ['g1.glb.cad1.gz','z1.glb.cad2.gz','needle-driver.glb.cad2.gz']){
  const source=fs.readFileSync(new URL(file,root));
  for(const part of cadParts(file,source.length)){
    fs.writeFileSync(new URL(part.path,root),source.subarray(part.offset,part.offset+part.bytes));
  }
}
const pelvic=fs.readFileSync(new URL('pelvic-volume.bin',root)),packed=gzipSync(pelvic,{level:9});
if(!gunzipSync(packed).equals(pelvic))throw new Error('Lossless pelvic volume validation failed');
fs.writeFileSync(new URL('pelvic-volume.bin.gz',root),packed);
for(const name of ['liver-volume','pelvic-volume']){
  const raw=fs.readFileSync(new URL(name+'.bin',root));
  prepareFieldRecipe(name,root,manifest);
  const {dims}=JSON.parse(fs.readFileSync(new URL(name+'.json',root)));
  const transport=packVolume(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),dims);
  const compressed=gzipSync(transport,{level:9});
  const decoded=gunzipSync(compressed);
  if(!Buffer.from(unpackVolume(decoded.buffer.slice(decoded.byteOffset,decoded.byteOffset+decoded.byteLength))).equals(raw))throw new Error('Volume round-trip failed: '+name);
  const filename=name+'.bin.sfv1.gz';
  fs.writeFileSync(new URL(filename,root),compressed);
  manifest.files[filename]={bytes:compressed.length,sha256:createHash('sha256').update(compressed).digest('hex')};
}
for(const name of ['pelvic-volume.json','pelvic-volume.bin','pelvic-volume.bin.gz','ATTRIBUTION.md']){const bytes=fs.readFileSync(new URL(name,root));manifest.files[name]={bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};}
fs.writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify({originalBytes,compressedBytes,savedBytes:originalBytes-compressedBytes,lossless:true}));
