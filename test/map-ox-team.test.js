import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,MeshStandardMaterial,Vector3} from 'three';
import {advanceWagon,oxTeam} from '../src/map-ox-team.js';

const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-7,`${actual} != ${expected}`);
function rig(){
  const root=new Group(),pose=oxTeam(root,{width:144,height:176},new MeshStandardMaterial());
  const [mesh]=root.children;
  assert.equal(root.children.length,1);
  const bones=name=>mesh.skeleton.bones.filter(bone=>bone.name===name);
  return {pose,mesh,bones};
}

test('trailer follows the hitch, accumulates wheel travel and ignores detached movement',()=>{
  const wagon={roll:0,differential:0},actor={x:0,y:0,facing:0};
  const step=state=>advanceWagon(wagon,actor,state??{},.25);
  step();actor.x=.4;step();close(wagon.roll,1.6);
  actor.facing=.7;close(step(),.7);close(wagon.roll,1.6);
  actor.y=.2;step();assert.ok(wagon.facing>0&&wagon.facing<actor.facing);
  close(wagon.differential,wagon.facing*.604/.25);
  const {roll}=wagon;
  step({cartDetached:true});actor.x+=.4;step();close(wagon.roll,roll);
  actor.x+=4;step();close(wagon.roll,roll);
});

test('parked wagon centers its axle, supports individual logs and excludes the plowing team',()=>{
  const {pose,mesh,bones}=rig(),actor={x:1,y:2,facing:1};
  pose('idle',0,'plow',actor,{action:'plow',cartDetached:true},0,false);
  const end=mesh.geometry.drawRange.count;
  assert.equal(bones('plow')[0].scale.x,1);
  for(let count=0;count<=5;count++){
    pose('idle',0,'logs',actor,{cartOnly:true,cartFacing:0,logCount:count},100,false);
    assert.equal(mesh.geometry.drawRange.start,end);
    assert.equal(bones('log').filter(log=>log.scale.x).length,count);
    const cart=bones('cart')[0];cart.updateMatrix();
    const center=new Vector3().addVectors(...bones('wheel').map(wheel=>wheel.position)).multiplyScalar(.5).applyMatrix4(cart.matrix);
    close(center.x,0);close(center.z,0);
  }
});

test('shadows follow both oxen and stay at the axle when parked',()=>{
  const frame={width:144,height:176},actor={x:1,y:1,facing:0};
  const pose=oxTeam(new Group(),frame,new MeshStandardMaterial());
  pose('idle',0,'idle',actor,{},0,false);
  const [left,right,axle]=frame.contacts;
  assert.ok(left.x>right.x&&left.y<right.y);
  close(axle.x,-32*1.06);
  pose('idle',0,'idle',actor,{cartDetached:true},100,false);
  assert.equal(frame.contacts.length,2);
  pose('idle',0,'idle',actor,{cartOnly:true},200,false);
  assert.equal(frame.contacts.length,1);
  close(frame.contacts[0].x,0);close(frame.contacts[0].y,0);
});

test('hooves hold stance in world space and settle without resetting wheel rotation',()=>{
  const {pose,bones}=rig(),actor={x:0,y:0,facing:0},hoof=bones('hoof')[0];
  pose('walk',.01,'logs',actor,{},0,false);
  const contact=hoof.position.z;
  actor.x=.058;pose('walk',.05,'logs',actor,{},40,false);
  close(hoof.position.z+actor.x,contact);close(hoof.position.y,0);
  const wheel=bones('wheel')[0],angle=wheel.rotation.x;
  assert.ok(angle>0);
  assert.equal(pose('idle',0,'logs',actor,{},50,false),true);
  assert.equal(pose('idle',0,'logs',actor,{},250,false),false);
  close(wheel.rotation.x,angle);
  for(const foot of bones('hoof'))close(foot.position.length(),0);
});
