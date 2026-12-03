import manifest from '../public/assets/asset-manifest.json' with {type:'json'};

export const compactCadNames=['z1','needle-driver','scissors'];
export const assetRoutes={};
for(const name of ['liver-volume','pelvic-volume','g1','z1','needle-driver','scissors','endoscope','patient-skin','hepatobiliary-context']){
  const volume=name.endsWith('-volume');
  const source=name+(volume?'.bin':'.glb');
  const codec=volume?'field1':compactCadNames.includes(name)?'cad2':'cad1';
  const packed=source+'.'+codec+'.gz';
  const version=manifest.files[packed]?.sha256.slice(0,16);
  if(version)assetRoutes[source]={codec,path:packed+'?rev='+version,bytes:manifest.files[packed].bytes,sha256:manifest.files[source].sha256};
}
