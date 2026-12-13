import {BoxGeometry,Color,MathUtils,CylinderGeometry,Float32BufferAttribute,IcosahedronGeometry,Mesh,Quaternion,Vector3} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export function pastureTool(action){
  if(action==='water-pasture')return 'bucket';
  if(action==='feed-pasture')return 'seed';
  if(action==='gather-eggs')return 'eggs';
  return null;
}

export function workTool(state){
  const item=state?.carrying||state?.tool;
  const pasture=pastureTool(state?.action);
  if(pasture)return pasture;
  if(state?.action==='chop')return 'axe';
  if(state?.action==='plow')return 'plow';
  if(item==='bucket'||item==='seed'||item==='eggs')return item;
  if(item==='logs'||item==='harvest')return item;
  if(item==='wheelbarrow'||state?.action==='harvest')return 'wheelbarrow';
  if(item==='hoe'||item==='farmhoe'||state?.action==='hoe'||state?.action==='till')return 'hoe';
  return null;
}

function geometryFor(kind){
  const parts=[],wood=0xa76532,rim=0xe2aa5b,iron=0x38414a;
  function add(geometry,color,side,up,forward){
    const part=geometry.index?geometry.toNonIndexed():geometry;
    const tint=new Color(color),colors=new Float32Array(part.attributes.position.count*3);
    for(let index=0;index<colors.length;index+=3)tint.toArray(colors,index);
    part.setAttribute('color',new Float32BufferAttribute(colors,3));
    parts.push(part.translate(side,up,forward));
  }
  if(kind==='bucket'||kind==='eggs'){
    const bucket=kind==='bucket',radius=bucket?.165:.21,depth=bucket?.25:.14;
    add(new CylinderGeometry(radius,radius*.76,depth,10),bucket?wood:0xc07b34,0,-.16-depth/2,0);
    add(new CylinderGeometry(radius+.012,radius+.012,.036,10),bucket?iron:rim,0,-.17,0);
    add(new CylinderGeometry(radius*.84,radius*.84,.028,10),bucket?iron:wood,0,-.14-depth,0);
    for(const side of [-1,1])add(new BoxGeometry(.026,.19,.026).rotateZ(side*.47),bucket?iron:wood,side*(radius-.04),-.08,0);
    add(new BoxGeometry(2*radius-.14,.034,.036),wood,0,0,0);
    if(bucket)add(new CylinderGeometry(.15,.15,.014,10),0x55d5ff,0,-.15,0);
    else for(const [side,forward] of [[-.09,.055],[.052,.087],[.096,-.048],[-.04,-.08]])
      add(new IcosahedronGeometry(.068,0).scale(1,1.35,1),0xfff6db,side,-.13,forward);
  }else if(kind==='seed'){
    add(new BoxGeometry(.052,.052,.32),wood,0,0,.06);
    add(new BoxGeometry(.26,.075,.28),0x844720,0,0,.265);
    for(const side of [-1,1])add(new BoxGeometry(.032,.1,.28),rim,side*.124,.045,.265);
    add(new IcosahedronGeometry(.13,1).scale(.89,.55,1),0xffc337,0,.05,.265);
  }else if(kind==='grain'){
    for(let index=0;index<9;index++)add(new IcosahedronGeometry(.024,0),index%2?0xffdf69:0xffb52d,(index-4)*.055,.073*Math.sin(index*4),.083*Math.cos(index*2));
  }else if(kind==='water'){
    add(new CylinderGeometry(.028,.048,1,6),0x55d5ff,0,-.5,0);
    add(new CylinderGeometry(.012,.017,.82,5),0xc4f6ff,.03,-.41,.01);
  }else if(kind==='logs'){
    add(new CylinderGeometry(.126,.14,1.18,10).rotateZ(Math.PI/2),0x764021,0,0,0);
    for(const side of [-1,1]){
      add(new CylinderGeometry(.112,.112,.014,10).rotateZ(Math.PI/2),rim,side*.59,0,0);
      add(new CylinderGeometry(.062,.062,.02,9).rotateZ(Math.PI/2),wood,side*.59,.008,0);
    }
  }else if(kind==='harvest'){
    add(new IcosahedronGeometry(.24,1).scale(1,1.13,.83),0xc89147,0,0,0);
    add(new CylinderGeometry(.105,.06,.11,8),0xeec577,0,.26,0);
    add(new CylinderGeometry(.088,.088,.04,8),0x654322,0,.216,0);
  }else if(kind==='wash'||kind==='hang-laundry'){
    add(new BoxGeometry(.42,.32,.023),0xfff4da,0,-.14,0);
    add(new BoxGeometry(.424,.034,.026),0x418fb3,0,-.248,0);
    add(new BoxGeometry(.424,.017,.026),0x418fb3,0,-.205,0);
  }else if(kind==='axe'){
    add(new CylinderGeometry(.023,.029,.82,8),wood,0,-.3,0);
    add(new BoxGeometry(.095,.14,.23),iron,0,-.65,.035);
    add(new BoxGeometry(.065,.205,.055),0xb5c3c9,0,-.65,.16);
  }else if(kind==='hoe'){
    add(new CylinderGeometry(.022,.026,1.38,8),wood,0,-.49,0);
    add(new CylinderGeometry(.034,.034,.1,8),iron,0,-1.12,0);
    add(new BoxGeometry(.21,.038,.145).rotateX(-.35),0x687583,0,-1.17,.047);
  }else if(kind==='wheel'){
    for(const [radius,depth,color] of [[.155,.084,iron],[.117,.09,wood],[.044,.16,rim]])
      add(new CylinderGeometry(radius,radius,depth,12).rotateZ(Math.PI/2),color,0,0,0);
    add(new BoxGeometry(.034,.215,.094),rim,0,0,0);
  }else{
    for(const side of [-1,1]){
      add(new BoxGeometry(.045,.05,.87).rotateX(.87),wood,side*.206,.694,.45);
      add(new BoxGeometry(.035,.24,.49).rotateZ(-side*.22),wood,side*.217,.51,.585);
      add(new BoxGeometry(.052,.04,.53),rim,side*.24,.636,.585);
      add(new BoxGeometry(.034,.31,.044),iron,side*.105,.282,.72);
      add(new BoxGeometry(.46,.23,.035),0x81411e,0,.51,.585+side*.23);
      for(let row=0;row<3;row++)add(new IcosahedronGeometry(.095,0),row===1?0xe4ad39:0xbd5422,side*.093,.616,.445+row*.14);
    }
    add(new BoxGeometry(.45,.055,.48),wood,0,.39,.585);
  }
  return mergeGeometries(parts);
}

