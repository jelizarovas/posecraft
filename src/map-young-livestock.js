import {Color,Group,IcosahedronGeometry,InstancedMesh,MeshStandardMaterial} from 'three';

const widths={cow:69,sheep:47,chicken:26};
const feeding=new Set(['eat','graze','drink','peck','hay']);
const alert=new Set(['look','social','react','intimidate']);

export function withYoungLivestock(createAdult){
  let geometry,material;
  return (root,definition,frame,editable)=>{
    const species=definition.npc?.species,first=root.children.length;
    const adult=createAdult(root,definition,frame,editable);
    if(!adult||!Object.hasOwn(widths,species))return adult;
    const adults=root.children.slice(first),original=frame.spec,width=widths[species];
    const small={...original,width,height:width*1.375};
    let juvenile;
    return (gait,phase,action,age,offset,young=false)=>{
      if(young&&!juvenile){
        geometry??=new IcosahedronGeometry(1,1);
        material??=new MeshStandardMaterial({flatShading:true,roughness:.9});
        juvenile=createYoung(root,species,geometry,material);
      }
      if(juvenile&&juvenile.mesh.visible!==young){
        juvenile.mesh.visible=young;
        for(const part of adults)part.visible=!young;
        frame.spec=young?small:original;
      }
      if(!young)return adult(gait,phase,action,age,offset);
      juvenile.pose(gait,phase,action,age);
    };
  };
}

function createYoung(root,species,geometry,material){
  const chick=species==='chicken',calf=species==='cow';
  const body=new Group(),parts=[],colors=[],legs=[],ears=[];
  function joint(parent,side,up,forward){
    const node=new Group();node.position.set(side,up,forward);parent.add(node);return node;
  }
  function shape(parent,color,side,up,forward,wide,tall,long,pitch=0){
    const part=joint(parent,side,up,forward);
    part.scale.set(wide,tall,long);part.rotation.x=pitch;
    parts.push(part);colors.push(new Color(color));return part;
  }
  const cream=0xfff2d9,ginger=0xbb6134,dark=0x35252b,gold=0xffcf40;
  const height=chick?.73:calf?.86:.71;
  const head=joint(body,0,height,chick?.23:.35),tail=joint(body,0,height-.04,chick?-.29:-.41);
  if(chick){
    shape(body,gold,0,.5,-.04,.35,.34,.39);
    shape(body,0xffed96,0,.44,.12,.3,.26,.26);
    shape(head,0xffdf55,0,.11,.055,.32,.31,.32);
    shape(head,0xf28019,0,.05,.375,.12,.067,.135);
    shape(head,gold,0,.39,-.04,.08,.105,.1,-.5);
    shape(tail,gold,0,0,-.07,.15,.09,.16,.55);
  }else if(calf){
    shape(body,ginger,0,.72,-.035,.286,.285,.51);
    shape(body,cream,0,.725,-.14,.306,.305,.235);
    shape(body,ginger,0,.8,.325,.205,.21,.28,-.48);
    shape(head,ginger,0,.084,.147,.252,.274,.269);
    shape(head,cream,0,.13,.342,.084,.224,.102,.12);
    shape(head,0xeea18a,0,-.08,.369,.207,.124,.144);
    shape(tail,ginger,0,-.15,-.09,.029,.196,.035,.4);
    shape(tail,dark,0,-.339,-.166,.047,.082,.051,.4);
  }else{
    shape(body,cream,0,.615,-.045,.32,.305,.449);
    for(const offset of [-.28,0,.24])shape(body,0xfffdf3,0,.735,offset,.307,.227,.218);
    shape(head,0xd2a17e,0,.032,.164,.223,.239,.233);
    shape(head,cream,0,-.063,.316,.162,.122,.118);
    shape(head,0x925950,0,-.059,.421,.065,.043,.035);
    shape(head,0xfffdf3,0,.21,.155,.232,.146,.209);
    shape(tail,cream,0,.02,-.075,.126,.124,.14);
  }
  const hip=chick?.315:calf?.61:.48;
  for(const side of [-1,1]){
    if(chick)ears.push(shape(body,0xf5ae27,side*.3,.527,-.076,.088,.144,.207,-.32));
    else{
      const ear=joint(head,side*.185,.151,.1);ears.push(ear);
      shape(ear,calf?ginger:cream,side*.115,0,0,.187,.082,.084);
      shape(ear,0xe89182,side*.135,0,.04,.129,.049,.055);
    }
    shape(head,dark,side*(chick?.226:.166),chick?.14:.084,chick?.272:calf?.334:.302,.043,.052,.041);
    if(calf)shape(head,0x693f38,side*.087,-.056,.493,.031,.022,.024);
    for(const end of chick?[0]:[-1,1]){
      const leg=joint(body,side*(chick?.126:.163),hip,end*(calf?.307:.253)-.039);
      const radius=chick?.037:.057;
      shape(leg,chick?0xf69220:calf?cream:0xb58162,0,-hip*.45,0,radius,hip*.56,radius);
      shape(leg,chick?0xf69220:dark,0,.055-hip,.034,.076,.055,chick?.124:.088);
      legs.push({leg,sign:end<0?-side:side});
    }
  }
  const mesh=new InstancedMesh(geometry,material,parts.length);
  mesh.visible=false;mesh.frustumCulled=false;root.add(mesh);
  colors.forEach((color,index)=>mesh.setColorAt(index,color));
  function pose(gait,phase,action,age){
    const moving=gait!=='idle',cycle=phase*Math.PI*(chick?6:4);
    const step=moving?Math.sin(cycle):0,look=alert.has(action);
    const dip=!moving&&feeding.has(action)?Math.min(1,age*3)*(.84+.16*Math.sin(age*(chick?14:calf?4:6))):0;
    body.position.y=Math.abs(step)*(chick?.039:calf?.023:.066);
    head.position.y=height-dip*(chick?.404:calf?.414:.308);
    head.rotation.x=dip*(chick?1.06:.86)+step*(chick?.19:.062)-(look?.22:0);
    head.rotation.y=look?.49*Math.sin(age*(chick?6:3)):0;
    tail.rotation.z=step*.41+(look?.6*Math.sin(age*9):0);
    for(const ear of ears)ear.rotation.z=Math.sign(ear.position.x)*((chick?0:calf?.21:-.32)+step*.16+(look?.24:0));
    for(const {leg,sign} of legs){
      leg.rotation.x=sign*step*(chick?.75:calf?.38:.54);
      const lift=moving?Math.max(0,sign*Math.cos(cycle))*.077:0;
      leg.position.y=(hip-.055)*Math.cos(leg.rotation.x)+.055+.034*Math.sin(leg.rotation.x)+lift-body.position.y;
    }
    body.updateMatrixWorld();
    for(let index=0;index<parts.length;index++)mesh.setMatrixAt(index,parts[index].matrixWorld);
    mesh.instanceMatrix.needsUpdate=true;
  }
  return {mesh,pose};
}
