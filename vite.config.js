import {assetRoutes} from './src/asset-routes.js';
import { defineConfig } from 'vite';
export default defineConfig({
  base:'./',worker:{format:'es'},build:{target:'es2022',chunkSizeWarningLimit:850},
  plugins:[{
    name:'preload-content-keyed-models',
    transformIndexHtml:{order:'pre',handler(html){
      const paths=Object.fromEntries(Object.entries(assetRoutes).map(([name,entry])=>[name,entry.path]));
      return html.replace('/*MODEL_DOWNLOADS*/ {}',JSON.stringify(paths));
    }}
  },{
    name:'preload-simulator-entry',
    transformIndexHtml:{order:'post',handler(_html,{bundle}){
      const main=Object.values(bundle??{}).find(chunk=>chunk.type==='chunk'&&chunk.isDynamicEntry&&chunk.moduleIds.some(id=>id.endsWith('/src/main.js')));
      if(main)return [{tag:'link',attrs:{rel:'modulepreload',fetchpriority:'high',crossorigin:'',href:'./'+main.fileName},injectTo:'head-prepend'}];
    }}
  }]
});
