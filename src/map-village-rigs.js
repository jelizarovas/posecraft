import {Color,Group,InstancedMesh,IcosahedronGeometry,MeshStandardMaterial} from 'three';

import {cowFactory} from './map-cow-rig.js';

const feeding=new Set(['eat','graze','drink','peck','hay']);
const alert=new Set(['look','social','react','intimidate']);
const dark=0x302225,cream=0xffedca;

export function villagePoseAge(action,age){
  if(action==='play-ball')return Math.min(age,1/2.8);
  return feeding.has(action)||alert.has(action)?age:0;
}

function joint(parent,side,up,forward){
  const node=new Group();node.position.set(side,up,forward);parent.add(node);return node;
}

export function villageRigs(){
  let createCow;
  const geometry=new IcosahedronGeometry(1,1),material=new MeshStandardMaterial({flatShading:true,roughness:.86});
  return function create(root,definition,frame,editable){
    const species=definition.npc?.species;
    if(!['child','cow','sheep','chicken'].includes(species))return;
    if(species==='cow'){
      createCow??=cowFactory();
      const pose=createCow(root,definition.motion,editable);
      frame.spec={...frame.spec,width:98,height:98*1.375};
      return (gait,phase,action,age,offset)=>{
        const dip=feeding.has(action)&&gait==='idle'?Math.min(1,age*2.5)*(.967+.033*Math.sin(age*3)):0;
        pose(phase*2*Math.PI,gait==='idle'?0:1,dip,alert.has(action),age,definition.motion,offset);
      };
    }
    const body=new Group(),parts=[],colors=[];
    function shape(parent,color,side,up,forward,wide,tall,long,pitch=0){
      const part=joint(parent,side,up,forward);
      part.scale.set(wide,tall,long);part.rotation.x=pitch;
      parts.push(part);colors.push(new Color(color));return part;
    }
    const pose=species==='child'?child(body,shape,definition.appearance):animal(body,shape,species);
    const mesh=new InstancedMesh(geometry,material,parts.length);mesh.frustumCulled=false;
    colors.forEach((color,index)=>mesh.setColorAt(index,color));root.add(mesh);
    const width={sheep:66,chicken:36,child:60}[species];
    frame.spec={...frame.spec,width,height:width*1.375};
    return (gait,phase,action,age)=>{
      pose(gait,phase*2*Math.PI,action,age);
      body.updateMatrixWorld();
      for(let index=0;index<parts.length;index++)mesh.setMatrixAt(index,parts[index].matrixWorld);
      mesh.instanceMatrix.needsUpdate=true;
    };
  };
}

function child(body,shape,{skin,palette,hat}){
  const cap=hat==='cap',hair=cap?0x693822:0x42252a,legs=[],arms=[];
  const head=joint(body,0,1.42,0);
  shape(body,palette,0,.91,0,.31,.41,.23);
  shape(body,cap?0x454b52:0x305471,0,.64,0,cap?.27:.37,.18,.24);
  shape(body,cream,0,1.18,0,.26,.08,.24);
  if(cap){
    shape(body,0x653822,0,.786,0,.314,.062,.235);
    shape(body,0xd69b42,0,.786,.23,.069,.052,.021);
  }else{
    shape(body,0x355773,0,.72,0,.365,.164,.257);
    shape(body,0xb34b36,0,1.16,.13,.275,.079,.155);
    shape(body,0xb34b36,.085,1.05,.238,.067,.155,.04).rotation.z=.39;
  }
  shape(head,skin,0,0,.04,.305,.31,.29);
  shape(head,hair,0,.075,-.065,.34,.315,.31);
  if(cap){
    shape(head,0x677342,-.053,.26,-.03,.392,.197,.363).rotation.z=-.22;
    shape(head,0x394728,0,.188,.01,.37,.077,.364);
    shape(head,0x829052,0,.18,.262,.318,.045,.195);
  }else shape(head,hair,.08,.205,.19,.24,.1,.12).rotation.z=-.28;
  for(const side of [-1,1]){
    shape(head,dark,side*.115,.01,.307,.029,.046,.025);
    shape(head,skin,side*.3,-.025,0,.053,.075,.05);
    if(!cap){
      shape(head,hair,side*.34,-.03,-.12,.115,.22,.115).rotation.z=side*.38;
      shape(head,0xe6aa43,side*.31,.08,-.11,.11,.075,.115);
    }
    const leg=joint(body,side*.14,.61,0),arm=joint(body,side*.31,1.13,0);
    shape(leg,0x494459,0,-.24,0,.107,.29,.11);
    shape(leg,0x63351e,0,-.51,.045,.12,.105,.165);
    shape(arm,palette,0,-.135,0,.113,.2,.117);
    shape(arm,skin,0,-.378,.05,.09,.172,.092,-.22);
    legs.push(leg);arms.push(arm);
  }
  return (gait,phase,action,age)=>{
    const step=Math.sin(phase)*(gait==='run'?.95:gait==='walk'?.6:0);
    const kick=action==='play-ball'&&gait==='idle'?Math.sin(Math.min(1,age*2.8)*Math.PI):0;
    body.position.y=.08*Math.abs(step);head.rotation.y=.1*step;
    legs[0].rotation.x=step-kick*1.1;legs[1].rotation.x=-step;
    arms[0].rotation.x=-step;arms[1].rotation.x=step;
    arms[0].rotation.z=action==='social'?-2.2+.28*Math.sin(age*6):-.16-kick*.52;
    arms[1].rotation.z=.16+kick*.52;
  };
}

