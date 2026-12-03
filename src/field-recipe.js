// Squared Euclidean distance on the original voxel grid. The lower envelope
// of one-dimensional parabolas makes each separable pass linear in grid size.
function squaredDistances(bits, inside, dims, grid) {
  const [nx,ny,nz]=dims, far=nx*nx+ny*ny+nz*nz+1, longest=Math.max(...dims);
  const values=new Int32Array(longest), sites=new Int32Array(longest), starts=new Float64Array(longest+1);
  for(let i=0;i<grid.length;i++) grid[i]=((bits[i>>3]>>(i&7))&1)===inside?0:far;
  for(const [size,stride] of [[nx,1],[ny,nx],[nz,nx*ny]]) {
    for(let block=0;block<grid.length;block+=size*stride) for(let offset=0;offset<stride;offset++){
      const base=block+offset;
      for(let j=0;j<size;j++) values[j]=grid[base+j*stride];
      let k=0;sites[0]=0;starts[0]=-Infinity;starts[1]=Infinity;
      for(let j=1;j<size;j++){
        let cut;
        for(;;k--){
          const p=sites[k];
          cut=((values[j]+j*j)-(values[p]+p*p))/(2*(j-p));
          if(cut>starts[k])break;
        }
        k++;sites[k]=j;starts[k]=cut;starts[k+1]=Infinity;
      }
      k=0;
      for(let j=0;j<size;j++){
        while(starts[k+1]<j)k++;
        const p=sites[k];grid[base+j*stride]=values[p]+(j-p)*(j-p);
      }
    }
  }
}

export function predictField({dims,pitch,kernel,precision},bits) {
  const [nx,ny,nz]=dims, count=nx*ny*nz;
  if(dims.length!==3 || dims.some(n=>!Number.isInteger(n)||n<2||n>512) || count>5000000 ||
      bits.length!==Math.ceil(count/8) || ![32,64].includes(precision) || ![3,4].includes(kernel.length))
    throw new Error('Invalid anatomical field recipe');
  const grid=new Int32Array(count);
  const field=precision===32?new Float32Array(count):new Float64Array(count);
  for(const inside of [0,1]){
    squaredDistances(bits,inside,dims,grid);
    for(let i=0;i<count;i++) if(((bits[i>>3]>>(i&7))&1)!==inside)
      field[i]=(inside?1:-1)*(Math.sqrt(grid[i])-.5)*pitch;
  }
  // SciPy ndimage's symmetric kernel, operation order, boundary mode and
  // intermediate precision are those used when the source models were baked.
  const radius=kernel.length-1,line=new Float64Array(Math.max(...dims)+radius*2);
  for(const [size,stride] of [[nx,1],[ny,nx],[nz,nx*ny]]){
    for(let block=0;block<count;block+=size*stride)for(let offset=0;offset<stride;offset++){
      const base=block+offset;
      for(let j=0;j<size;j++)line[radius+j]=field[base+j*stride];
      for(let j=0;j<radius;j++){
        line[radius-j-1]=line[radius+(precision===32?0:j)];
        line[size+radius+j]=line[radius+size-1-(precision===32?0:j)];
      }
      for(let j=0;j<size;j++){
        const at=j+radius;
        let sum=line[at]*kernel[0];
        for(let d=radius;d>0;d--)sum+=(line[at-d]+line[at+d])*kernel[d];
        field[base+j*stride]=sum;
      }
    }
  }
  return precision===32?field:new Float32Array(field);
}

export function decodeField(buffer) {
  const bytes=new Uint8Array(buffer);
  const headerBytes=new DataView(buffer).getUint32(0,true);
  if(headerBytes>1024 || headerBytes+4>bytes.length)throw new Error('Invalid field header');
  const header=JSON.parse(new TextDecoder().decode(bytes.subarray(4,4+headerBytes)));
  const maskEnd=4+headerBytes+Math.ceil(header.dims.reduce((p,n)=>p*n,1)/8);
  const field=predictField(header,bytes.subarray(4+headerBytes,maskEnd)), words=new Uint32Array(field.buffer);
  let cursor=maskEnd, index=-1;
  function varint(){
    let n=0;
    for(let shift=0;shift<=28 && cursor<bytes.length;shift+=7){
      const b=bytes[cursor++];n|=(b&127)<<shift;
      if(b<128)return n>>>0;
    }
    throw new Error('Incomplete field correction');
  }
  while(cursor<bytes.length){
    index+=varint()+1;
    if(index>=words.length)throw new Error('Invalid field correction index');
    words[index]^=varint();
  }
  return {buffer:field.buffer,sha256:header.sha256};
}
