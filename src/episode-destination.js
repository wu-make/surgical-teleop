export function trailName(n) {
  return 'trail' + String(n).padStart(2,'0');
}

export async function createTrail(parent,locks=navigator.locks) {
  const reserve=async()=>{
    let highest=0;
    for await(const name of parent.keys()){
      const match=/^trail(\d+)$/i.exec(name);
      if(match && Number.isSafeInteger(Number(match[1])))highest=Math.max(highest,Number(match[1]));
    }
    return parent.getDirectoryHandle(trailName(highest+1),{create:true});
  };
  return locks.request('mira-create-trail',reserve);
}
