export const poseActions={adventurer:['walk','run','jump'],cow:['walk','run']};
export const villagerDesigns=['field','courier','mantle','shepherd','garden','mill','forester','warden','sentinel'];
export const sculptRegions={
  adventurer:{jaw:'Jaw width',brow:'Brow width',shoulders:'Shoulders',waist:'Waist',belly:'Belly depth',hips:'Hips'},
  cow:{rump:'Rump',ribs:'Rib cage',belly:'Underbelly',brisket:'Brisket',forehead:'Forehead',muzzle:'Muzzle'}
};

export function validProfile(motion){
  const {rig,head=100,width=100,poses={}}=motion;
  if(!Object.hasOwn(sculptRegions,rig))return false;
  const {sculpt={}}=motion;
  if(!sculpt||typeof sculpt!=='object'||Array.isArray(sculpt)||!Object.entries(sculpt).every(([name,value])=>
    Object.hasOwn(sculptRegions[rig],name)&&Number.isInteger(value)&&Math.abs(value)<=25))return false;
  if(![head,width].every(value=>Number.isInteger(value)&&value>=85&&value<=115))return false;
  if(!poses||typeof poses!=='object'||Array.isArray(poses))return false;
  return Object.entries(poses).every(([action,keys])=>poseActions[rig].includes(action)&&
    Array.isArray(keys)&&keys.length<=24&&keys.every((key,index)=>
      Number.isInteger(key?.at)&&key.at>(index?keys[index-1].at:0)&&key.at<100&&
      [key.nod,key.turn,key.swing].every(value=>Number.isFinite(value)&&Math.abs(value)<=30)));
}

const start={at:0,nod:0,turn:0,swing:0},end={...start,at:100};

export function samplePose(keys,progress,result={}){
  let before=start,after=end;
  const time=Math.min(100,Math.max(0,progress*100));
  for(const key of keys){
    if(key.at>=time){after=key;break;}
    before=key;
  }
  const fraction=(time-before.at)/(after.at-before.at);
  const weight=fraction*fraction*(3-2*fraction);
  result.nod=before.nod+(after.nod-before.nod)*weight;
  result.turn=before.turn+(after.turn-before.turn)*weight;
  result.swing=before.swing+(after.swing-before.swing)*weight;
  return result;
}
