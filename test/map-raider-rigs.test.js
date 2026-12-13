import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Group,Matrix4,Vector3} from 'three';
import {villageRigs,villagePoseAge} from '../src/map-village-rigs.js';

const create=villageRigs();
for(const npc of [{species:'adult',design:'highwayman'},{species:'adult',design:'brigands'},{species:'wolf'}]){
  test(`${npc.design??npc.species} stays grounded inside the rotating atlas cell`,()=>{
    const root=new Group(),frame={},pose=create(root,{npc},frame),[mesh]=root.children;
    assert.equal(root.children.length,1);
    assert.ok(mesh.isInstancedMesh&&mesh.count<=34&&!Array.isArray(mesh.material));
    assert.equal(frame.spec.height,frame.spec.width*1.375);
    const point=new Vector3(),matrix=new Matrix4(),vertices=mesh.geometry.attributes.position;
    const sample=(gait,phase,action)=>{
      pose(gait,phase,action,villagePoseAge(action,.4));
      return mesh.instanceMatrix.array.slice();
    };
    const idle=sample('idle',0,'idle');
    for(const action of ['idle','sneak','alert','haul','rest']){
      if(action!=='idle')assert.notDeepEqual(sample('idle',0,action),idle);
      for(const gait of ['idle','walk','run']){
        if(gait!=='idle')assert.notDeepEqual(sample(gait,.25,action),sample(gait,.75,action));
        for(let tick=0;tick<(gait==='idle'?1:24);tick++){
          pose(gait,tick/24,action,villagePoseAge(action,tick/24));
          let floor=Infinity,radius=0,top=0,bottom=0;
          for(let index=0;index<mesh.count;index++){
            mesh.getMatrixAt(index,matrix);
            for(let vertex=0;vertex<vertices.count;vertex++){
              point.fromBufferAttribute(vertices,vertex).applyMatrix4(matrix);
              const reach=Math.hypot(point.x,point.z),vertical=(point.y-.9)*Math.sqrt(.75);
              radius=Math.max(radius,reach);floor=Math.min(floor,point.y);
              top=Math.max(top,vertical+reach*.5);bottom=Math.min(bottom,vertical-reach*.5);
            }
          }
          assert.ok(Math.abs(floor)<.01&&radius<1.3/1.375&&top<1.3&&bottom> -1.3,
            `${gait} ${action} ${tick}: ${floor}, ${radius}, ${top}, ${bottom}`);
        }
      }
      assert.deepEqual(sample('idle',0,'idle'),idle);
    }
    assert.notDeepEqual(sample('walk',.125,'idle'),sample('run',.125,'idle'));
  });
}

test('unrelated adults fall through and the alert scan settles',()=>{
  assert.equal(create(new Group(),{npc:{species:'adult'}},{}),undefined);
  assert.equal(villagePoseAge('alert',3),.8);
});
