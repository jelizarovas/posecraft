import test from 'node:test';
import assert from 'node:assert/strict';
import {Group} from 'three';
import {villageRigs} from '../src/map-village-rigs.js';
import {withYoungLivestock} from '../src/map-young-livestock.js';

test('young stages use one shared instanced draw each and restore adult poses',()=>{
  const create=withYoungLivestock(villageRigs()),geometries=new Set(),palettes=new Set();
  for(const species of ['cow','sheep','chicken']){
    const root=new Group(),frame={spec:{anchorY:.8}};
    const pose=create(root,{npc:{species}},frame,false),original=frame.spec;
    const adult=root.children[0];
    pose('idle',0,'idle',0,null,true);
    assert.ok(frame.spec.width<original.width);
    assert.equal(frame.spec.anchorY,original.anchorY);
    const visible=[];
    root.traverseVisible(part=>{if(part.isMesh)visible.push(part);});
    assert.equal(visible.length,1);
    const [mesh]=visible;
    assert.ok(mesh.isInstancedMesh);assert.equal(adult.visible,false);
    geometries.add(mesh.geometry);palettes.add(mesh.instanceColor.array.join());
    const neutral=mesh.instanceMatrix.array.slice();
    for(const action of ['walk','graze','look']){
      const samples=new Set();
      for(let tick=0;tick<48;tick++){
        pose(action==='walk'?'walk':'idle',tick/48,action,tick/24,null,true);
        assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
        samples.add(mesh.instanceMatrix.array.join());
      }
      assert.ok(samples.size>8);
    }
    pose('idle',0,'idle',0,null,true);
    assert.deepEqual(mesh.instanceMatrix.array,neutral);
    pose('idle',0,'idle',0,null,false);
    assert.equal(frame.spec,original);assert.equal(adult.visible,true);assert.equal(mesh.visible,false);
    pose('walk',.3,'idle',0,null,true);
    assert.equal(root.children.at(-1),mesh);assert.ok(mesh.visible);
  }
  assert.equal(geometries.size,1);assert.equal(palettes.size,3);
});
