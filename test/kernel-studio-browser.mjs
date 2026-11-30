import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {chromium} from '@playwright/test';

const base=(process.env.POSECRAFT_URL||'http://127.0.0.1:5405').replace(/\/$/,'');
const key='posecraft.studio.v2.demo.game-of-catch';
const shotDir='test-results/kernel-studio';
await fs.mkdir(shotDir,{recursive:true});

const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
const page=await browser.newPage({viewport:{width:1440,height:950}});
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
page.setDefaultTimeout(15000);
page.setDefaultNavigationTimeout(30000);

const saved=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
const change=async(sel,v)=>{const el=page.locator(sel);await el.fill(String(v));await el.dispatchEvent('change');};
const tab=async name=>{await page.locator(`[data-behavior-page="${name}"]`).click();};

try{
 console.log('1. setup scene');
 await page.goto(base+'/?demo=game-of-catch');
 await page.locator('#scene-workspace').click();
 // Remove autonomous catch game so characters respond directly to kernel commands and semantic save entry shows.
 await page.locator('#scene-objects').click();
 await page.locator('#object-game-remove').click();
 assert.equal((await saved()).objectGames.length,0);

 console.log('2. actor graphs for broadcast & reserve where');
 await page.locator('#scene-actor-behaviors').click();
 for(const actorId of ['pip','fern']){
  await page.locator('#scope-actor').selectOption(actorId);
  await page.locator('#scope-add').click();
  await page.locator('#scope-graph').click();
  await tab('events');
  await change('#variable-name','ready');
  await page.locator('#variable-type').selectOption('boolean');
  await page.locator('#variable-add').click();
  await change('#variable-1','true');
  await change('#variable-name','heard');
  await page.locator('#variable-type').selectOption('number');
  await page.locator('#variable-add').click();
  await change('#handler-new-name','ping');
  await page.locator('#handler-add').click();
  await page.locator('#action-add-type').selectOption('add');
  await page.locator('#action-add').click();
  await page.locator('#action-variable-0').selectOption('heard');
  await change('#action-value-0',1);
 }
 assert.equal((await saved()).actorBehaviors.length,2);

 console.log('3. roles panel + undo/redo');
 await page.locator('#scene-behaviors').click();
 await page.locator('#behavior-enable').click();
 await tab('roles');
 await change('#role-new-name','leader');
 await page.locator('#role-add').click();
 assert.ok((await saved()).requiredFeatures.includes('graph-roles'));
 await page.locator('[data-role-candidate="pip"]').check();
 await page.locator('[data-role-candidate="fern"]').check();
 assert.deepEqual((await saved()).behaviorGraph.roles.leader.candidates,['pip','fern']);
 await page.locator('#role-initial').selectOption('pip');
 assert.equal((await saved()).behaviorGraph.roles.leader.initial,'pip');
 await page.locator('#undo').click();
 assert.equal((await saved()).behaviorGraph.roles.leader.initial,undefined);
 await page.locator('#redo').click();
 assert.equal((await saved()).behaviorGraph.roles.leader.initial,'pip');
 await change('#role-new-name','helper');
 await page.locator('#role-add').click();
 await page.screenshot({path:`${shotDir}/roles.png`});

 console.log('4. anchors panel + canvas handle drag + undo/redo');
 await tab('anchors');
 await change('#anchor-new-name','stageSpot');
 await page.locator('#anchor-add').click();
 assert.ok((await saved()).requiredFeatures.includes('graph-anchors'));
 const handle=page.locator('[data-anchor-handle="stageSpot"]');
 await handle.waitFor({state:'visible'});
 const beforeAnchor=(await saved()).anchors.stageSpot;
 const box=await handle.boundingBox();
 assert.ok(box&&box.width>0);
 await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
 await page.mouse.down();
 await page.mouse.move(box.x+box.width/2+48,box.y+box.height/2-24,{steps:6});
 await page.mouse.up();
 const movedAnchor=(await saved()).anchors.stageSpot;
 assert.ok(Math.abs(movedAnchor.x-beforeAnchor.x)>10,'dragging anchor handle updates scene X');
 await page.locator('#undo').click();
 assert.equal((await saved()).anchors.stageSpot.x,beforeAnchor.x);
 await page.locator('#redo').click();
 assert.equal((await saved()).anchors.stageSpot.x,movedAnchor.x);
 await change('#anchor-new-name','ballSpot');
 await page.locator('#anchor-add').click();
 await page.locator('#anchor-target-type').selectOption('object');
 assert.deepEqual((await saved()).anchors.ballSpot,{type:'object',object:'ball'});
 await page.screenshot({path:`${shotDir}/anchors.png`});

 console.log('5. gaze rig editor + live look-target preview');
 await tab('gaze');
 await page.locator('#gaze-add').click(); // pip
 await page.locator('#gaze-add').click(); // fern
 await page.locator('#gaze-selected').selectOption('pip');
 await change('#gaze-max-angle',35);
 await change('#gaze-max-yaw',25);
 await change('#gaze-max-pitch',20);
 await change('#gaze-omega',12);
 await change('#gaze-forward',5);
 let d=await saved();
 assert.ok(d.requiredFeatures.includes('graph-gaze'));
 assert.deepEqual(d.gaze.find(e=>e.actor==='pip'),{actor:'pip',joint:'head',maxAngle:35,maxYaw:25,maxPitch:20,omega:12,forward:5});
 await page.locator('#undo').click();
 assert.equal((await saved()).gaze.find(e=>e.actor==='pip').forward,undefined);
 await page.locator('#redo').click();
 // Live look-target preview via canvas click
 const stageBox=await page.locator('#stage').boundingBox();
 const beforeGazeX=await page.locator('#gaze-preview-x').inputValue();
 await page.locator('#gaze-preview-pick').click();
 await page.locator('#kernel-pick-banner').waitFor({state:'visible'});
 await page.mouse.click(stageBox.x+stageBox.width*.75,stageBox.y+stageBox.height*.25);
 assert.equal(await page.locator('#kernel-pick-banner').count(),0,'pick banner dismissed after canvas click');
 assert.notEqual(await page.locator('#gaze-preview-x').inputValue(),beforeGazeX,'gaze preview X updated from canvas click');
 await page.locator('[data-gaze-guide="pip"]').waitFor({state:'visible'});
 await page.waitForTimeout(250);
 await page.screenshot({path:`${shotDir}/gaze.png`});
 await page.locator('#gaze-preview-clear').click();

 console.log('6. locomotion profile editor + avoid circle on canvas');
 await tab('locomotion');
 await page.locator('#loco-add').click(); // pip
 await page.locator('#loco-add').click(); // fern
 await page.locator('#loco-selected').selectOption('pip');
 await change('#loco-speed',240);
 await change('#loco-clearance',14);
 await change('#loco-timeout',12);
 await page.locator('#loco-avoid-enabled').check();
 await change('#loco-avoid-x',400);
 await change('#loco-avoid-y',310);
 await change('#loco-avoid-radius',42);
 await page.locator('[data-avoid-guide="pip"]').waitFor({state:'visible'});
 d=await saved();
 assert.ok(d.requiredFeatures.includes('graph-locomotion'));
 const pipLoco=d.locomotion.find(e=>e.actor==='pip');
 assert.equal(pipLoco.speed,240);
 assert.equal(pipLoco.clearance,14);
 assert.equal(pipLoco.timeout,12);
 assert.deepEqual(pipLoco.avoid,{x:400,y:310,radius:42});
 await page.locator('#loco-space').selectOption('placement');await page.locator('#loco-posture').selectOption({index:1});const posture=await page.locator('#loco-posture').inputValue();
 {const e=(await saved()).locomotion.find(e=>e.actor==='pip');assert.equal(e.space,'placement');assert.equal(e.posture,posture);if(await page.locator('#loco-turn').count()){await change('#loco-turn',240);assert.equal((await saved()).locomotion.find(e=>e.actor==='pip').turn,240);await change('#loco-turn','');}await page.locator('#loco-space').selectOption('pose');await page.locator('#loco-posture').selectOption('');const back=(await saved()).locomotion.find(e=>e.actor==='pip');assert.equal(back.space,undefined);assert.equal(back.posture,undefined);assert.equal(back.turn,undefined);}
 await page.locator('#loco-mode').selectOption('arc');
 assert.equal(await page.locator('#loco-avoid-enabled').isDisabled(),true);
 await page.locator('#loco-mode').selectOption('planar');
 await page.locator('#undo').click();
 assert.equal((await saved()).locomotion.find(e=>e.actor==='pip').mode,'arc');
 await page.locator('#loco-mode').selectOption('planar');
 await page.screenshot({path:`${shotDir}/locomotion.png`});

 console.log('7. contact inspector: graph gate, threshold, timeout, onSatisfied, role endpoints');
 await page.locator('[data-scene-kind="actor"][data-scene-id="pip"]').click();
 await page.locator('#scene-contacts').click();
 await page.locator('#contact-add').click();
 await page.locator('#contact-actor').selectOption('$role.leader');
 await page.locator('#contact-target-actor').selectOption('$role.helper');
 await page.locator('#contact-target-joint').selectOption('rightWrist');
 await page.locator('#contact-gate').selectOption('graph');
 await change('#contact-threshold',5);
 await change('#contact-timeout',2.5);
 await change('#contact-on-satisfied','greet.reached');
 d=await saved();
 assert.ok(d.requiredFeatures.includes('graph-contacts'));
 assert.equal(d.contacts[0].actor,'$role.leader');
 assert.equal(d.contacts[0].target.actor,'$role.helper');
 assert.equal(d.contacts[0].gate,'graph');
 assert.equal(d.contacts[0].threshold,5);
 assert.equal(d.contacts[0].timeout,2.5);
 assert.equal(d.contacts[0].onSatisfied,'greet.reached');
 await page.locator('#undo').click();
 assert.equal((await saved()).contacts[0].onSatisfied,undefined);
 await page.locator('#redo').click();
 assert.equal((await saved()).contacts[0].onSatisfied,'greet.reached');
 await page.screenshot({path:`${shotDir}/contact-kernel.png`});

 console.log('8. prop & object click interaction bindings');
 await page.locator('#scene-behaviors').click();
 await tab('pointer');
 await page.locator('#pointer-add').click();
 await page.locator('#pointer-target-kind').selectOption('prop');
 await page.locator('#pointer-prop').selectOption('grass');
 await change('#pointer-event','grass-clicked');
 await page.locator('#pointer-add').click();
 await page.locator('#pointer-target-kind').selectOption('object');
 await page.locator('#pointer-object').selectOption('ball');
 await change('#pointer-event','ball-clicked');
 d=await saved();
 assert.ok(d.requiredFeatures.includes('target-interactions'));
 assert.equal(d.interactions.some(b=>b.prop==='grass'&&b.event==='grass-clicked'&&b.actor===undefined),true);
 assert.equal(d.interactions.some(b=>b.object==='ball'&&b.event==='ball-clicked'&&b.actor===undefined),true);

 console.log('9. all kernel action editors, target pickers, match filters, role conditions');
 await tab('states');
 await change('#behavior-new-state','active');
 await page.locator('#behavior-add-state').click();

 await tab('events');
 const addHandler=async(name,matchId='')=>{
  await change('#handler-new-name',name);
  await change('#handler-new-match-id',matchId);
  await page.locator('#handler-add').click();
 };

 // role action
 await addHandler('run-role');
 await page.locator('#action-add-type').selectOption('role');
 await page.locator('#action-add').click();
 await page.locator('#action-role-0').selectOption('helper');
 await page.locator('#action-role-actor-0').selectOption('fern');
 assert.deepEqual((await saved()).behaviorGraph.handlers.at(-1).actions[0],{type:'role',role:'helper',actor:'fern'});

 // reserve action
 await addHandler('run-reserve');
 await page.locator('#action-add-type').selectOption('reserve');
 await page.locator('#action-add').click();
 await change('#action-id-0','duo');
 await page.locator('[data-reserve-role="0"][value="helper"]').check();
 await page.locator('[data-reserve-pool="0"][value="pip"]').check();
 await page.locator('[data-reserve-pool="0"][value="fern"]').check();
 await page.locator('#action-reserve-order-0').selectOption('document');
 await page.locator('#action-reserve-order-0').selectOption('reverse');assert.equal((await saved()).behaviorGraph.handlers.at(-1).actions[0].order,'reverse');await page.locator('#action-reserve-order-0').selectOption('document');
 await page.locator('#action-reserve-where-add-0').click();await page.locator('#action-reserve-where-src-0-0').selectOption('variable:ready');await page.locator('#action-reserve-where-val-0-0').selectOption('true');
 await page.locator('#action-reserve-where-add-0').click();assert.equal((await saved()).behaviorGraph.handlers.at(-1).actions[0].where.length,2,'a second condition makes a list');await page.locator('#action-reserve-where-remove-0-1').click();
 await change('#action-reserve-ok-0','duo.ok');
 await change('#action-reserve-fail-0','duo.fail');
 assert.deepEqual((await saved()).behaviorGraph.handlers.at(-1).actions[0],{type:'reserve',id:'duo',roles:['leader','helper'],pool:['pip','fern'],where:{variable:'ready',op:'eq',value:true},order:'document',onSuccess:'duo.ok',onFailure:'duo.fail'});

 // release action
 await addHandler('run-release');
 await page.locator('#action-add-type').selectOption('release');
 await page.locator('#action-add').click();
 await page.locator('#action-release-id-0').selectOption('duo');
 assert.deepEqual((await saved()).behaviorGraph.handlers.at(-1).actions[0],{type:'release',id:'duo'});

 // broadcast action
 await addHandler('run-broadcast');
 await page.locator('#action-add-type').selectOption('broadcast');
 await page.locator('#action-add').click();
 await change('#action-id-0','b1');
 await change('#action-event-0','ping');
 await change('#action-bcast-delay-min-0',.05);
 await change('#action-bcast-delay-max-0',.1);
 await change('#action-bcast-stagger-min-0',.02);
 await change('#action-bcast-stagger-max-0',.04);
 assert.ok((await saved()).requiredFeatures.includes('graph-broadcast'));
 // Check 'one' + assignRole mode then return to 'all'
 await page.locator('#action-bcast-mode-0').selectOption('one');
 await page.locator('#action-bcast-role-0').selectOption('helper');
 assert.equal((await saved()).behaviorGraph.handlers.at(-1).actions[0].assignRole,'helper');
 await page.locator('#action-bcast-mode-0').selectOption('all');

 // lookAt action + point pick on canvas + target variants
 await addHandler('run-look');
 await page.locator('#action-add-type').selectOption('lookAt');
 await page.locator('#action-add').click();
 await change('#action-id-0','lk1');
 await page.locator('#action-actor-0').selectOption('$role.leader');
 await page.locator('#action-target-0-pick').click();
 await page.locator('#kernel-pick-banner').waitFor({state:'visible'});
 await page.mouse.click(stageBox.x+stageBox.width*.65,stageBox.y+stageBox.height*.35);
 assert.equal((await saved()).behaviorGraph.handlers.at(-1).actions[0].target.type,'point');
 await page.locator('#action-target-0-type').selectOption('anchor');
 await page.locator('#action-target-0-anchor').selectOption('stageSpot');
 await change('#action-duration-0',.25);
 await change('#action-weight-0',1);
 assert.deepEqual((await saved()).behaviorGraph.handlers.at(-1).actions[0],{type:'lookAt',id:'lk1',actor:'$role.leader',target:{type:'anchor',name:'stageSpot'},duration:.25,weight:1});

 // moveTo + cancelMotion
 await addHandler('run-move');
 await page.locator('#action-add-type').selectOption('moveTo');
 await page.locator('#action-add').click();
 await change('#action-id-0','mv1');
 await page.locator('#action-actor-0').selectOption('$role.leader');
 await change('#action-target-0-x',260);
 await change('#action-target-0-y',318);
 await change('#action-stop-0',4);
 await change('#action-speed-0',320);
 await change('#action-timeout-0',5);
 assert.deepEqual((await saved()).behaviorGraph.handlers.at(-1).actions[0],{type:'moveTo',id:'mv1',actor:'$role.leader',target:{type:'point',x:260,y:318},stopDistance:4,speed:320,timeout:5});

 // object action with $role.leader and optional id
 await addHandler('run-object');
 await page.locator('#action-add-type').selectOption('object');
 await page.locator('#action-add').click();
 await change('#action-id-0','obj1');
 await page.locator('#object-action-type-0').selectOption('attach');
 await page.locator('#object-action-actor-0').selectOption('$role.leader');
 assert.equal((await saved()).behaviorGraph.handlers.at(-1).actions[0].id,'obj1');
 assert.equal((await saved()).behaviorGraph.handlers.at(-1).actions[0].command.actor,'$role.leader');

 await addHandler('run-cancel');
 await page.locator('#action-add-type').selectOption('cancelMotion');
 await page.locator('#action-add').click();
 await page.locator('#action-actor-0').selectOption('$role.leader');
 assert.deepEqual((await saved()).behaviorGraph.handlers.at(-1).actions[0],{type:'cancelMotion',actor:'$role.leader'});

 // contact action with target override
 await addHandler('run-contact');
 await page.locator('#action-add-type').selectOption('contact');
 await page.locator('#action-add').click();
 await change('#action-id-0','ct1');
 await page.locator('#action-enabled-0').selectOption('true');
 await page.locator('#action-target-0-type').selectOption('anchor');
 assert.deepEqual((await saved()).behaviorGraph.handlers.at(-1).actions[0],{type:'contact',id:'ct1',contact:'contact-1',enabled:true,target:{type:'anchor',name:'stageSpot'}});

 // say action with awaitAck
 await addHandler('run-say');
 await page.locator('#action-add-type').selectOption('say');
 await page.locator('#action-add').click();
 await change('#action-id-0','greet1');
 await page.locator('#action-actor-0').selectOption('$role.leader');
 await change('#action-text-0','Welcome to the stage.');
 await page.locator('#action-await-ack-0').check();
 assert.deepEqual((await saved()).behaviorGraph.handlers.at(-1).actions[0],{type:'say',id:'greet1',actor:'$role.leader',text:'Welcome to the stage.',awaitAck:true});

 // handler with match filter
 await addHandler('actor.arrived','mv1');
 await page.locator('#handler-match-actor').selectOption('$role.leader');
 assert.deepEqual((await saved()).behaviorGraph.handlers.at(-1).match,{actor:'$role.leader',id:'mv1'});
 await page.screenshot({path:`${shotDir}/actions-and-match.png`});

 // branch with match filter + role condition
 await tab('branches');
 await page.locator('#behavior-add-edge').click();
 await page.locator('#edge-from').selectOption('idle');
 await page.locator('#edge-to').selectOption('active');
 await change('#edge-event','speech.continued');
 await change('#edge-match-id','greet1');
 await page.locator('#edge-condition').selectOption('$role:leader');
 await page.locator('#edge-op').selectOption('eq');
 await page.locator('#edge-value').selectOption('pip');
 const edge=(await saved()).behaviorGraph.edges[0];
 assert.deepEqual(edge.match,{id:'greet1'});
 assert.deepEqual(edge.when,{role:'leader',op:'eq',value:'pip'});
 await page.locator('#undo').click();
 assert.equal((await saved()).behaviorGraph.edges[0].when.value,null);
 await page.locator('#redo').click();
 assert.equal((await saved()).behaviorGraph.edges[0].when.value,'pip');

 console.log('10. reload and verify persisted JSON');
 const beforeReload=await saved();
 await page.reload();
 await page.locator('#scene-behaviors').click();
 assert.deepEqual(await saved(),beforeReload);

 console.log('11. live preview, live inspector, Acknowledge speech, routed outcomes');
 // Dispatch run-say and inspect pending speech + Acknowledge
 await tab('events');
 await change('#behavior-test-event','run-say');
 await page.locator('#behavior-test').click();
 await tab('live');
 await page.locator('[data-ack-speech="greet1"]').waitFor({state:'visible'});
 assert.match(await page.locator('#live-roles').textContent(),/leader.*pip/);
 assert.match(await page.locator('#live-speech').textContent(),/Welcome to the stage\./);
 assert.match(await page.locator('#kernel-outcome-log').textContent(),/actor\.speech\.requested/);
 await page.screenshot({path:`${shotDir}/live-inspector.png`});
 // Click Acknowledge -> dispatches speech.continued {id:'greet1'} -> transitions idle -> active!
 await page.locator('[data-ack-speech="greet1"]').click();
 await page.waitForFunction(()=>document.querySelector('#behavior-live')?.textContent.includes('Now: active'));
 assert.match(await page.locator('#live-speech').textContent(),/No pending speech/);

 // Dispatch run-move -> watch actor.arrived routed into outcome log
 await tab('events');
 await change('#behavior-test-event','run-move');
 await page.locator('#behavior-test').click();
 await tab('live');
 await page.waitForFunction(()=>document.querySelector('#kernel-outcome-log')?.textContent.includes('actor.arrived'),null,{timeout:8000});

 // Dispatch run-look -> watch actor.look.completed routed into outcome log
 await tab('events');
 await change('#behavior-test-event','run-look');
 await page.locator('#behavior-test').click();
 await tab('live');
 await page.waitForFunction(()=>document.querySelector('#kernel-outcome-log')?.textContent.includes('actor.look.completed'),null,{timeout:8000});

 // Dispatch run-reserve & run-release -> watch live reservations update
 await tab('events');
 await change('#behavior-test-event','run-reserve');
 await page.locator('#behavior-test').click();
 await tab('live');
 await page.waitForFunction(()=>document.querySelector('#live-reservations')?.textContent.includes('duo'));
 await tab('events');
 await change('#behavior-test-event','run-release');
 await page.locator('#behavior-test').click();
 await tab('live');
 await page.waitForFunction(()=>document.querySelector('#live-reservations')?.textContent.includes('No active reservations'));

 console.log('12. export panel shows kernel/locomotion/state entries & HTML export works');
 await tab('export');
 const entriesText=await page.locator('#runtime-embed-entries').textContent();
 assert.ok(entriesText.includes('@posecraft/runtime/kernel'),'lists kernel entry');
 assert.ok(entriesText.includes('@posecraft/runtime/locomotion'),'lists locomotion entry');
 assert.match(await page.locator('#runtime-embed-state').textContent(),/@posecraft\/runtime\/state/);
 const embedCode=await page.locator('#runtime-embed-code').textContent();
 assert.ok(embedCode.includes('@posecraft/runtime/kernel'));
 assert.ok(embedCode.includes('@posecraft/runtime/locomotion'));
 const dl=page.waitForEvent('download');
 await page.locator('#behavior-export').click();
 const html=await fs.readFile(await(await dl).path(),'utf8');
 for(const token of ['graph-roles','graph-broadcast','graph-commands','graph-gaze','graph-locomotion','graph-anchors','graph-contacts','target-interactions','stageSpot','Welcome to the stage.']){
  assert.ok(html.includes(token),'exported HTML contains '+token);
 }
 await page.screenshot({path:`${shotDir}/export.png`});

 console.log('13. auto-remove unused requiredFeatures when primitives removed');
 await tab('pointer');
 await page.locator('#pointer-remove').click();
 await page.locator('#pointer-remove').click();
 assert.ok(!(await saved()).requiredFeatures.includes('target-interactions'),'target-interactions removed when prop/object click bindings deleted');

 console.log('14. 390px mobile layout check');
 await page.setViewportSize({width:390,height:844});
 await page.locator('#inspector-panel').click();
 await tab('roles');
 await page.locator('#role-selected').scrollIntoViewIfNeeded();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal overflow on roles tab at 390px');
 await tab('live');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal overflow on live tab at 390px');
 await tab('export');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal overflow on export tab at 390px');
 await page.screenshot({path:`${shotDir}/mobile-390.png`});

 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({
  passed:true,
  primitives:['roles','reserve','release','broadcast','lookAt','gaze-rig','moveTo','cancelMotion','locomotion-profile','anchors','graph-contacts','say','match','role-when','prop-object-clicks','live-inspector','export-entries'],
  screenshots:[`${shotDir}/roles.png`,`${shotDir}/anchors.png`,`${shotDir}/gaze.png`,`${shotDir}/locomotion.png`,`${shotDir}/contact-kernel.png`,`${shotDir}/actions-and-match.png`,`${shotDir}/live-inspector.png`,`${shotDir}/export.png`,`${shotDir}/mobile-390.png`],
 }));
}finally{await browser.close();}
