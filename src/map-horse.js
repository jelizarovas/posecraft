import {Bone,BufferGeometry,Color,Float32BufferAttribute,Matrix4,Quaternion,Skeleton,SkinnedMesh,Uint16BufferAttribute,Vector3} from 'three';

const coat=0xa4512b,shadow=0x77351f,mane=0x321f22,cream=0xffdda2,leather=0x482529,gold=0xe89b3c;

export function horseStep(gait,phase,front,side,stride){
  if(gait==='idle')return {travel:0,lift:0};
  const trot=gait==='run',contact=trot?.32:.42;
  const cycle=(phase+(side<0?.5:0)+(front?(trot?.5:.25):0))%1;
  if(cycle<contact)return {travel:stride*(contact/2-cycle),lift:0};
  const swing=(cycle-contact)/(1-contact);
  return {travel:stride*(swing*swing*(3-2*swing)-.5)*contact,lift:Math.sin(swing*Math.PI)*(trot?.29:.18)};
}

function horseMesh(material){
  const points=[],colors=[],indices=[],weights=[],faces=[],bones=[];
  function joint(parent,x,y,z){
    const bone=new Bone();bone.position.set(x,y,z);bones.push(bone);parent?.add(bone);return bone;
  }
  function contour(bone,tint,rings,count=8){
    const color=new Color(tint),base=points.length/3;
    for(const [level,radius,depth,forward=0,lateral=0] of rings){
      for(let index=0;index<count;index++){
        const angle=(index+.5)*2*Math.PI/count;
        points.push(lateral+radius*Math.cos(angle),level,forward+depth*Math.sin(angle));
        colors.push(color.r,color.g,color.b);indices.push(bones.indexOf(bone),0,0,0);weights.push(1,0,0,0);
      }
    }
    const last=base+(rings.length-1)*count;
    for(let index=0;index<count;index++){
      const next=(index+1)%count;
      for(let start=base;start<last;start+=count){
        const first=start+index,second=start+next;
        faces.push(first,first+count,second,second,first+count,second+count);
      }
      if(index>0&&index<count-1)faces.push(base,base+index,base+next,last,last+next,last+index);
    }
  }
  const body=joint(null,0,0,0),neck=joint(body,0,1.18,.43),tail=joint(body,0,1.23,-.68);
  contour(body,coat,[[.65,.16,.36],[.78,.31,.68],[1,.39,.84],[1.23,.35,.79],[1.36,.22,.65],[1.39,.1,.47]],12);
  contour(body,0x246361,[[.93,.4,.36,-.06],[.98,.415,.39,-.06],[1.31,.35,.38,-.06],[1.41,.21,.32,-.06]]);
  contour(body,gold,[[.96,.419,.39,-.06],[1,.42,.39,-.06]]);
  contour(body,leather,[[1.22,.385,.28,-.06],[1.4,.32,.32,-.06],[1.45,.21,.29,-.06]]);
  contour(neck,coat,[[-.32,.28,.28],[.09,.29,.36,.09],[.47,.19,.25,.26],[.68,.15,.19,.35]]);
  contour(neck,mane,[[.1,.11,.15,-.19],[.37,.14,.18,-.01],[.68,.11,.18,.19],[.77,.06,.12,.31]]);
  const poll=joint(neck,0,.6,.4),head=joint(poll,0,-.6,-.4);
  contour(head,coat,[[.31,.135,.15,.65],[.45,.18,.27,.56],[.6,.215,.29,.46],[.74,.165,.2,.38]]);
  contour(head,shadow,[[.24,.12,.13,.71],[.3,.17,.18,.71],[.4,.16,.17,.67]]);
  contour(head,leather,[[.37,.176,.19,.67],[.416,.181,.196,.645]]);
  contour(head,cream,[[.414,.035,.025,.84],[.6,.061,.032,.736],[.72,.035,.027,.593]],6);
  contour(tail,mane,[[-.97,.025,.04,-.26],[-.77,.115,.13,-.29],[-.44,.15,.15,-.23],[-.12,.13,.15,-.11],[.055,.08,.09]]);
  const legs=[],reins=[];
  for(const side of [-1,1]){
    const rein=joint(body,side*.15,1.76,.24);
    contour(rein,leather,[[0,.016,.016],[.48,.015,.015,.065],[1,.014,.014]],5);
    reins.push(rein);
    contour(head,shadow,[[.67,.075,.075,.33,side*.105],[.79,.065,.064,.32,side*.135],[.94,.01,.01,.345,side*.18]],6);
    contour(head,0x181419,[[.526,.03,.023,.54,side*.182],[.568,.047,.044,.54,side*.19],[.615,.027,.021,.54,side*.181]],6);
    contour(head,mane,[[.286,.013,.018,.837,side*.084],[.32,.024,.028,.842,side*.084],[.345,.012,.014,.838,side*.084]],6);
    contour(head,gold,[[.37,.019,.03,.68,side*.166],[.394,.03,.04,.68,side*.17],[.422,.018,.024,.68,side*.163]],6);
    for(const front of [false,true]){
      const upper=joint(null,side*.205,1.02,front?.51:-.51),lower=joint(null,0,0,0),hoof=joint(null,0,0,0);
      contour(upper,coat,[[-.56,.078,.082],[-.38,.1,.12],[-.16,.15,front?.175:.225],[.08,.16,.205],[.24,.1,.14]]);
      contour(lower,shadow,[[-.52,.071,.075],[-.29,.057,.064],[-.06,.078,.082],[.05,.08,.082]],7);
      if(front===(side>0))contour(lower,cream,[[-.52,.078,.08],[-.26,.066,.073]],7);
      contour(hoof,mane,[[-.07,.098,.126,.026],[.01,.091,.105,.016],[.065,.074,.076]],7);
      legs.push({upper,lower,hoof,front,side});
    }
  }
  const geometry=new BufferGeometry().setIndex(faces);
  geometry.setAttribute('position',new Float32BufferAttribute(points,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setAttribute('skinIndex',new Uint16BufferAttribute(indices,4));
  geometry.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
  geometry.computeVertexNormals();
  const mesh=new SkinnedMesh(geometry,material);mesh.frustumCulled=false;
  mesh.add(body,...legs.flatMap(leg=>[leg.upper,leg.lower,leg.hoof]));
  mesh.bind(new Skeleton(bones,bones.map(()=>new Matrix4())),new Matrix4());
  return {mesh,body,neck,poll,tail,legs,reins};
}

function seat(model){
  const bone=name=>model.getObjectByName(name),point=node=>model.worldToLocal(node.getWorldPosition(new Vector3()));
  function aim(name,child,x,y,z){
    const top=bone(name),axis=point(bone(child)).sub(point(top)).normalize();
    const delta=new Quaternion().setFromUnitVectors(axis,new Vector3(x,y,z).normalize());
    const parent=model.getWorldQuaternion(new Quaternion()).invert().multiply(top.parent.getWorldQuaternion(new Quaternion()));
    top.quaternion.premultiply(parent.clone().invert().multiply(delta).multiply(parent));
  }
  for(const [suffix,sign] of [['L',1],['R',-1]]){
    const foot=bone('Foot'+suffix);
    aim('LowerLeg'+suffix,'Foot'+suffix,0,-.49,-.125);
    const shin=bone('LowerLeg'+suffix),rotation=shin.getWorldQuaternion(new Quaternion());
    aim('UpperLeg'+suffix,'LowerLeg'+suffix,sign*.26,-.22,.27);
    shin.quaternion.copy(shin.parent.getWorldQuaternion(new Quaternion()).invert().multiply(rotation));
    foot.position.copy(foot.parent.worldToLocal(model.localToWorld(point(bone('LowerLeg'+suffix)).add(new Vector3(0,-.49,-.125)))));
    aim('UpperArm'+suffix,'LowerArm'+suffix,sign*.07,-.17,.05);
    aim('LowerArm'+suffix,'Wrist'+suffix,-sign*.1,-.06,.21);
  }
}

export function riderlessHorse(root,frame,material,stride=2.4){
  const horse=mountedHero(root,null,material,frame.spec,stride);
  let lowered=0,release=0,started=0;
  return (gait,phase,action,age,timeMs,reduced)=>{
    const grazing=action==='graze';
    if(grazing){release=0;started=timeMs;}
    else if(lowered&&!release){release=lowered;started=timeMs;}
    const progress=reduced?1:Math.min(1,grazing?age/.85:Math.max(0,timeMs-started)/380);
    const ease=progress*progress*(3-2*progress);
    lowered=grazing?ease*(.98+.02*Math.cos(age*4)):release*(1-ease);
    frame.spec=horse.pose(gait,phase,0,lowered);
    return progress<1&&(grazing||lowered>0);
  };
}

export function mountedHero(root,model,material,spec,actorStride){
  const {mesh,body,neck,poll,tail,legs,reins}=horseMesh(material),origin=model?.position.clone();
  const torso=model?.getObjectByName('Torso'),upright=torso?.quaternion.clone();
  if(!model)for(const rein of reins)rein.position.y=1.4;
  root.add(mesh);
  mesh.visible=false;
  const rest=[];
  model?.traverse(node=>{if(node.isBone)rest.push({node,position:node.position.clone(),rotation:node.quaternion.clone()});});
  const mountedSpec={...spec,width:spec.width/.62,height:spec.height/.62,anchorY:.76};
  const cycleDistance=actorStride*32*Math.SQRT2*2.6/spec.height;
  return {
    restore(){
      mesh.visible=false;root.scale.setScalar(1);model?.position.copy(origin);
      for(const {node,position,rotation} of rest){node.position.copy(position);node.quaternion.copy(rotation);}
      return spec;
    },
    pose(gait,phase,depth=0,graze=0){
      if(model&&!mesh.visible)seat(model);
      mesh.visible=true;root.scale.setScalar(.62);
      mountedSpec.anchorY=.76+.06*depth;
      const angle=phase*Math.PI*2,run=gait==='run',moving=run||gait==='walk',swim=gait==='swim';
      const leap=gait==='jump'||gait==='vault'||gait==='hang'||gait==='climb-ledge';
      const progress=gait==='hang'?.5:gait==='climb-ledge'?.5+phase*.5:phase;
      const arc=Math.sin(progress*Math.PI),tuck=leap?arc:0;
      const slope=gait==='climb-up'?-1:gait==='climb-down'?1:0;
      const pitch=leap?-.26*Math.sin(progress*Math.PI*2):swim?-.07+.025*Math.sin(angle):slope*.17*arc;
      const rise=moving?(run?.056:.021)*(1-Math.cos(2*angle)):gait==='roll'?-.14*arc:0;
      mesh.rotation.x=pitch;mesh.position.set(0,1.22-1.02*Math.cos(pitch),-1.02*Math.sin(pitch));body.position.y=rise;
      neck.rotation.x=moving?(run?.095:.06)*Math.sin(angle+.4):swim?-.19+.055*Math.sin(angle+.4):.22*tuck+.12*slope*arc;
      neck.rotation.x+=1.93*graze;poll.rotation.x=-1.22*graze;
      const nod=neck.rotation.x,tilt=nod+poll.rotation.x;
      const drop=neck.position.y-reins[0].position.y+.6*Math.cos(nod)-.4*Math.sin(nod)-.21*Math.cos(tilt)-.28*Math.sin(tilt);
      const reach=.19+.6*Math.sin(nod)+.4*Math.cos(nod)-.21*Math.sin(tilt)+.28*Math.cos(tilt);
      for(const rein of reins){
        rein.rotation.x=Math.atan2(reach,drop);rein.scale.y=Math.hypot(reach,drop);
      }
      torso?.quaternion.copy(upright);
      torso?.rotateX(moving?(run?.13:.035)+.035*Math.sin(angle*2):swim?.12+.03*Math.sin(angle):.44*tuck+.32*(gait==='roll'?arc:0)-pitch*.55);
      tail.rotation.x=moving?.25+.14*Math.sin(angle):swim?1.08+.09*Math.sin(angle):.5*tuck;
      tail.scale.y=swim?.71:1-.11*tuck;
      tail.rotation.z=swim?.28*Math.cos(angle):.12*Math.cos(angle);
      for(const {upper,lower,hoof,front,side} of legs){
        let {travel,lift}=horseStep(moving?gait:'idle',phase,front,side,cycleDistance*(run?1.4:1));
        if(leap){
          const lead=Math.cos(progress*Math.PI);
          travel=tuck*((front?-.12:-.22)-.53*lead+side*.08);
          lift=tuck*((front?.54:.39)+(front?.24:-.26)*lead);
        }else if(swim){
          const stroke=angle+(front?0:Math.PI)+side*Math.PI/2;
          travel=(front?.14:-.2)+.36*Math.sin(stroke);lift=.32+.17*Math.cos(stroke);
        }else if(slope||gait==='roll'){
          travel=arc*(front?1:-1)*.23;lift=arc*(front?slope<0:slope>0)*.25;
        }
        const reach=.95+rise-lift,bend=(front?1:-1)*(.055+lift*.62);
        upper.position.y=1.02+rise;
        upper.rotation.x=-Math.atan2(travel*.5+bend,reach*.5);
        upper.scale.y=Math.hypot(travel*.5+bend,reach*.5)/.5;
        lower.position.set(upper.position.x,upper.position.y-reach*.5,upper.position.z+travel*.5+bend);
        lower.rotation.x=-Math.atan2(travel*.5-bend,reach*.5);
        lower.scale.y=Math.hypot(travel*.5-bend,reach*.5)/.52;
        hoof.position.set(upper.position.x,.07+lift,upper.position.z+travel);
      }
      model?.position.set(0,.78+rise+.11*Math.sin(pitch),-.11+.43*Math.sin(pitch));return mountedSpec;
    }
  };
}
