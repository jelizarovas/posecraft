import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from '../examples/showcase.js';
import {SceneController} from '../src/scene.js';

// Host look/walk commands (Studio's live previews) on the full controller and the worker protocol.
const shop=()=>{const d=createDemo('corner-shop');d.behaviorGraph.handlers=[{event:'actor.look.completed',actions:[{type:'set',variable:'lightTouched',value:true}]}];return d;};

test('reduced motion settles graphs after a kernel action, like dispatch', () => {
  const c=new SceneController(shop(),{reducedMotion:true});
  // A timed look completes at once under reduced motion; the graph must handle it before the next tick.
  c.kernelAction({type:'lookAt',actor:'shopkeeper',target:{type:'point',x:600,y:120},duration:.5});
  assert.equal(c.frame().behavior.variables.lightTouched,true);
  c.dispose();
});

test('kernel actions are validated, logged and replayed by seek', () => {
  const c=new SceneController(shop());
  assert.throws(()=>c.kernelAction({type:'say',id:'x',actor:'shopkeeper',text:'hi'}));
  assert.throws(()=>c.kernelAction({type:'lookAt',actor:'friend',target:{type:'point',x:1,y:1}}),/Invalid lookAt/);
  for(let i=0;i<30;i++)c.step(1/60);
  c.kernelAction({type:'moveTo',actor:'shopkeeper',target:{type:'point',x:150,y:330}});
  for(let i=0;i<60;i++)c.step(1/60);
  const live=JSON.stringify(c.frame().actors.map(a=>a.pose)),time=c.time;
  assert.equal(c.log.filter(e=>e.type==='kernel').length,1);
  c.seek(0);assert.equal(JSON.stringify(c.seek(time).actors.map(a=>a.pose)),live);
  c.dispose();
});

test('simulation worker: protocol, frame-zero kernel state and error actor ids', async () => {
  const sent=[];globalThis.self={postMessage:m=>sent.push(m)};
  await import('../src/simulation-worker.js');
  self.onmessage({data:{type:'init',document:shop(),reducedMotion:false}});
  const ready=sent.pop();assert.equal(ready.type,'ready');assert.equal(ready.protocol,1);assert.ok(ready.kernel?.gaze);
  self.onmessage({data:{type:'advance',sequence:1,commands:[['kernelAction',{type:'lookAt',actor:'friend',target:{type:'point',x:1,y:1}}]],dt:0,reducedMotion:false,animationPlaying:true}});
  const frame=sent.pop();assert.equal(frame.sequence,1);
  const error=frame.events.find(e=>e.type==='error');assert.equal(error.actor,'friend');assert.ok(frame.kernel);
  delete globalThis.self;
});

test('WorkerSceneController refuses a stale worker protocol and out-of-order frames', async () => {
  const {WorkerSceneController}=await import('../src/worker.js');
  globalThis.Worker=class{postMessage(){}terminate(){this.terminated=true;}};
  try{
    for(const message of [{type:'ready',protocol:0,frame:null},{type:'frame',sequence:7,frame:null,events:[],receipts:[]}]){
      const errors=[],c=new WorkerSceneController(shop(),{onError:e=>errors.push(e.message)});
      assert.ok(c.kernelState()?.gaze,'kernel state exists before the worker answers');
      c.receive(message);
      assert.equal(c.stats.execution,'failed');assert.match(errors[0],/version mismatch|out of order/);
    }
  }finally{delete globalThis.Worker;}
});
