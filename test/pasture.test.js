import test from 'node:test';
import assert from 'node:assert/strict';
import {createPasture} from '../examples/pasture.js';
import {millbrook} from '../examples/millbrook.js';
import {createSettlementEconomy} from '../examples/settlement-economy.js';

function tend(pasture){
  for(let step=0;step<24;step++){
    const job=pasture.next();
    if(!job)return;
    assert.ok(pasture.complete(job));
  }
  assert.fail('Unbounded keeper loop');
}

test('loaded bucket, grain and egg basket resume exactly once',()=>{
  const stock={grain:1,meat:0};
  let pasture=createPasture(null,stock);
  for(const type of ['bucket','seed','eggs']){
    const fetch=pasture.next();
    assert.ok(pasture.complete(fetch));
    const delivery=pasture.next();
    assert.equal(delivery.carrying,type);
    pasture=createPasture(JSON.parse(JSON.stringify(pasture.snapshot())),stock);
    assert.equal(pasture.stored,0);
    assert.ok(pasture.complete(delivery));
    assert.equal(pasture.complete(delivery),false);
  }
  assert.equal(pasture.eat(4),3);
  assert.equal(pasture.eat(1),0);
  tend(pasture);
  assert.equal(stock.grain,0);
  assert.equal(pasture.snapshot().feed,12);
  assert.equal(pasture.snapshot().water,12);
  assert.equal(pasture.next(),null);
  assert.ok(pasture.complete(pasture.next(true),true));
  assert.equal(stock.meat,5);
});

test('theft and food shortages keep breeding stock; only tended days restore it',()=>{
  const stock={grain:20,meat:0};
  const pasture=createPasture(null,stock);
  assert.equal(pasture.takeCow(),true);
  assert.equal(pasture.takeCow(),false);
  for(const kind of ['sheep','chicken']){
    assert.ok(pasture.harvest(kind));
    assert.equal(pasture.harvest(kind),0);
  }
  for(let day=0;day<8;day++)pasture.dawn();
  assert.equal(pasture.milk(),0);
  assert.equal(pasture.herd,1);
  assert.equal(pasture.surplus(),undefined);
  for(let day=1;day<=3;day++){
    tend(pasture);pasture.dawn();
    assert.equal(pasture.herd,day>=2?2:1);
    assert.equal(pasture.snapshot().animals.cow.young,day===2);
    assert.equal(pasture.snapshot().animals.chicken.count,3);
    assert.equal(pasture.snapshot().animals.sheep.count,3);
  }
  assert.equal(pasture.milk(),4);
});

for(const create of [millbrook,createSettlementEconomy])test(`${create.name} protects young until the original maturity day`,()=>{
  const animals={cow:{count:1,growth:2},sheep:{count:2,growth:1},chicken:{count:2}};
  for(const pen of Object.values(animals))Object.assign(pen,{feed:2,water:2});
  let economy=create({families:3,pasture:{animals,eggs:0}});
  function advance(){
    if(economy.advanceDay)economy.advanceDay();
    else economy.sync({day:economy.snapshot().day+1,brewingOutput:0,hungLaundry:0});
  }
  advance();
  const saved=JSON.parse(JSON.stringify(economy.snapshot()));
  economy=create(saved);
  assert.deepEqual(economy.snapshot().pasture,saved.pasture);
  for(const pen of Object.values(saved.pasture.animals)){
    assert.equal(pen.count,pen.limit);assert.equal(pen.young,true);assert.equal(pen.growth,pen.days-1);
  }
  assert.equal(economy.raidStores('cow'),false);
  assert.equal(economy.raidStores('cow',true),false);
  assert.equal(economy.pasture.milk(),2);
  assert.equal(economy.pasture.surplus(),undefined);
  for(const kind of ['sheep','chicken'])assert.equal(economy.pasture.harvest(kind),0);
  advance();
  assert.equal(economy.snapshot().pasture.eggs,4);
  for(const pen of Object.values(economy.snapshot().pasture.animals)){
    assert.equal(pen.young,false);assert.equal(pen.growth,0);
  }
  assert.equal(economy.raidStores('cow',true),true);
  assert.equal(economy.pasture.harvest('sheep'),5);
  assert.equal(economy.pasture.harvest('chicken'),3);
});
