import {Bone,BoxGeometry,BufferGeometry,Color,CylinderGeometry,Float32BufferAttribute,IcosahedronGeometry,Quaternion,Skeleton,SkinnedMesh,TorusGeometry,Uint16BufferAttribute,Vector3} from 'three';

const timber=0xa56332,oak=0xd5954c,bark=0x623921,iron=0x393332,horn=0xffe3a0,hide=0x402722;
const turn=2*Math.PI,up=new Vector3(0,1,0);
const drawbar=1.06,track=.604;
const wrap=angle=>Math.atan2(Math.sin(angle),Math.cos(angle));
const smooth=value=>value*value*(3-2*value);

export function advanceWagon(wagon,actor,state,radius){
  const {x,y,facing}=actor,dx=x-wagon.x,dy=y-wagon.y;
  const hitched=!state.cartOnly&&!state.cartDetached&&state.action!=='plow';
  const rolling=hitched&&wagon.hitched&&Math.hypot(dx,dy)<drawbar;
  const previous=wagon.facing;
  let heading=Number.isFinite(state.cartFacing)?state.cartFacing:facing;
  if(rolling&&!Number.isFinite(state.cartFacing)){
    const toward=Math.atan2(dy+drawbar*Math.sin(previous),dx+drawbar*Math.cos(previous));
    heading=facing+Math.max(-1.18,Math.min(1.18,wrap(toward-facing)));
  }
  if(rolling){
    const bend=wrap(heading-previous),middle=previous+bend/2;
    const distance=dx*Math.cos(middle)+dy*Math.sin(middle);
    wagon.roll=(wagon.roll+distance/radius)%turn;
    wagon.differential=(wagon.differential+track*bend/radius)%turn;
  }
  Object.assign(wagon,{x,y,facing:heading,hitched});
  return facing-heading;
}

