// Host-page bench for the day/night toggle on jelizarovas.com: a 1.6 s smoothstep
// tween of every numeric `night` input, sent with setInput at about 30 Hz.
import {mountIllustration} from '@posecraft/runtime';
import {illustrationFeatures} from '@posecraft/runtime/features';
import {createWwwzardHomeScene} from '../../examples/wwwzard-home.js';

const scene=createWwwzardHomeScene(),host=document.getElementById('host');
host.style.aspectRatio=`${scene.bounds.width} / ${scene.bounds.height}`;
const stepRate=Number(new URLSearchParams(location.search).get('stepRate'))||undefined;
const player=mountIllustration(host,scene,{...illustrationFeatures,label:'Night tween bench',...(stepRate?{stepRate}:{})});
const nightActors=scene.actors.filter(actor=>scene.packs[actor.pack].inputs?.night?.type==='number').map(actor=>actor.id);
let night=0,timer=0;
function tween(to,duration=1600){
  clearInterval(timer);const from=night,start=performance.now();
  return new Promise(resolve=>{timer=setInterval(()=>{const t=Math.min(1,(performance.now()-start)/duration),eased=t*t*(3-2*t);night=from+(to-from)*eased;for(const id of nightActors)player.setInput(id,'night',night);if(t>=1){clearInterval(timer);resolve();}},33);});
}
window.nightBench={player,tween,nightActors};
document.body.dataset.posecraftReady='true';
