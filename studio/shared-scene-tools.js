// Shared scene sets in Studio: open libraries + overlays, edit one resolved scene at a time and commit the edit
// either to the shared library (every scene that inherits it changes) or to that scene's overlay (a patch).
// The authoring module loads only when a set is opened or restored.
const authoring=()=>import('../src/scene-overlay-authoring.js');
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const title=name=>name.replace(/^wwwzard-?/,'').replace(/[-.]/g,' ').trim()||'home';

/** `load(doc)` replaces Studio's document (main.js calls `loaded()` from it); `backup(doc)` keeps the replaced draft. */
export function createSharedSceneTools({host,input,getDocument,load,backup=()=>{},notify,download,storage=globalThis.localStorage,storageKey,environment=globalThis}){
 let api=null,workspace=null,active=null,baseline=null,target='overlay',unsaved=false,loading=false;
 // `changes` counts workspace changes, so an export only marks the set saved if nothing changed while it wrote.
 // `epoch` counts document replacements, so a restore that finishes late never replaces newer work.
 let changes=0,epoch=0,lastError='';
 const panel=document.createElement('section');
 panel.id='shared-scenes';panel.className='shared-scenes hidden';panel.setAttribute('aria-label','Shared scenes');
 host.after(panel);
 const pending=()=>!!(workspace&&api.hasSceneEdits(baseline,getDocument()));
 function store(){
  if(!workspace){try{storage.removeItem(storageKey);}catch{}return;}
  try{storage.setItem(storageKey,JSON.stringify({set:api.saveSharedScenes(workspace),active,target,unsaved}));}catch{notify('Storage full. Save the shared scene set to keep its changes.');}
 }
 function render(){
  panel.classList.toggle('hidden',!workspace);
  if(!workspace){panel.replaceChildren();return;}
  const refs=api.sharedSceneReferences(workspace,active),libraries=Object.keys(refs);
  const users=libraries.map(id=>`${id} (${api.scenesUsingLibrary(workspace,id).length} scenes, ${workspace.libraries[id].hash})`).join(' · ');
  panel.innerHTML=`<strong>Shared scenes</strong><label>Scene <select id="shared-scene" aria-label="Shared scene">${api.sharedSceneNames(workspace).map(name=>`<option value="${esc(name)}" ${name===active?'selected':''}>${esc(title(name))} · ${esc(name)}.overlay.json</option>`).join('')}</select></label><label>Edits go to <select id="shared-target" aria-label="Commit edits to"><option value="overlay" ${target==='overlay'?'selected':''}>This scene only (overlay patch)</option><option value="library" ${target==='library'?'selected':''}>Shared library (every scene)</option></select></label><button id="shared-commit" class="text-button">Commit edits</button><button id="shared-save" class="text-button">Save set</button><button id="shared-export" class="text-button">Export files</button><button id="shared-close" class="text-button">Close set</button><span id="shared-status" class="caption" role="status"></span><span class="caption shared-libraries">${esc(users||'No libraries')}</span>`;
  panel.querySelector('#shared-scene').onchange=e=>switchTo(e.target.value);
  panel.querySelector('#shared-target').onchange=e=>{target=e.target.value;store();update();};
  panel.querySelector('#shared-commit').onclick=()=>commit();
  panel.querySelector('#shared-save').onclick=()=>save();
  panel.querySelector('#shared-export').onclick=()=>exportFiles();
  panel.querySelector('#shared-close').onclick=()=>close();
  update();
 }
 function update(){
  const status=panel.querySelector('#shared-status');if(!status)return;
  const edits=pending();
  status.textContent=(edits?'Uncommitted edits':'No uncommitted edits')+(unsaved?' · set not saved':'');
  panel.querySelector('#shared-commit').disabled=!edits;
  panel.dataset.pending=String(edits);panel.dataset.unsaved=String(unsaved);
 }
 function show(name){active=name;baseline=api.resolveSharedScene(workspace,name);loading=true;try{load(structuredClone(baseline));}finally{loading=false;}store();render();}
 /** Commit Studio's edits of the active scene. Returns false when the commit was refused. */
 function commit({quiet=false}={}){
  if(!workspace)return true;
  if(!pending()){if(!quiet)notify('No edits to commit.');return true;}
  let result;
  try{result=api.commitSharedSceneEdit(workspace,active,getDocument(),{target,baseline});}catch(error){lastError=error.message;notify(error.message);return false;}
  workspace=result.workspace;baseline=api.resolveSharedScene(workspace,active);unsaved=true;changes++;store();render();
  const scenes=result.changedScenes.map(title).join(', ')||'none';
  notify(target==='library'
   ?(result.changedLibraries.length?`Shared library ${result.changedLibraries.join(', ')} updated. Scenes changed: ${scenes}.${result.sceneOnly?' Edits the library does not define stay in this scene’s overlay.':''}`:`No shared library value changed; the edit stays in ${active}.overlay.json.`)
   :`Stored in ${active}.overlay.json as a patch. Scenes changed: ${scenes}.`);
  return true;
 }
 // A commit that is refused must not trap the user in the scene: they can stay and fix the edit, or leave with the
 // uncommitted scene downloaded first, so nothing is lost.
 function leave(){
  if(commit({quiet:true}))return true;
  const file=`${active}-uncommitted.posecraft.json`;
  if(!(environment.confirm?.(`These edits could not be committed: ${lastError}\n\nLeave this scene anyway? The edited scene is downloaded as ${file} first. Cancel keeps the edits here.`)))return false;
  download(file,JSON.stringify(getDocument(),null,2));
  return true;
 }
 function switchTo(name){if(name===active)return;if(!leave()){render();return;}show(name);}
 async function open(files){
  // Only a successful open replaces the document; one that a newer open or load overtook while reading is dropped.
  const started=epoch;
  try{
   api=await authoring();
   const parsed=await Promise.all([...files].map(async file=>{if(file.size>5000000)throw new Error(`${file.name} exceeds 5 MB.`);try{return {name:file.name,doc:JSON.parse(await file.text())};}catch{throw new Error(`${file.name} is not JSON.`);}}));
   const opened=api.openSharedScenes(parsed);
   if(epoch!==started){notify('Another project opened while these files were loading, so they were not opened.');return false;}
   epoch++;
   if(workspace&&unsaved)download('shared-scenes-before-open.posecraft-shared.json',JSON.stringify(api.saveSharedScenes(workspace)));
   backup(getDocument());
   workspace=opened.workspace;unsaved=false;target='overlay';changes++;
   show(api.sharedSceneNames(workspace)[0]);
   notify(`Opened ${api.sharedSceneNames(workspace).length} shared scenes and ${Object.keys(workspace.libraries).length} libraries.${opened.skipped.length?` Skipped ${opened.skipped.join(', ')}.`:''}`);
   return true;
  }catch(error){notify(error.message);return false;}
 }
 function save(){
  if(!commit({quiet:true}))return false;
  download(`${Object.keys(workspace.libraries)[0]?.split('.')[0]||'shared'}.posecraft-shared.json`,JSON.stringify(api.saveSharedScenes(workspace),null,2));
  unsaved=false;store();update();notify('Shared scene set saved. Open it again with More › Open shared scenes.');return true;
 }
 async function exportFiles(){
  if(!commit({quiet:true}))return false;
  let files;try{files=api.exportSharedScenes(workspace);}catch(error){notify(error.message);return false;}
  const exported=changes,set=workspace;
  try{
   if(typeof environment.showDirectoryPicker==='function'){
    const dir=await environment.showDirectoryPicker({mode:'readwrite'});
    for(const [name,text] of Object.entries(files)){const handle=await dir.getFileHandle(name,{create:true}),writable=await handle.createWritable();try{await writable.write(text);await writable.close();}catch(error){try{await writable.abort();}catch{}throw error;}}
   }else for(const [name,text] of Object.entries(files))download(name,text);
  }catch(error){if(error?.name!=='AbortError')notify(error.message);return false;}
  // Commits made while the files were written are not in this export.
  if(workspace===set&&changes===exported){unsaved=false;store();update();}
  notify(`Exported ${Object.keys(files).length} files: libraries, overlays and resolved scenes.`);return true;
 }
 function close(){
  if(!workspace)return;
  if(pending()&&!leave())return;
  if(unsaved)download('shared-scenes-backup.posecraft-shared.json',JSON.stringify(api.saveSharedScenes(workspace)));
  epoch++;changes++;workspace=null;active=null;baseline=null;unsaved=false;store();render();notify('Shared scene set closed. Studio keeps the current scene as an ordinary draft.');
 }
 return {
  open,commit,save,export:exportFiles,close,update,
  state:()=>({active,target,unsaved,pending:pending(),workspace}),
  /** Studio replaced its document. Any load this module did not start closes the set (after a backup if unsaved). */
  loaded(){if(loading)return;epoch++;if(!workspace)return;changes++;const keep=workspace;workspace=null;if(unsaved)download('shared-scenes-backup.posecraft-shared.json',JSON.stringify(api.saveSharedScenes(keep)));active=null;baseline=null;unsaved=false;store();render();},
  /** Restore the set saved with the recovery draft, if the draft is still its active scene. */
  async restore(){
   let saved;try{saved=JSON.parse(storage.getItem(storageKey)||'null');}catch{saved=null;}
   if(!saved)return false;
   const started=epoch;
   try{
    api=await authoring();
    // The draft was replaced or another set opened while this loaded: keep a backup of unsaved work, then drop it.
    if(epoch!==started){
     if(saved.unsaved)download('shared-scenes-backup.posecraft-shared.json',JSON.stringify(saved.set));
     // A set opened meanwhile has already stored itself.
     if(!workspace)try{storage.removeItem(storageKey);}catch{}
     return false;
    }
    const opened=api.openSharedScenes([{name:'recovery',doc:saved.set}]).workspace,scene=api.resolveSharedScene(opened,saved.active);
    if(scene.id!==getDocument().id)throw new Error('draft changed');
    workspace=opened;active=saved.active;baseline=scene;target=saved.target==='library'?'library':'overlay';unsaved=!!saved.unsaved;changes++;render();return true;
   }catch{
    // The recovery set no longer matches the draft (or cannot be read): back it up before dropping it.
    if(!workspace&&epoch===started){if(saved.unsaved)download('shared-scenes-backup.posecraft-shared.json',JSON.stringify(saved.set));try{storage.removeItem(storageKey);}catch{}}
    return false;
   }
  },
  wire(){input.onchange=async e=>{if(e.target.files.length)await open(e.target.files);e.target.value='';};}
 };
}