export function oxTeam(root,frame,material,stride=1.45){
  const positions=[],colors=[],indices=[],weights=[],bones=[];
  function joint(parent,x=0,y=0,z=0){
    const bone=new Bone();bones.push(bone);bone.position.set(x,y,z);parent?.add(bone);return bone;
  }
  function part(bone,tint,shape,x,y,z){
    const color=new Color(tint),vertex=shape.attributes.position,index=bones.indexOf(bone);
    for(let corner=0;corner<(shape.index?.count??vertex.count);corner++){
      const point=shape.index?.getX(corner)??corner;
      positions.push(x+vertex.getX(point),y+vertex.getY(point),z+vertex.getZ(point));
      colors.push(color.r,color.g,color.b);indices.push(index,0,0,0);weights.push(1,0,0,0);
    }
    shape.dispose();
  }
  function lump(bone,tint,x,y,z,width,height,length,detail=0){
    part(bone,tint,new IcosahedronGeometry(1,detail).scale(width,height,length),x,y,z);
  }
  function beam(bone,tint,x,y,z,width,height,length){
    part(bone,tint,new BoxGeometry(width,height,length),x,y,z);
  }
  function rod(bone,tint,start,end,radius,tip=radius,sides=6){
    const from=new Vector3(...start),to=new Vector3(...end),axis=to.clone().sub(from);
    const shape=new CylinderGeometry(tip,radius,axis.length(),sides);
    shape.applyQuaternion(new Quaternion().setFromUnitVectors(up,axis.normalize()));
    part(bone,tint,shape,...from.lerp(to,.5).toArray());
  }
  const origin=joint(null),base=joint(origin),team=[],sides=[-1,1];
  for(const side of sides){
    const x=side*.39,coat=side<0?0x904422:0xc67b41,patch=side<0?0x622e21:0xffda99;
    const body=joint(base,x,.66,.83),head=joint(body,0,.09,.48),tail=joint(body,0,.1,-.49),legs=[];
    lump(body,coat,x,.63,.81,.31,.31,.62,1);
    lump(body,patch,x,.65,.49,.298,.302,.33,1);
    lump(body,coat,x,.72,1.12,.32,.34,.37,1);
    lump(head,patch,x,.72,1.49,.236,.275,.275,1);
    lump(head,coat,x,.64,1.59,.2,.22,.235,1);
    lump(head,0xe1a475,x,.54,1.73,.19,.119,.134,1);
    lump(head,horn,x,.79,1.69,.068,.143,.061);
    rod(tail,coat,[x,.77,.34],[x,.36,.19],.033,.019);
    lump(tail,hide,x,.32,.19,.052,.11,.045);
    for(const flank of sides){
      const lateral=x+flank*.17;
      lump(head,hide,x+flank*.241,.82,1.43,.12,.059,.068);
      lump(head,0x241917,lateral,.735,1.66,.037,.042,.035);
      lump(head,hide,x+flank*.077,.56,1.835,.029,.021,.018);
      const bend=[x+flank*.32,1.012,1.48];
      rod(head,horn,[x+flank*.12,.92,1.46],bend,.073,.044);
      rod(head,horn,bend,[x+flank*.355,1.146,1.55],.046,0);
      rod(base,hide,[x+flank*.243,1.035,1.29],[x+flank*.209,.535,1.31],.032);
      for(const front of sides){
        const z=.83+front*.34,leg=joint(base,lateral,.63,z),hoof=joint(base);
        hoof.name='hoof';
        lump(leg,coat,lateral,.48,z,.13,.246,.145,1);
        rod(leg,patch,[lateral,.38,z],[lateral,.077,z],.087,.058);
        beam(hoof,iron,lateral,.055,z+.016,.133,.11,.164);
        legs.push({leg,hoof,offset:(flank<0?.5:0)+(front>0?.25:0),cycle:1});
      }
    }
    team.push({body,head,tail,legs,delay:side<0?0:.12});
  }
  beam(base,oak,0,1.036,1.285,1.59,.098,.125);
  beam(base,timber,0,.997,1.285,.155,.205,.16);
  const harness=joint(base),cart=joint(origin),logs=[],harvest=joint(cart),plow=joint(base),wheels=[];
  rod(harness,timber,[0,.57,0],[0,.98,1.28],.061);
  lump(harness,iron,0,.57,0,.094,.084,.094);
  rod(plow,timber,[0,.34,-.74],[0,.57,0],.061);
  plow.name='plow';cart.name='cart';
  for(const side of sides)rod(plow,timber,[side*.11,.18,-.91],[side*.33,.88,-1.64],.047);
  beam(plow,timber,0,.26,-.85,.14,.17,.49);
  rod(plow,iron,[0,.28,-.97],[0,.055,-.77],.065,.236);
  const cartStart=positions.length/3;
  rod(cart,timber,[0,.34,-.74],[0,.57,0],.061);
  lump(cart,iron,0,.57,0,.075,.067,.075);
  const radius=stride/turn;
  beam(cart,bark,0,radius,-1.06,1.38,.1,.11);
  beam(cart,0x715139,0,.348,-1.06,1.03,.12,1.32);
  for(const side of sides){
    const x=side*track,wheel=joint(cart,x,radius,-1.06);wheels.push(wheel);
    part(wheel,iron,new TorusGeometry(radius-.029,.031,5,16).rotateY(Math.PI/2),x,radius,-1.06);
    for(let index=0;index<4;index++)part(wheel,oak,new BoxGeometry(.04,.043,2*radius-.04).rotateX(index*Math.PI/4),x,radius,-1.06);
    rod(wheel,iron,[x-.08,radius,-1.06],[x+.08,radius,-1.06],.071);
    for(const end of sides)beam(cart,bark,side*.495,.571,-1.06+end*.525,.074,.57,.072);
    beam(cart,0x866443,side*.532,.48,-1.06,.045,.129,1.36);
    beam(cart,0xa1815c,side*.532,.68,-1.06,.045,.129,1.36);
    wheel.name='wheel';
    for(const end of sides)lump(harvest,0xd5a044,side*.21,.61,-1.06+end*.31,.26,.267,.347,1);
  }
  for(const level of [0,1])for(let index=0;index<3-level;index++){
    const x=(index-1+level*.5)*.295,y=.558+.254*level,end=-1.84-.054*((index+level)%2);
    const log=joint(cart);log.name='log';logs.push(log);
    rod(log,index%2?timber:bark,[x,y,end],[x,y,-.262],.148,.139,9);
    rod(log,oak,[x,y,end-.006],[x,y,end-.002],.122,.122,9);
    rod(log,timber,[x,y,end-.009],[x,y,end-.007],.047);
    lump(harvest,0xe49b29,x,y+.237,-1.06,.19,.17,.192,1);
    lump(harvest,0x68813c,x,y+.391,-1.06,.086,.075,.12);
  }
  for(const z of [-1.51,-.61])beam(logs[4],hide,0,.953,z,.55,.036,.065);
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setAttribute('skinIndex',new Uint16BufferAttribute(indices,4));
  geometry.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
  geometry.computeVertexNormals();
  const mesh=new SkinnedMesh(geometry,material);mesh.add(origin);mesh.bind(new Skeleton(bones));mesh.frustumCulled=false;
  const scale=.432,pixels=32*Math.SQRT2*2.6/scale;
  mesh.scale.setScalar(scale);mesh.position.y=.57;root.add(mesh);
  frame.spec={width:pixels*frame.width/frame.height,height:pixels,anchorX:.5,anchorY:.5+.33*Math.sqrt(.75)/2.6};
  const wagon={roll:0,differential:0};
  const contacts=frame.contacts=[];
  function contact(index,heading,forward,side,width){
    const dx=forward*Math.cos(heading)-side*Math.sin(heading);
    const dy=forward*Math.sin(heading)+side*Math.cos(heading);
    const spot=contacts[index]??={};
    spot.x=32*(dx-dy);spot.y=16*(dx+dy);spot.width=width;
  }
  let lastPhase=0,stopTime=null,walking=false;
  return (gait,phase,load,actor,state={},timeMs,reduced)=>{
    const parked=state.cartOnly,plowing=load==='plow'&&!parked;
    const articulation=advanceWagon(wagon,actor,state,radius);
    const attached=!state.cartDetached&&!plowing;
    if(!parked){
      contact(0,actor.facing,.83,-.39,21);
      contact(1,actor.facing,.83,.39,21);
    }
    if(parked||attached)contact(parked?0:2,wagon.facing,parked?0:-drawbar,0,30);
    contacts.length=parked?1:attached?3:2;
    geometry.setDrawRange(parked?cartStart:0,parked||attached?Infinity:cartStart);
    cart.scale.setScalar(parked||attached?1:0);plow.scale.setScalar(plowing?1:0);
    harness.scale.setScalar(attached||plowing?1:0);
    cart.rotation.y=articulation;
    cart.position.set(parked?drawbar*Math.sin(articulation):0,0,parked?drawbar*Math.cos(articulation):0);
    const count=state.logCount??(load==='logs'?5:0);
    logs.forEach((log,index)=>log.scale.setScalar(index<count?1:0));
    harvest.scale.setScalar(load==='harvest'?1:0);
    for(const wheel of wheels)wheel.rotation.x=wagon.roll+Math.sign(wheel.position.x)*wagon.differential;
    if(parked)return false;
    const moving=gait!=='idle';
    if(moving)lastPhase=phase;
    else if(walking)stopTime=timeMs;
    walking=moving;
    const weight=moving?1:reduced||stopTime===null?0:1-smooth(Math.min(1,Math.max(0,(timeMs-stopTime)/190)));
    const direction=actor.facing-(actor.travelFacing??actor.facing);
    const sin=Math.sin(actor.facing),cos=Math.cos(actor.facing);
    for(const {body,head,tail,legs,delay} of team){
      const beat=lastPhase+delay,rock=weight*Math.sin(beat*turn);
      body.position.y=.66-weight*.024*Math.cos(beat*turn*2);
      body.rotation.z=.046*rock;
      head.rotation.x=weight*.078*Math.sin(beat*turn*2-.7);
      tail.rotation.z=.22*rock;
      for(const foot of legs){
        const {leg,hoof,offset}=foot,cycle=(beat+offset)%1,swing=Math.max(0,(cycle-.6)/.4);
        const travel=stride*(swing?.6*(smooth(swing)-.5):.3-cycle);
        const lift=weight*.138*Math.sin(swing*Math.PI)**2,reach=.553-lift;
        let lateral=travel*Math.sin(direction),forward=travel*Math.cos(direction);
        if(moving&&cycle>=foot.cycle&&foot.cycle<.6){
          const dx=foot.x-actor.x,dy=foot.y-actor.y;
          const across=dx*sin-dy*cos-leg.position.x,along=dx*cos+dy*sin-leg.position.z;
          foot.shiftX=Math.max(-.14,Math.min(.14,across-lateral));
          foot.shiftZ=Math.max(-.16,Math.min(.16,along-forward));
        }else if(moving&&cycle<foot.cycle){foot.shiftX=foot.shiftZ=0;}
        lateral=weight*(lateral+(foot.shiftX??0)*(1-smooth(swing)));
        forward=weight*(forward+(foot.shiftZ??0)*(1-smooth(swing)));
        foot.x=actor.x+(leg.position.z+forward)*cos+(leg.position.x+lateral)*sin;
        foot.y=actor.y+(leg.position.z+forward)*sin-(leg.position.x+lateral)*cos;
        foot.cycle=moving?cycle:1;
        hoof.position.set(lateral,lift,forward);
        leg.rotation.set(-Math.atan2(forward,reach),0,Math.atan2(lateral,Math.hypot(reach,forward)));
        leg.scale.y=Math.hypot(lateral,forward,reach)/.553;
      }
    }
    return !moving&&weight>0;
  };
}
