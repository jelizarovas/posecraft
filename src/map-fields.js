import {mapImageBounds} from './map-art-layout.js';

const stock=new Set(['wheat','farm-corn','farm-pumpkin','farm-vegetables','farm-soil']);
const growth=[0,.14,.58,1];
const samples={
  'farm-pumpkin':[[151,65,33],[99,91,26],[207,89,31],[151,121,36],[226,121,22]],
  'farm-vegetables':[[141,61,26],[168,82,25],[199,107,25],[88,100,23],[116,122,24],[147,145,26],[129,91,18]]
};

function soil(ctx,random){
  ctx.save();ctx.transform(1,.5,-1,.5,0,-16);
  ctx.fillStyle='#4c3324';ctx.fillRect(-.6,-.6,33.2,33.2);
  for(let row=0;row<32;row+=8){
    for(const [offset,color] of [[0,'#3c281f'],[2,'#62422b'],[4,'#886142'],[5,'#715035']]){
      ctx.fillStyle=color;ctx.fillRect(-.5,row+offset,33,2);
    }
  }
  for(let clod=0;clod<160;clod++){
    ctx.fillStyle=random()<.5?'#271b1566':'#e0b37b55';
    ctx.fillRect(random()*32,random()*32,random()*2+.4,random()+.6);
  }
  ctx.restore();
}

function sprout(ctx,x,y,size){
  ctx.fillStyle='#332718';ctx.fillRect(x-size,y,size*2,1);
  for(const side of [-1,1]){
    ctx.fillStyle=side<0?'#9bb749':'#628335';ctx.beginPath();
    ctx.ellipse(x+side*size*.55,y-size*.7,size,.42*size,-side*.75,0,Math.PI*2);ctx.fill();
  }
}

function grain(ctx,random,stage){
  const ripe=stage===3;
  const colors=ripe?['#503719','#92601e','#ca8d28','#f2bc4a','#ffe088']:['#36421c','#566422','#778832','#93ac42','#bec756'];
  ctx.lineCap='round';
  for(let row=4;row<32;row+=8){
    const height=(ripe?10:6)+random()*1.4;
    for(let stalk=-1;stalk<=45;stalk++){
      const along=stalk*.72,across=row+(random()-.5)*2.5;
      const x=along-across,y=(along+across)*.5-16;
      const lean=random()*2.8-1.4,tip=x+lean,top=y-height+random()*2;
      ctx.strokeStyle=colors[random()<.65?0:1];ctx.lineWidth=1.8;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(tip,top);ctx.stroke();
      ctx.strokeStyle=colors[random()<.5?1:2];ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(x,y-1);ctx.lineTo(tip+1.5,top+2);ctx.stroke();
      ctx.strokeStyle=colors[2+Math.floor(random()*3)];ctx.lineWidth=1.25;ctx.beginPath();ctx.moveTo(tip,top+2.5);ctx.lineTo(tip+lean*.5,top);ctx.stroke();
    }
  }
}

function produceStamp(doc,image,[x,y,radius]){
  const canvas=doc.createElement('canvas');canvas.width=canvas.height=80;
  const ctx=canvas.getContext('2d'),ratio=image.naturalWidth/320;
  ctx.drawImage(image,(x-radius)*ratio,(y-radius)*ratio,2*radius*ratio,2*radius*ratio,0,0,80,80);
  const fade=ctx.createRadialGradient(40,40,24,40,40,40);fade.addColorStop(0,'black');fade.addColorStop(1,'transparent');
  ctx.globalCompositeOperation='destination-in';ctx.fillStyle=fade;ctx.fillRect(0,0,80,80);
  return canvas;
}

