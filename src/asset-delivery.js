// This small function also runs directly in the HTML head, before the renderer
// downloads. Race a bounded byte range, not two copies of each large model.
export async function chooseCadBase(mirror, file, env=globalThis) {
  if(!mirror || !file || env.location.origin!=='https://wu-make.github.io')return '';
  const key='mira-cad-route-v1';
  try {
    const saved=JSON.parse(env.sessionStorage.getItem(key));
    if(saved && Date.now()-saved.at<600000)return saved.mirror?mirror:'';
  } catch { /* Storage is optional. */ }
  const primary=new AbortController(), alternate=new AbortController();
  let delayTimer;
  const deadline=setTimeout(()=>{primary.abort();alternate.abort();},8000);
  async function probe(base,controller) {
    const url=(base || './assets/')+file+'&route-test=1';
    const response=await env.fetch(url,{signal:controller.signal,headers:{Range:'bytes=0-131071'},cache:'no-store'});
    if(response.status!==206)throw new Error('Range probe unavailable');
    const prefix=new Uint8Array(await response.arrayBuffer());
    if(prefix.length!==131072 || prefix[0]!==31 || prefix[1]!==139)throw new Error('Invalid range probe');
    return base;
  }
  try{
    const base=await Promise.any([probe('',primary),new Promise((resolve,reject)=>{
      delayTimer=setTimeout(()=>probe(mirror,alternate).then(resolve,reject),250);
    })]);
    try{env.sessionStorage.setItem(key,JSON.stringify({at:Date.now(),mirror:!!base}));}catch{}
    return base;
  } catch {return '';}
  finally{clearTimeout(deadline);clearTimeout(delayTimer);primary.abort();alternate.abort();}
}
