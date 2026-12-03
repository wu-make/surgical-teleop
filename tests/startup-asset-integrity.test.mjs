import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {assetRoutes} from '../src/asset-routes.js';
import {decodeField} from '../src/field-recipe.js';
import {unpackCad} from '../src/cad-transport.js';
import {decodeCadFrame} from '../src/cad-compact.js';

for(const [name,route] of Object.entries(assetRoutes))test(name+' startup download restores the exact published source',()=>{
  const root=new URL('../public/assets/',import.meta.url);
  const compressed=fs.readFileSync(new URL(route.path,root));
  if(route.parts.length){
    const reassembled=Buffer.concat(route.parts.map(part=>{
      const bytes=fs.readFileSync(new URL(part.path,root));
      assert.equal(bytes.length,part.bytes);return bytes;
    }));
    assert.deepEqual(reassembled,compressed);
  }
  const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
  assert.equal(route.path.split('?rev=')[1],hash(compressed).slice(0,16));
  const bytes=gunzipSync(compressed);
  const input=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  const decoded=route.codec==='field1'?decodeField(input).buffer:route.codec==='cad2'?decodeCadFrame(input):unpackCad(input);
  assert.equal(hash(Buffer.from(decoded)),route.sha256);
  assert.deepEqual(Buffer.from(decoded),fs.readFileSync(new URL(name,root)));
});
