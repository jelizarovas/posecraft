import test from 'node:test';
import assert from 'node:assert/strict';
import {millbrook} from '../examples/millbrook.js';

test('stores count delivered loads and new batches once across reopen and dawn',()=>{
  const village=millbrook(),today={day:1,brewingOutput:2,hungLaundry:3};
  village.sync(today);village.deliver({gold:8});
  for(let trip=0;trip<5;trip++)village.deliver({wood:2});
  const resumed=millbrook(JSON.parse(JSON.stringify(village.snapshot())));
  resumed.sync(today);
  assert.deepEqual(resumed.stocks,{wood:3,grain:1,beer:2,laundry:3});
  resumed.sync({...today,day:2,hungLaundry:0});
  assert.deepEqual(resumed.stocks,{wood:2,grain:0,beer:1,laundry:0});
});

test('only distinct family memories reveal the inscription',()=>{
  const village=millbrook();
  for(const family of ['mill','wood','brook','brook','unknown'])village.listen(family);
  const resumed=millbrook(village.snapshot());
  assert.equal(resumed.memorial()[0],'3 of 4 accounts');
  resumed.listen('meadow');
  assert.match(resumed.memorial().at(-1),/Not one life lost/);
});
