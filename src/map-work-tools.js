import {BoxGeometry,Color,MathUtils,CylinderGeometry,Float32BufferAttribute,IcosahedronGeometry,Mesh,Quaternion,Vector3} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export function workTool(state){
  const item=state?.carrying||state?.tool;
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
  if(kind==='hoe'){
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
      leftGripping=!waving;
      const tool=mesh(kind);
      if(kind==='wheelbarrow'){
        const wheel=mesh('wheel');wheel.position.set(0,.155,.72);wheel.rotation.x=phase*Math.PI*4;
        left.place(root.localToWorld(target.set(.206,.99,.2)),root);
        right.place(root.localToWorld(target.set(-.206,.99,.2)),root);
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