function plant(ctx,kind,stage,random,image,stamps){
  if(stage===3&&kind==='farm-corn'){
    const height=63+random()*13;
    if(random()<.5)ctx.scale(-1,1);
    ctx.drawImage(image,-45+random()*3,14-height,88,height);return;
  }
  soil(ctx,random);
  if(!stage)return;
  if(stage===2&&kind==='farm-corn'){
    ctx.drawImage(image,-39,-32,78,46);return;
  }
  if(stage>1&&(kind==='wheat'||kind==='farm-soil')){grain(ctx,random,stage);return;}
  const count=kind==='farm-pumpkin'?2:3,spacing=32/count;
  for(let band=0;band<2*count-1;band++){
    for(let column=0;column<count;column++){
      const row=band-column;if(row<0||row>=count)continue;
      const x=(column-row)*spacing+(random()-.5)*spacing*.55,y=(band+1)*spacing*.5-16+(random()-.5)*3;
      if(stage<3){sprout(ctx,x,y,(stage===1?2.2:5)*(.8+random()*.5));continue;}
      const stamp=stamps[Math.floor(random()*stamps.length)],size=spacing*(1.34+random()*.75);
      ctx.drawImage(stamp,x-size/2,y-size*.56,size,size*.92);
    }
  }
}

export function createMapFields(map,doc,art){
  const crops=new Map();
  for(const prop of map.props){
    if(!stock.has(prop.art)||prop.width!==1||prop.height!==1)continue;
    const spec=map.art?.images?.[prop.art];
    const path=prop.art==='wheat'?'town/wheat':`farm/${prop.art.slice(5)}`;
    if(spec?.src.endsWith(`/assets/map/${path}.webp`)&&spec.width<=96&&spec.height<=80)crops.set(prop.id,prop.art==='farm-soil'?0:3);
  }
  const cache=new Map(),stamps=new Map();
  let stages=new Map(),pixels=0;
  function setStages(values){
    const next=new Map();
    for(const [id,stage] of values){
      if(!crops.has(id))continue;
      if(!Number.isInteger(stage)||stage<0||stage>3)throw RangeError('Invalid crop stage.');
      if(stage!==crops.get(id))next.set(id,stage);
    }
    if(next.size===stages.size&&[...next].every(([id,stage])=>stages.get(id)===stage))return false;
    stages=next;return true;
  }
  function objects(current){
    if(!stages.size)return current;
    const result={...current};
    for(const [id,stage] of stages)result[id]={...current[id],cropStage:stage};
    return result;
  }
  function draw(ctx,prop){
    if(!crops.has(prop.id))return false;
    const kind=prop.art,spec=map.art.images[kind],image=art.image(kind);
    if(!image)return false;
    const stage=stages.get(prop.id)??crops.get(prop.id);
    let hash=Math.imul(prop.x+1,73856093)^Math.imul(prop.y+1,19349663)^map.seed;
    hash=Math.imul(hash^(hash>>>16),0x45d9f3b);
    const variant=(hash>>>16)%32,key=`${kind}:${stage}:${variant}`;
    let canvas=cache.get(key);
    if(!canvas){
      canvas=doc.createElement('canvas');canvas.width=Math.ceil(spec.width*2);canvas.height=Math.ceil(spec.height*2);
      const brush=canvas.getContext('2d');brush.scale(canvas.width/spec.width,canvas.height/spec.height);brush.translate(spec.width*spec.anchorX,spec.height*spec.anchorY);
      if(samples[kind]&&!stamps.has(kind))stamps.set(kind,samples[kind].map(sample=>produceStamp(doc,image,sample)));
      let seed=variant*739+17;
      const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
      plant(brush,kind,stage,random,image,stamps.get(kind));
      pixels+=canvas.width*canvas.height;
      while(pixels>4*1024*1024&&cache.size){
        const [oldest,buffer]=cache.entries().next().value;cache.delete(oldest);pixels-=buffer.width*buffer.height;buffer.width=buffer.height=1;
      }
    }else cache.delete(key);
    cache.set(key,canvas);
    const bounds=mapImageBounds(map,{x:prop.x+.5,y:prop.y+.5},spec);
    ctx.drawImage(canvas,bounds.x,bounds.y,bounds.width,bounds.height);return true;
  }
  function occluder(prop){
    return crops.get(prop.id)===0?{...prop,occlusion:{mode:'low-foliage',lowerBodyFraction:.5}}:prop;
  }
  function cover(prop){return (prop.occlusion.lowerBodyFraction??.5)*growth[stages.get(prop.id)??crops.get(prop.id)??3];}
  function dispose(){
    for(const buffer of cache.values())buffer.width=buffer.height=1;
    cache.clear();stamps.clear();stages.clear();
  }
  return{draw,setStages,objects,occluder,cover,dispose};
}
