import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseCadBase} from '../src/asset-delivery.js';
const mirror='https://raw.githubusercontent.com/wu-make/surgical-teleop/revision/public/assets/';
const filename='g1.glb.cad1.gz?rev=test';
function environment(fetch) {
  const store=new Map();
  return {location:{origin:'https://wu-make.github.io'},fetch,
    sessionStorage:{getItem:key=>store.get(key),setItem:(key,value)=>store.set(key,value)}};
}
function partial(){const bytes=new Uint8Array(131072);bytes.set([31,139]);return new Response(bytes,{status:206});}
test('self-hosted instances use their own files without probing another origin',async()=>{
  const env=environment(()=>assert.fail());env.location.origin='http://localhost:4173';
  assert.equal(await chooseCadBase(mirror,filename,env),'');
});
test('a fast Pages response avoids a mirror request and future probes in the same session',async()=>{
  const urls=[],env=environment(async(url,opts)=>{urls.push(url);assert.equal(opts.headers.Range,'bytes=0-131071');return partial();});
  assert.equal(await chooseCadBase(mirror,filename,env),'');assert.equal(await chooseCadBase(mirror,filename,env),'');
  assert.equal(urls.length,1);assert.ok(urls[0].startsWith('./assets/'));
});
test('a failed primary probe can select the locked repository file; a failed race uses the site',async()=>{
  for(const works of [true,false]){
    const env=environment(async url=>works&&url.startsWith(mirror)?partial():new Response('',{status:404}));
    assert.equal(await chooseCadBase(mirror,filename,env),works?mirror:'');
  }
});
test('two reachable delivery hosts can share model parts without waiting to start the first download',async()=>{
  let finishLocal;
  const env=environment(url=>url.startsWith(mirror)?partial():new Promise(resolve=>{finishLocal=resolve;}));
  assert.equal(await chooseCadBase(mirror,filename,env),mirror);
  assert.deepEqual(env.miraCadRouteHealth,{local:false,mirror:true});
  finishLocal(partial());await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(env.miraCadRouteHealth.local,true);
  assert.deepEqual(JSON.parse(env.sessionStorage.getItem('mira-cad-route-v1')).health,{local:true,mirror:true});
});
