import {execFileSync} from 'node:child_process';
import {chooseCadBase} from './src/asset-delivery.js';
import {assetRoutes} from './src/asset-routes.js';
import { defineConfig } from 'vite';
let mirror='';
try {
  const rev=execFileSync('git',['log','-1','--format=%H','--','public/assets'],{encoding:'utf8'}).trim();
  if(/^[a-f0-9]{40}$/.test(rev))mirror='https://raw.githubusercontent.com/wu-make/surgical-teleop/'+rev+'/public/assets/';
}catch{/* A source archive or local checkout can run entirely on its own host. */}
export default defineConfig({
  base:'./',worker:{format:'es'},build:{target:'es2022',chunkSizeWarningLimit:850},
  plugins:[{
    name:'preload-content-keyed-models',
    transformIndexHtml:{order:'pre',handler(html){
      const paths=Object.fromEntries(Object.entries(assetRoutes).map(([name,entry])=>[name,entry.path]));
      const parts=Object.fromEntries(Object.entries(assetRoutes).filter(([,entry])=>entry.parts.length).map(([name,entry])=>[name,entry.parts.slice(0,4).map(part=>part.path)]));
      return html.replace('/*MODEL_DOWNLOADS*/ {}',JSON.stringify(paths))
        .replace('/*CAD_FIRST_PARTS*/ {}',JSON.stringify(parts))
        .replace('/*CAD_MIRROR*/ ""',JSON.stringify(mirror))
        .replace('/*ROUTE_SELECTOR*/ (() => Promise.resolve(""))',()=>chooseCadBase.toString());
    }}
  },{
    name:'preload-simulator-entry',
    transformIndexHtml:{order:'post',handler(_html,{bundle}){
      const main=Object.values(bundle??{}).find(chunk=>chunk.type==='chunk'&&chunk.isDynamicEntry&&chunk.moduleIds.some(id=>id.endsWith('/src/main.js')));
      if(main)return [{tag:'link',attrs:{rel:'modulepreload',fetchpriority:'high',crossorigin:'',href:'./'+main.fileName},injectTo:'head-prepend'}];
    }}
  }]
});
