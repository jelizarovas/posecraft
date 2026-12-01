import {posecraftURL} from './helpers/server-url.mjs';
posecraftURL(); // Exit before anything starts when the server variable is unset.
// Campfire story beats in the gallery, found by behaviour (phase, owner, events)
// rather than at fixed scene times.
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {campfirePage,distance,STEP} from './helpers/campfire-page.mjs';
const base=posecraftURL(),browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})}),page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'}),errors=[];
page.on('pageerror',e=>errors.push(e.message));
const camp=campfirePage(page),{seek,find,first,opacity,peaks,point,giverPalm,receiverPalm,shadowY,snack,toast}=camp;
async function start(event){await page.locator('#demo-reset').click();if(event==='share')await page.locator('#camp-share').click();else await page.locator('#camp-reaction').selectOption(event);}
async function capture(name){await page.locator('#demo-art').screenshot({path:`test-results/story-${name}.png`});}
const peak=async(actor,name,from,to)=>(await peaks(actor,[name],from,to))[name];
try{
 await page.goto(base+'/demos.html#campfire-night');await page.locator('#demo-art svg').waitFor();

 // Offer → delayed notice → the front-row partner walks over → contact → transfer → eat → return.
 await start('share');const offer=await first(s=>s.phase==='offer',{to:10});assert.ok(offer,'offer phase');const {giver,receiver}=offer,givePalm=giverPalm(offer),takePalm=receiverPalm(offer);assert.equal(offer.owner,giver);await capture('offer');
 const notice=await first(s=>s.phase==='notice',{from:offer.time,to:offer.time+8});assert.ok(notice,'notice');assert.ok(notice.time-offer.time>=.5,'the offer is readable before it is noticed');
 assert.ok(await peak(receiver,'camp-notice',notice.time-.2,notice.time+.8)>.4,'receiver visibly notices');await capture('notice');
 const handoff=await first(s=>s.phase==='handoff',{from:notice.time,to:notice.time+8});assert.ok(handoff,'handoff');
 // Whichever partner sits in the front row walked over: its palm moved far, its depth changed and its contact shadow followed.
 const home={};for(const id of [giver,receiver]){const s=await seek(offer.time-1.5);home[id]={palm:await point(id,id===giver?givePalm:takePalm),shadow:await shadowY(id),ground:s.actors[id].groundY};}
 const there=await seek(handoff.time),walker=[giver,receiver].find(id=>there.actors[id].groundY!==null&&Math.abs(there.actors[id].groundY-home[id].shadow)>20);assert.ok(walker,'a partner walked over');
 assert.ok(distance(home[walker].palm,await point(walker,walker===giver?givePalm:takePalm))>25,'the partner visibly approaches');assert.ok(Math.abs(await shadowY(walker)-there.actors[walker].groundY)<1,'contact shadow follows the walker ground line');await capture('walk');
 const eat=await first(s=>s.owner===receiver,{from:handoff.time,to:handoff.time+5,step:STEP*2});assert.ok(eat,'ownership transfers');
 const near=await seek(eat.time-STEP);assert.equal(near.owner,giver,'giver owns until the transfer');const hands=[await point(giver,givePalm),await point(receiver,takePalm)];assert.ok(distance(...hands)<3,'hands meet before ownership transfers: '+distance(...hands));await capture('contact');
 const eating=await seek(eat.time+.2);assert.equal(eating.owner,receiver);assert.equal(await opacity(giver,snack),0,'the giver draws no second snack');assert.ok(distance(await camp.sharedSnack(),await point(receiver,takePalm))<1.5,'the snack sits in the receiving palm');await capture('eat');
 assert.ok(await find(s=>s.phase==='',{from:eat.time,to:eat.time+15,step:.4}),'the share finishes');

 // Missed offer: disappointment, then an underhand toss that leaves the giver's hand and lands in the fire.
 await start('share-missed');const sad=await first(s=>s.phase==='toss',{to:15});assert.ok(sad,'the offer is given up');assert.ok(!sad.events.some(e=>e.type==='notice'&&e.time>=sad.time-10));const tosser=sad.giver;
 assert.ok(await peak(tosser,'camp-disappointed',sad.time,sad.time+1)>.8);await capture('disappointed');assert.equal(sad.owner,'','the shared object gives way to the thrown snack');
 await seek(sad.time+1.6);const before=await point(tosser,snack);await capture('toss');await seek(sad.time+1.92);assert.ok(distance(before,await point(tosser,snack))>5,'snack flies');
 await seek(sad.time+2.75);assert.equal(await opacity(tosser,snack),0,'it is gone into the flames');assert.equal(await opacity(tosser,toast),0);
 assert.ok(await find(s=>s.phase==='',{from:sad.time,to:sad.time+8,step:.4}),'the giver settles back');

 // A third camper calls out, then the receiver notices and takes the gift.
 await start('share-help');const help=await find(s=>s.events.some(e=>e.type==='help'),{to:12,step:.2});assert.ok(help,'help');const call=help.events.find(e=>e.type==='help'),caller=call.actors[0];assert.ok(![help.giver,help.receiver].includes(caller));
 assert.ok(await peak(caller,'camp-shout',call.time,call.time+1.1)>.4,'caller visibly shouts');await capture('help');
 assert.ok(await find(s=>s.owner===help.receiver,{from:help.time,to:help.time+10,step:.2}),'receiver takes the gift after the call');

 // Burn: brief startle on the camper who burned.
 await start('burn');const burnt=await find(s=>s.events.some(e=>e.type==='burn'),{to:1});assert.ok(burnt);const burn=burnt.events.find(e=>e.type==='burn'),id=burn.actors[0];
 const startle=await peaks(id,['camp-startle','camp-startle-eyes','camp-startle-mouth','camp-sweat'],burn.time,burn.time+.6);for(const [name,value] of Object.entries(startle))assert.ok(value>.6,name+' visible');await seek(burn.time+.36);await capture('burn');await seek(burn.time+1.4);assert.ok(await opacity(id,'camp-startle')<.01,'startle is brief');

 await page.setViewportSize({width:390,height:844});const footer=await page.locator('.demo-footer').boundingBox();assert.ok(footer.y+footer.height<=845);await page.screenshot({path:'test-results/story-mobile.png'});
 assert.deepEqual(errors,[]);console.log('Campfire story passed: offer, delayed notice, the front-row partner walks over, actual hand contact, ownership of the shared snack, return, missed offer/toss, friend callout, burn reaction and mobile fit.');
}finally{await browser.close();}