function animal(body,shape,species){
  const bird=species==='chicken',coat=bird?0xc46527:cream;
  const head=joint(body,0,bird?.79:.65,.37),legs=[],wings=[];
  shape(body,coat,0,.61,0,.34,bird?.35:.33,.51);
  const tail=joint(body,0,.77,-.44);
  if(bird){
    shape(tail,0x203e43,0,.12,-.12,.2,.13,.31,.75);
    shape(head,0xf8bd62,0,.14,.03,.204,.264,.214);
    shape(head,0xf4a127,0,.1,.26,.105,.063,.132);
    shape(head,0xbd291d,0,.39,0,.066,.105,.18);
    shape(head,0xb12d21,0,-.015,.2,.063,.104,.058);
  }else{
    shape(head,0x503633,0,0,.184,.214,.225,.215);
    shape(head,dark,0,-.105,.32,.184,.116,.124);
    shape(head,cream,0,.15,.245,.21,.117,.126);
    shape(tail,cream,0,-.06,-.045,.115,.15,.11);
    for(const offset of [-.28,0,.28])shape(body,0xfff5dc,0,.73,offset,.347,.275,.26);
  }
  for(const side of [-1,1]){
    if(bird)wings.push(shape(body,0x843b21,side*.29,.66,-.066,.105,.21,.337,-.27));
    else shape(head,coat,side*.226,.103,.148,.142,.065,.073).rotation.z=-side*.42;
    shape(head,dark,side*(bird?.166:.136),bird?.19:.044,bird?.148:.334,.03,.035,.033);
    for(const offset of bird?[0]:[-.29,.29]){
      const leg=joint(body,side*(bird?.12:.18),.45,offset);
      const radius=bird?.034:.064;
      shape(leg,bird?0xe89120:0x65463c,0,-.188,0,radius,.245,radius);
      shape(leg,bird?0xffaf26:dark,0,-.4,bird?.065:.02,.078,.055,bird?.144:.088);
      legs.push({leg,sign:offset<0?-side:side});
    }
  }
  return (gait,phase,action,age)=>{
    const step=gait==='idle'?0:Math.sin(phase)*(bird?.78:.52),look=alert.has(action);
    const dip=feeding.has(action)&&gait==='idle'?Math.min(1,age*3)*(.79+.21*Math.sin(age*(bird?10:3))):0;
    body.position.y=Math.abs(step)*(bird?.095:.042);
    head.position.y=(bird?.79:.65)-dip*(bird?.56:.265);
    head.rotation.x=dip*(bird?1.63:.84)+(bird?.32:.06)*step-(look?.33:0);
    head.rotation.y=look?.45*Math.sin(age*3):0;
    tail.rotation.z=.35*step+(look?.49*Math.sin(age*7):0);
    for(const {leg,sign} of legs)leg.rotation.x=step*sign;
    for(const wing of wings)wing.position.x=Math.sign(wing.position.x)*(.29+(look?.08*(1+Math.sin(age*16)):0));
  };
}
