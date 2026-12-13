import {projectMap} from './map.js';

const poses=[
  [0,0,0,0],[.23,.31,0,1],[.58,.68,0,1],[1,1,0,1],
  [.98,1,-.008,1],[.97,.99,.015,1],[.91,.95,.035,1],
  [.79,.83,.079,1],[.65,.61,.13,.94],[.48,.32,.18,.65],[.36,.16,.21,.26]
];
const fallMs=420;
export const treePoseWidth=pose=>poses[pose][0];

export function createTreeStages(map){
  let stages=new Map(),treeIds;
  const falling=new Map();
  function set(next,now,animate){
    if(!(next instanceof Map))throw TypeError('Tree stages must be a Map.');
    if(next.size)treeIds??=new Set(map.props.filter(prop=>prop.kind==='tree').map(prop=>prop.id));
    const updated=new Map();
    for(const [id,stage] of next){
      if(!Number.isInteger(stage)||stage<0||stage>3)throw TypeError('Tree stage must be 0, 1, 2 or 3.');
      if(stage!==3&&treeIds.has(id))updated.set(id,stage);
    }
    let changed=updated.size!==stages.size||(!animate&&falling.size>0);
    for(const id of falling.keys())if(!animate||updated.get(id)!==0)falling.delete(id);
    for(const [id,stage] of updated){
      if(stages.get(id)===stage)continue;
      changed=true;
      if(animate&&stage===0&&!stages.has(id)&&falling.size<2)falling.set(id,now);
    }
    stages=updated;
    return changed;
  }
  function paint(objects,now,animate){
    for(const [id,stage] of stages){
      const start=falling.get(id);
      let treePose=stage;
      if(start!==undefined){
        const elapsed=Math.max(0,now-start);
        if(!animate||elapsed>=fallMs)falling.delete(id);
        else treePose=4+Math.floor(elapsed*7/fallMs);
      }
      objects[id]={...objects[id],treePose};
    }
    return falling.size>0;
  }
  return {set,paint};
}

function oval(ctx,x,y,width,height,color){
  ctx.beginPath();ctx.ellipse(x,y,width,height,0,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
}
function stump(ctx){
  function facet(color,...points){
    ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(...points[0]);
    for(const point of points.slice(1))ctx.lineTo(...point);
    ctx.closePath();ctx.fill();
  }
  facet('#493326',[-11,-13],[11,-13],[12,-4],[17,1],[10,1],[6,4],[-5,4],[-8,2],[-16,1],[-11,-5]);
  facet('#885334',[-10,-12],[5,-9],[3,1],[-5,3],[-8,0],[-14,0],[-10,-5]);
  facet('#b77a46',[-9,-12],[-5,-9],[-7,-3],[-12,0],[-9,-6]);
  facet('#653f2d',[-2,-9],[3,-9],[1,-3],[2,2],[-2,3],[0,-3]);
  facet('#805335',[6,-10],[10,-12],[11,-4],[15,0],[9,-2],[7,2]);
  oval(ctx,0,-13,11.4,5.6,'#583726');oval(ctx,-.3,-13.4,10,4.5,'#ffda89');
  oval(ctx,.4,-13,7.7,3.4,'#c08346');oval(ctx,.4,-13,6.3,2.6,'#edb665');
  oval(ctx,1,-13,3.1,1.4,'#b5743d');facet('#74452b',[7,-17],[3,-14],[8,-16]);
}

export function drawTreePose(ctx,map,prop,pose,shadow,drawFull){
  const base=projectMap(map,{x:prop.x+prop.width/2,y:prop.y+prop.height/2});
  const [width,height,lean,opacity]=poses[pose];
  ctx.save();ctx.translate(base.x,base.y);
  if(pose===0||pose>=4){
    const scale=map.tileSize.width/64;
    ctx.save();ctx.scale(scale,scale);
    if(shadow){oval(ctx,5,2,18,5,'#24302542');oval(ctx,0,1,13,3.5,'#18281c40');}
    else stump(ctx);
    ctx.restore();
  }
  if(width){
    ctx.transform(width,0,shadow?0:-lean,height,0,0);ctx.globalAlpha*=opacity;
    ctx.translate(-base.x,-base.y);drawFull();
  }
  ctx.restore();
}