function grip(model,side){
  const suffix=side===1?'L':'R',upper=model.getObjectByName('UpperArm'+suffix),lower=model.getObjectByName('LowerArm'+suffix),wrist=model.getObjectByName('Wrist'+suffix);
  const rotations=[upper,lower,wrist].map(node=>({node,saved:node.quaternion.clone()}));
  const start=new Vector3(),axis=new Vector3(),pole=new Vector3(),elbow=new Vector3(),direction=new Vector3(),rotation=new Quaternion();
  function aim(node,child,from,to){
    node.getWorldQuaternion(rotation).invert();
    direction.subVectors(to,from).applyQuaternion(rotation).normalize();
    node.quaternion.multiply(rotation.setFromUnitVectors(axis.copy(child.position).normalize(),direction));
  }
  return {
    restore(){for(const {node,saved} of rotations)node.quaternion.copy(saved);},
    place(target,root){
      for(const {node,saved} of rotations)saved.copy(node.quaternion);
      upper.getWorldPosition(start);
      const first=lower.getWorldPosition(elbow).distanceTo(start),second=wrist.getWorldPosition(direction).distanceTo(elbow)+.07;
      const distance=MathUtils.clamp(axis.subVectors(target,start).length(),Math.abs(first-second)+.001,first+second-.001);
      axis.normalize();
      const along=(first*first-second*second+distance*distance)/(2*distance);
      pole.set(side,-.7,-.6).applyQuaternion(root.quaternion);
      pole.addScaledVector(axis,-pole.dot(axis)).normalize();
      elbow.copy(start).addScaledVector(axis,along).addScaledVector(pole,Math.sqrt(Math.max(0,first*first-along*along)));
      aim(upper,lower,start,elbow);aim(lower,wrist,elbow,target);
      wrist.quaternion.identity();
    }
  };
}

