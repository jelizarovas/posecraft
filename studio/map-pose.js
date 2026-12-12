import './map-pose.css';
import {poseActions,samplePose,sculptRegions,villagerDesigns} from '../src/map-pose.js';
import {characterLoader} from '../src/map-character-loader.js';

export async function editPose(map,actor,commit){
  const profile=structuredClone(actor.motion),cow=profile.rig==='cow';
  profile.poses??={};
  const regions=sculptRegions[profile.rig];
  let design=actor.appearance?.design;
  const dialog=document.createElement('dialog');
  dialog.className='pose-sheet';dialog.setAttribute('aria-labelledby','pose-title');
  function slider(name,label,shape=false){
    return `<label>${label} <output></output><input name="${name}" type="range" min="${shape?85:-30}" max="${shape?115:30}"></label>`;
  }
  dialog.innerHTML=`<header><h1 id="pose-title"></h1><label ${design?'':'hidden'}>Design <select name="design" disabled></select></label></header>
    <div class="pose-work">
      <div class="pose-stage"><canvas width="128" height="176" aria-label="Live rig preview"></canvas>
        <label>View <select name="angle" autofocus aria-label="Viewing angle"></select></label></div>
      <div><div class="pose-modes"><button data-mode="pose" aria-pressed="true">Pose</button><button data-mode="sculpt" aria-pressed="false">Sculpt</button></div>
      <div class="pose-controls" data-panel="pose">
        <strong>Proportions</strong>${slider('head','Head size',true)}${slider('width',cow?'Body width':'Chest width',true)}
        <strong>Pose offsets</strong>${slider('nod','Nod')}${slider('turn','Head turn')}${slider('swing',cow?'Tail sway':'Arm swing')}
      </div>
      <div class="pose-controls" data-panel="sculpt" hidden>
        ${Object.entries(regions).map(([name,label])=>`<label>${label} <output></output><input type="range" name="${name}" min="-25" max="25" value="0"></label>`).join('')}
        <button data-clear-shape>Reset sculpt</button>
      </div></div>
    </div>
    <div class="pose-transport"><select name="clip" aria-label="Motion"></select><button data-play>Play</button>
      <input type="range" name="time" aria-label="Cycle progress" min="0" max="100" value="50"><output data-time></output></div>
    <div class="pose-keys"></div><p role="status">Loading rig…</p>
    <footer><button data-remove>Delete key</button><button data-reset>Reset clip</button>
      <button data-cancel>Cancel</button><button data-apply disabled>Apply</button></footer>`;
  const find=selector=>dialog.querySelector(selector),field=name=>find(`[name="${name}"]`);
  const clip=field('clip'),time=field('time'),angle=field('angle'),play=find('[data-play]');
  const status=find('[role=status]'),canvas=find('canvas'),context=canvas.getContext('2d');
  const channels=['nod','turn','swing'];
  for(const name of villagerDesigns)field('design').add(new Option(name[0].toUpperCase()+name.slice(1),name,false,name===design));
  for(const button of dialog.querySelectorAll('[data-mode]'))button.onclick=()=>{
    for(const mode of dialog.querySelectorAll('[data-mode]'))mode.setAttribute('aria-pressed',String(mode===button));
    for(const panel of dialog.querySelectorAll('[data-panel]'))panel.hidden=panel.dataset.panel!==button.dataset.mode;
    draw();
  };
  find('h1').textContent=actor.name||actor.id;
  for(const action of poseActions[profile.rig])clip.add(new Option(action[0].toUpperCase()+action.slice(1),action));
  for(let degrees=0;degrees<360;degrees+=45)angle.add(new Option(`${degrees}°`,degrees));
  const preview={...actor,motion:profile};
  let atlas,frameId,started;
  function pause(){
    cancelAnimationFrame(frameId);started=undefined;play.textContent='Play';
  }
  const keys=()=>profile.poses[clip.value]??[];
  const current=()=>keys().find(key=>key.at===time.valueAsNumber);
  function markers(){
    find('.pose-keys').replaceChildren(...keys().map(key=>{
      const button=document.createElement('button');button.textContent=`◆ ${key.at}%`;
      button.onclick=()=>{pause();time.value=key.at;draw();};
      return button;
    }));
  }
  function show(name,value,disabled=false){
    const control=field(name);control.value=Math.round(value);control.disabled=disabled;
    control.previousElementSibling.value=control.value+(channels.includes(name)?'°':'%');
    control.setAttribute('aria-valuetext',control.previousElementSibling.value);
  }
  function refreshShape(){
    for(const name of Object.keys(regions))show(name,profile.sculpt?.[name]??0);
    atlas?.sculpt(actor.id);draw();
  }
  for(const name of Object.keys(regions))field(name).oninput=()=>{
    profile.sculpt??={};profile.sculpt[name]=field(name).valueAsNumber;refreshShape();
  };
  find('[data-clear-shape]').onclick=()=>{delete profile.sculpt;refreshShape();};
  field('design').onchange=()=>{design=field('design').value;atlas.sculpt(actor.id,design);draw();};
  function draw(){
    const at=time.valueAsNumber,progress=at/100,locked=!at||at===100||(!current()&&keys().length>=24);
    const pose=samplePose(keys(),progress);
    for(const name of channels)show(name,pose[name],locked);
    for(const name of ['head','width'])show(name,profile[name]??100);
    find('[data-time]').value=`${at}%`;
    find('[data-remove]').disabled=!current();find('[data-reset]').disabled=!keys().length;
    if(!atlas)return;
    status.textContent=!find('[data-panel=sculpt]').hidden?'Sculpt changes the mesh across all poses. Rotate the view to check the silhouette.':locked?(!at||at===100?'Endpoints match the original pose.':'24 keys reached. Select a key to edit.'):'Moving a pose slider records a key. Preview runs at one cycle per second.';
    const jumping=clip.value==='jump';
    Object.assign(preview,{facing:Number(angle.value)*Math.PI/180,walking:!jumping,running:clip.value==='run',phase:progress*2*Math.PI,jumping,jumpProgress:progress});
    atlas.prepare([preview],false,2,0,null,true);
    const frame=atlas.frame(actor.id);
    context.clearRect(0,0,128,176);context.drawImage(frame.image,frame.x,frame.y,128,176,0,0,128,176);
  }
  function tick(now){
    time.value=Math.floor((now-started)%1000/10);draw();frameId=requestAnimationFrame(tick);
  }
  play.onclick=()=>{
    if(started!==undefined)return pause();
    started=performance.now()-time.valueAsNumber*10;play.textContent='Pause';frameId=requestAnimationFrame(tick);
  };
  time.oninput=()=>{pause();draw();};angle.onchange=draw;
  clip.onchange=()=>{pause();markers();draw();};
  for(const name of ['head','width'])field(name).oninput=()=>{profile[name]=field(name).valueAsNumber;draw();};
  for(const name of channels)field(name).oninput=()=>{
    pause();let key=current();
    if(!key){
      const track=profile.poses[clip.value]??=[];
      key={at:time.valueAsNumber,...samplePose(track,time.valueAsNumber/100)};
      track.push(key);track.sort((first,second)=>first.at-second.at);markers();
    }
    key[name]=field(name).valueAsNumber;draw();
  };
  find('[data-remove]').onclick=()=>{pause();profile.poses[clip.value]=keys().filter(key=>key.at!==time.valueAsNumber);markers();draw();};
  find('[data-reset]').onclick=()=>{pause();delete profile.poses[clip.value];markers();draw();};
  find('[data-cancel]').onclick=()=>dialog.close();
  find('[data-apply]').onclick=()=>{if(commit(profile,design))dialog.close();else status.textContent='Could not apply pose. Check the map.';};
  document.addEventListener('visibilitychange',pause);
  dialog.onclose=()=>{pause();document.removeEventListener('visibilitychange',pause);atlas?.dispose();dialog.remove();};
  document.body.append(dialog);dialog.showModal();markers();refreshShape();
  function unavailable(){pause();play.disabled=true;field('design').disabled=true;atlas=null;status.textContent='Preview unavailable. Check WebGL and model access.';}
  try{
    const loaded=await characterLoader({actors:[preview]},false,true)(map,unavailable);
    if(!dialog.open){loaded.dispose();return;}
    atlas=loaded;draw();find('[data-apply]').disabled=false;field('design').disabled=!design;
  }catch(error){atlas?.dispose();unavailable();console.error(error);}
}
