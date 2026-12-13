const smooth=v=>{v=Math.max(0,Math.min(1,v));return v*v*(3-2*v);};

export function terrainBlendWeights(size,offset=0){
  const weights=new Float32Array(size*size);
  for(let row=0;row<size;row++){
    const phase=(offset+(row+.5)/size)*Math.PI/2;
    const drift=.068*Math.sin(phase)+.044*Math.sin(5*phase+.6)+.026*Math.cos(13*phase)+.018*Math.sin(31*phase)+.012*Math.cos(59*phase);
    for(let column=0;column<size;column++){
      const position=(column+.5)/size-.5;
      weights[row*size+column]=smooth((position-Math.floor(position)-.16+Math.max(-.1,Math.min(.1,drift)))/.68);
    }
  }
  return weights;
}

export const vergeOpacity=Array.from({length:256},(_,alpha)=>smooth((alpha-195)/60));

export function createMapTerrainMasks(doc,limit=32){
  const cache=new Map();let builds=0,weights;
  return{
    get(size,membership,tx=0,ty=0,inset=false){
      const phaseX=tx%4,phaseY=ty%4;
      const key=[size,membership,phaseX,phaseY,inset].join(':');
      if(cache.has(key)){const entry=cache.get(key);cache.delete(key);cache.set(key,entry);return entry;}
      const canvas=doc.createElement('canvas');canvas.width=canvas.height=size;
      const ctx=canvas.getContext('2d',{willReadFrequently:true}),alpha=ctx.createImageData(size,size);
      if(weights?.[0].length!==size*size)weights=Array.from({length:4},(_,phase)=>terrainBlendWeights(size,phase));
      const bits=Array.from({length:9},(_,i)=>(membership>>i)&1);
      for(let y=0;y<size;y++)for(let x=0;x<size;x++){
        const index=(y+.5<size/2?0:3)+(x+.5<size/2?0:1),sx=weights[phaseY][y*size+x],sy=weights[phaseX][x*size+y];
        const a=(bits[index]*(1-sx)+bits[index+1]*sx)*(1-sy)+(bits[index+3]*(1-sx)+bits[index+4]*sx)*sy;
        alpha.data[(y*size+x)*4+3]=inset?Math.round(vergeOpacity[Math.round(a*255)]*255):Math.round(a*255);
      }
      ctx.putImageData(alpha,0,0);cache.set(key,canvas);builds++;
      while(cache.size>limit){const oldest=cache.keys().next().value,entry=cache.get(oldest);entry.width=entry.height=1;cache.delete(oldest);}
      return canvas;
    },
    clear(){for(const canvas of cache.values())canvas.width=canvas.height=1;cache.clear();weights=null;},
    stats(){return{masks:cache.size,maskBuilds:builds};}
  };
}
