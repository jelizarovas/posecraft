const smooth=v=>{v=Math.max(0,Math.min(1,v));return v*v*(3-2*v);};

export function terrainBlendWeights(size){
  const weights=new Float32Array(size*size);
  for(let row=0;row<size;row++){
    const phase=(row+.5)/size*2*Math.PI;
    const drift=.064*Math.sin(phase)+.032*Math.sin(3*phase+.6)+.017*Math.cos(7*phase)+.009*Math.sin(17*phase);
    for(let column=0;column<size;column++){
      const position=(column+.5)/size-.5;
      weights[row*size+column]=smooth((position-Math.floor(position)-.16+drift)/.68);
    }
  }
  return weights;
}

/** Transition alpha depends on neighbor membership, not the texture's world phase. */
export function createMapTerrainMasks(doc,limit=32){
  const cache=new Map();let builds=0,weights;
  return{
    get(size,membership){
      const key=size+':'+membership;
      if(cache.has(key)){const entry=cache.get(key);cache.delete(key);cache.set(key,entry);return entry;}
      const canvas=doc.createElement('canvas');canvas.width=canvas.height=size;
      const ctx=canvas.getContext('2d',{willReadFrequently:true}),alpha=ctx.createImageData(size,size);
      if(weights?.length!==size*size)weights=terrainBlendWeights(size);
      const bits=Array.from({length:9},(_,i)=>(membership>>i)&1);
      for(let y=0;y<size;y++)for(let x=0;x<size;x++){
        const index=(y+.5<size/2?0:3)+(x+.5<size/2?0:1),sx=weights[y*size+x],sy=weights[x*size+y];
        const a=(bits[index]*(1-sx)+bits[index+1]*sx)*(1-sy)+(bits[index+3]*(1-sx)+bits[index+4]*sx)*sy;
        alpha.data[(y*size+x)*4+3]=Math.round(a*255);
      }
      ctx.putImageData(alpha,0,0);cache.set(key,canvas);builds++;
      while(cache.size>limit){const oldest=cache.keys().next().value,entry=cache.get(oldest);entry.width=entry.height=1;cache.delete(oldest);}
      return canvas;
    },
    clear(){for(const canvas of cache.values())canvas.width=canvas.height=1;cache.clear();weights=null;},
    stats(){return{masks:cache.size,maskBuilds:builds};}
  };
}