export function workTools(root,model,material,cache){
  const left=grip(model,1),right=grip(model,-1),target=new Vector3(),shaft=new Vector3(),down=new Vector3(0,-1,0);
  const meshes=new Map();
  let leftGripping=false;
  function mesh(kind){
    if(!cache.has(kind))cache.set(kind,geometryFor(kind));
    if(!meshes.has(kind)){
      const part=new Mesh(cache.get(kind),material);root.add(part);meshes.set(kind,part);
    }
    const part=meshes.get(kind);part.visible=true;return part;
  }
  return {
    restore(){if(leftGripping)left.restore();right.restore();for(const part of meshes.values())part.visible=false;},
    pose(kind,age,phase,working,waving){
      leftGripping=!waving||kind==='plow'||kind==='logs'||kind==='harvest';
      if(kind==='plow'){
        left.place(root.localToWorld(target.set(.22,.99,.39)),root);
        right.place(root.localToWorld(target.set(-.22,.99,.39)),root);
        return;
      }
      const tool=mesh(kind);
      if(kind==='bucket'||kind==='seed'||kind==='eggs'){
        const beat=working?age%1.6:0;
        const lift=MathUtils.smoothstep(beat,0,.48)-MathUtils.smoothstep(beat,1.08,1.6);
        const swing=.035*Math.sin(phase*Math.PI*2);
        leftGripping=kind==='eggs'||kind==='bucket';
        if(kind==='bucket'){
          const tip=MathUtils.smoothstep(beat,.29,.65)-MathUtils.smoothstep(beat,.96,1.31);
          tool.position.set(-.17+.09*lift,1.13+.21*lift,.33+swing+.17*lift);
          tool.rotation.x=1.22*tip;
          left.place(tool.localToWorld(target.set(.14,-.17,-.04)),root);
          if(tip>.68){
            const stream=mesh('water');
            stream.position.set(0,-.16,.165).applyQuaternion(tool.quaternion).add(tool.position);
            stream.rotation.x=-.31;stream.scale.y=.68*MathUtils.smoothstep(tip,.68,1);
          }
        }else if(kind==='seed'){
          const cast=MathUtils.smoothstep(beat,.35,.73)-MathUtils.smoothstep(beat,.9,1.48);
          tool.position.set(-.32+.26*cast,1.03+.17*lift,.21+swing+.24*cast);
          tool.rotation.set(.69*cast-.22*lift,-.5*lift+.72*cast,0);
          if(beat>.65&&beat<1.19){
            const flight=(beat-.65)/.54,grain=mesh('grain');
            grain.position.set(.02+.15*flight,1.05-.74*flight*flight,.8+.29*flight);
            grain.scale.set(.22+flight,1,1);
          }
        }else{
          const pick=MathUtils.smoothstep(beat,0,.55)-MathUtils.smoothstep(beat,.55,1.02);
          const gather=lift-pick;
          tool.position.set(-.34+.21*gather,1.02+.21*gather,.22+swing+.17*gather);
          left.place(root.localToWorld(target.set(.32-.37*gather,1+.16*gather-.12*pick,.21+.26*gather+.26*pick)),root);
        }
        right.place(tool.localToWorld(target.set(0,0,0)),root);
      }else if(kind==='logs'||kind==='harvest'){
        const reach=working?MathUtils.smoothstep(age,0,.62):0;
        tool.position.set(0,1.04+.19*reach,.34+.17*reach);
        const span=kind==='logs'?.29:.186;
        left.place(tool.localToWorld(target.set(span,-.09,.045)),root);
        right.place(tool.localToWorld(target.set(-span,-.09,.045)),root);
      }else if(kind==='wash'||kind==='hang-laundry'){
        const washing=kind==='wash',beat=.5-.5*Math.cos(age*(washing?5.8:2.5));
        tool.position.set(0,washing?1.17-.155*beat:1.19+.56*beat,washing?.345+.094*beat:.36);
        tool.rotation.x=washing?-.42-.49*beat:0;
        left.place(root.localToWorld(target.copy(tool.position).setX(.182)),root);
        right.place(root.localToWorld(target.copy(tool.position).setX(-.182)),root);
      }else if(kind==='wheelbarrow'){
        const wheel=mesh('wheel');wheel.position.set(0,.155,.72);wheel.rotation.x=phase*Math.PI*4;
        left.place(root.localToWorld(target.set(.206,.99,.2)),root);
        right.place(root.localToWorld(target.set(-.206,.99,.2)),root);
      }else if(kind==='axe'){
        const beat=working?age%1:0,windup=MathUtils.smoothstep(beat,0,.52)-MathUtils.smoothstep(beat,.52,.73);
        tool.position.set(-.16,1.02+.36*windup,.34-.22*windup);
        tool.rotation.x=-.94-1.65*windup;
        right.place(tool.localToWorld(target.set(0,0,0)),root);
        left.place(tool.localToWorld(target.set(0,-.2,0)),root);
      }else{
        const lift=working?Math.pow(.5+.5*Math.cos(age*Math.PI*2),2):.64;
        tool.position.set(-.124,1.09+.205*lift,.245);
        shaft.set(.35,-.92+.24*lift,.184+.185*lift).normalize();
        tool.quaternion.setFromUnitVectors(down,shaft);
        right.place(tool.localToWorld(target.set(0,0,0)),root);
        if(leftGripping)left.place(tool.localToWorld(target.set(0,-.245,0)),root);
      }
    }
  };
}
