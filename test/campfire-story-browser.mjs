// Campfire story beats in the gallery, found by behaviour (phase, owner, events)
// rather than at fixed scene times.
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {campfirePage,distance,STEP} from './helpers/campfire-page.mjs';
const base=(process.env.POSECRAFT_URL||'http://127.0.0.1:5178').replace(/\/$/,''),browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})}),page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'}),errors=[];
page.on('pageerror',e=>errors.push(e.message));
const camp=campfirePage(page),{seek,find,first,opacity,peaks,point,giverPalm,receiverPalm,shadowY,snack,toast}=camp;
async function start(event){await page.locator('#demo-reset').click();if(event==='share')await page.locator('#camp-share').click();else await page.locator('#camp-reaction').selectOption(event);}
async function capture(name){await page.locator('#demo-art').screenshot({path:`test-results/story-${name}.png`});}
const peak=async(actor,name,from,to)=>(await peaks(actor,[name],from,to))[name];
try{
 await page.goto(base+'/demos.html#campfire-night');await page.locator('#demo-art svg').waitFor();

 // Offer → delayed notice → approach → contact → transfer → eat → return.
 await start('share');const offer=await first(s=>s.phase==='offer',{to:10});assert.ok(offer,'offer phase');const {giver,receiver}=offer,givePalm=giverPalm(offer),takePalm=receiverPalm(offer);assert.equal(offer.owner,giver);await capture('offer');
 const notice=await first(s=>s.phase==='notice',{from:offer.time,to:offer.time+8});assert.ok(notice,'notice');assert.ok(notice.time-offer.time>=.5,'the offer is readable before it is noticed');
 assert.ok(await peak(receiver,'camp-notice',notice.time,notice.time+.8)>.4,'receiver visibly notices');await capture('notice');
 await seek(notice.time);const from=await point(receiver,takePalm),seatedShadow=await shadowY(receiver);
 const approach=await first(s=>s.phase==='approach',{from:notice.time,to:notice.time+4});assert.ok(approach,'approach');const handoff=await first(s=>s.phase==='handoff',{from:approach.time,to:approach.time+8});assert.ok(handoff,'handoff');
 const walking=await seek((approach.time+handoff.time)/2),depth=walking.actors[receiver].groundY;assert.ok(distance(from,await point(receiver,takePalm))>25,'distant recipient visibly approaches');assert.equal(await opacity(receiver,'roasting-stick'),0);assert.ok(depth!==null&&Math.abs(depth-seatedShadow)>20,'the walk changes depth');assert.ok(Math.abs(await shadowY(receiver)-depth)<1,'contact shadow follows the receiver ground line');await capture('walk');
 const eat=await first(s=>s.owner===receiver,{from:handoff.time,to:handoff.time+5,step:STEP*2});assert.ok(eat,'ownership transfers');
 const near=await seek(eat.time-STEP);assert.equal(near.owner,giver,'giver owns until the transfer');const hands=[await point(giver,givePalm),await point(receiver,takePalm)];assert.ok(distance(...hands)<3,'hands meet before ownership transfers: '+distance(...hands));await capture('contact');
 const eating=await seek(eat.time+.4);assert.equal(eating.owner,receiver);assert.ok(eating.contact!==null&&+eating.contact<3);assert.equal(await opacity(giver,snack),0);assert.equal(await opacity(receiver,snack),1);assert.ok(distance(await point(receiver,takePalm),await point(receiver,snack))<1);assert.equal(await opacity(giver,toast),0);await capture('eat');
 assert.ok(await find(s=>s.phase==='',{from:eat.time,to:eat.time+15,step:.4}),'the share finishes');

 // Missed offer: disappointment, then a toss that leaves the giver's hand and lands.
 await start('share-missed');const sad=await first(s=>s.phase==='disappointed',{to:15});assert.ok(sad,'disappointed');assert.ok(!sad.events.some(e=>e.type==='notice'));const tosser=sad.giver;
 assert.ok(await peak(tosser,'camp-disappointed',sad.time,sad.time+.6)>.8);await capture('disappointed');
 const flying=await first(s=>s.phase==='toss'&&s.owner==='',{from:sad.time,to:sad.time+5,step:STEP*2});assert.ok(flying,'toss releases the snack');const before=await point(tosser,snack);await capture('toss');await seek(flying.time+.32);assert.ok(distance(before,await point(tosser,snack))>5,'snack flies');
 const landed=await find(s=>s.phase==='return',{from:flying.time,to:flying.time+4});assert.ok(landed);await seek(landed.time+.2);assert.equal(await opacity(tosser,snack),0);assert.equal(await opacity(tosser,toast),0);

 // A third camper calls out, then the receiver notices and takes the gift.
 await start('share-help');const help=await find(s=>s.events.some(e=>e.type==='help'),{to:12,step:.2});assert.ok(help,'help');const call=help.events.find(e=>e.type==='help'),caller=call.actors[0];assert.ok(![help.giver,help.receiver].includes(caller));
 assert.ok(await peak(caller,'camp-shout',call.time,call.time+1.1)>.4,'caller visibly shouts');await capture('help');
 assert.ok(await find(s=>s.owner===help.receiver,{from:help.time,to:help.time+10,step:.2}),'receiver takes the gift after the call');

 // Burn: brief startle on the camper who burned.
 await start('burn');const burnt=await find(s=>s.events.some(e=>e.type==='burn'),{to:1});assert.ok(burnt);const burn=burnt.events.find(e=>e.type==='burn'),id=burn.actors[0];
 const startle=await peaks(id,['camp-startle','camp-startle-eyes','camp-startle-mouth','camp-sweat'],burn.time,burn.time+.6);for(const [name,value] of Object.entries(startle))assert.ok(value>.6,name+' visible');await seek(burn.time+.36);await capture('burn');await seek(burn.time+1.4);assert.ok(await opacity(id,'camp-startle')<.01,'startle is brief');

 await page.setViewportSize({width:390,height:844});const footer=await page.locator('.demo-footer').boundingBox();assert.ok(footer.y+footer.height<=845);await page.screenshot({path:'test-results/story-mobile.png'});
 assert.deepEqual(errors,[]);console.log('Campfire story passed: offer, delayed notice, distant approach, actual hand contact, ownership, return, missed offer/toss, friend callout, burn reaction and mobile fit.');
}finally{await browser.close();}
