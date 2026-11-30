import {compileSpritePuppet,drawSpriteFrame,sampleSpritePuppet,spriteAtlasDimensions,validateSpritePuppet} from './sprite-puppet.js';

const atlasCache=new Map();

async function decodeAtlasImage(src,expected){
  const img=new Image();
  img.decoding='async';
  img.src=src;
  if(typeof img.decode==='function'){
    await img.decode();
  }else if(!img.complete){
    await new Promise((resolve,reject)=>{
      img.onload=resolve;
      img.onerror=()=>reject(new Error('Failed to decode sprite puppet atlas image.'));
    });
  }
  if(img.naturalWidth!==expected.width||img.naturalHeight!==expected.height){
    throw new Error(`Atlas dimensions (${img.naturalWidth}x${img.naturalHeight}) do not match document (${expected.width}x${expected.height}).`);
  }
  return img;
}

function acquireSpriteAtlas(src,expected){
  // Key by declared dimensions too, so a document that reuses a src with a different
  // declared size decodes and checks it rather than borrowing a mismatched image.
  const key=expected.width+'x'+expected.height+' '+src;
  let entry=atlasCache.get(key);
  if(!entry){
    entry={src,refs:0,image:null,width:expected.width,height:expected.height,decodedBytes:expected.decodedBytes,promise:null};
    entry.promise=decodeAtlasImage(src,expected).then(image=>{
      entry.image=image;
      return image;
    },error=>{
      if(atlasCache.get(key)===entry)atlasCache.delete(key);
      throw error;
    });
    atlasCache.set(key,entry);
  }
  entry.refs++;
  let released=false;
  return {
    entry,
    release(){
      if(released)return;
      released=true;
      entry.refs=Math.max(0,entry.refs-1);
      if(entry.refs===0&&atlasCache.get(key)===entry)atlasCache.delete(key);
    },
  };
}

/** Report shared decoded sprite-puppet atlas entries currently held by mounted embeds. */
export function spriteAtlasCacheStats(){
  let totalRefs=0,decodedBytes=0;
  for(const entry of atlasCache.values()){totalRefs+=entry.refs;decodedBytes+=entry.decodedBytes;}
  return {entries:atlasCache.size,totalRefs,decodedBytes};
}

/**
 * Mount a validated sprite-puppet document into a host element (or existing canvas).
 * Multiple mounts referencing the same atlas src share one decoded image and one
 * skinned-tile cache, releasing the shared entry when the last embed disposes.
 */
export function mountSpritePuppet(element,document,{autoplay=true,reducedMotion='system',label,bindings,baked,maxDpr=2,time:initialTime=0,overrides:initialOverrides,focus:initialFocus=null,onFrame,onError}={}){
  if(!element||typeof element.ownerDocument!=='object')throw new TypeError('mountSpritePuppet requires a DOM element.');
  const rig=compileSpritePuppet(document,bindings);
  const doc=rig.doc;
  const expected=spriteAtlasDimensions(doc.atlas);
  const docRef=element.ownerDocument;
  const win=docRef.defaultView||globalThis;
  const ownsCanvas=element.tagName?.toUpperCase()!=='CANVAS';
  const canvas=ownsCanvas?docRef.createElement('canvas'):element;
  if(ownsCanvas){
    canvas.style.display='block';
    canvas.style.width='100%';
    canvas.style.height='100%';
    canvas.setAttribute('aria-label',String(label??doc.name));
    element.replaceChildren(canvas);
  }
  const ctx=canvas.getContext('2d');
  const media=typeof win.matchMedia==='function'?win.matchMedia('(prefers-reduced-motion: reduce)'):null;
  let reduced=reducedMotion==='system'?!!media?.matches:!!reducedMotion;
  let playing=!!autoplay;
  let time=Math.max(0,Math.min(doc.clip.duration,Number.isFinite(initialTime)?initialTime:0));
  let overrides=initialOverrides?{...initialOverrides}:{};
  let focus=initialFocus??null;
  let atlas=null,disposed=false,raf=0,previous=null,visible=true;

  function syncSize(){
    const dpr=Math.min(win.devicePixelRatio||1,maxDpr);
    const cssW=canvas.clientWidth||element.clientWidth||doc.bounds[2]*8;
    const cssH=canvas.clientHeight||element.clientHeight||doc.bounds[3]*8;
    const w=Math.max(1,Math.round(cssW*dpr)),h=Math.max(1,Math.round(cssH*dpr));
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  }

  function draw(){
    if(disposed||!atlas||!ctx)return;
    const focusedPiece=focus?rig.pieces.find(p=>p.id===focus):null;
    const span=focusedPiece?12*focusedPiece.size:0;
    const [left,top,bw,bh]=focusedPiece?[-span/2,-span/2,span,span]:doc.bounds;
    const fit=Math.min(canvas.width/bw,canvas.height/bh);
    const scale=focusedPiece?Math.min(fit,1.5*doc.atlas.tile/(.75*span)):fit;
    ctx.resetTransform();
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.setTransform(scale,0,0,scale,(canvas.width-scale*bw)/2-left*scale,(canvas.height-scale*bh)/2-top*scale);
    const pose=sampleSpritePuppet(rig,time,overrides).sort((a,b)=>a.depth-b.depth);
    const focused=focusedPiece&&pose.find(p=>p.id===focus);
    ctx.save();
    if(focused)ctx.translate(-focused.x,-focused.y);
    drawSpriteFrame(ctx,atlas,doc,pose,baked);
    ctx.restore();
    onFrame?.({time,playing:playing&&!reduced,reducedMotion:reduced});
  }

  const canRun=()=>!disposed&&!!atlas&&playing&&!reduced&&visible&&!docRef.hidden;

  function tick(now){
    raf=0;
    if(!canRun()){previous=null;return;}
    if(previous!==null){
      time+=Math.min((now-previous)/1000,.1);
      if(time>=doc.clip.duration){
        if(doc.clip.loop)time%=doc.clip.duration;
        else {time=doc.clip.duration;playing=false;}
      }
    }
    previous=now;
    draw();
    schedule();
  }

  function schedule(){
    if(canRun()){
      if(!raf)raf=win.requestAnimationFrame(tick);
    }else{
      if(raf){win.cancelAnimationFrame(raf);raf=0;}
      previous=null;
    }
  }

  const onPreference=()=>{
    if(reducedMotion!=='system')return;
    reduced=!!media?.matches;
    previous=null;
    schedule();
    draw();
  };
  const onVisibility=()=>{previous=null;schedule();};
  const resizeTarget=ownsCanvas?element:canvas;
  const resizeObserver=typeof win.ResizeObserver==='function'?new win.ResizeObserver(()=>{syncSize();draw();}):null;
  const intersectionObserver=typeof win.IntersectionObserver==='function'?new win.IntersectionObserver(entries=>{
    visible=entries[0].isIntersecting;
    if(!visible)previous=null;
    schedule();
  }):null;
  intersectionObserver?.observe(element);
  media?.addEventListener('change',onPreference);
  docRef.addEventListener('visibilitychange',onVisibility);

  const acquired=acquireSpriteAtlas(doc.atlas.src,expected);
  const ready=acquired.entry.promise.then(img=>{
    if(disposed)return;
    atlas=img;
    syncSize();
    resizeObserver?.observe(resizeTarget);
    draw();
    schedule();
  },error=>{
    if(disposed)return;
    onError?.(error);
    throw error;
  });
  // `ready` always rejects on a failed decode; with onError the host has been told, so
  // a caller that never awaits `ready` does not see an unhandled rejection.
  if(onError)ready.catch(()=>{});

  return {
    ready,
    get atlas(){return atlas;},
    get canvas(){return canvas;},
    get rig(){return rig;},
    get time(){return time;},
    get playing(){return playing&&!reduced;},
    get reducedMotion(){return reduced;},
    play(){
      if(disposed)return;
      playing=true;
      if(!doc.clip.loop&&time>=doc.clip.duration)time=0;
      previous=null;
      draw();
      schedule();
    },
    pause(){
      if(disposed)return;
      playing=false;
      schedule();
      draw();
    },
    seek(seconds){
      if(disposed)return;
      if(!Number.isFinite(seconds))throw new TypeError('Seek time must be finite.');
      time=Math.max(0,Math.min(doc.clip.duration,seconds));
      previous=null;
      draw();
    },
    setOverrides(nextOverrides={},nextFocus=focus){
      if(disposed)return;
      overrides={...nextOverrides};
      focus=nextFocus??null;
      draw();
    },
    dispose(){
      if(disposed)return;
      disposed=true;
      playing=false;
      schedule();
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      media?.removeEventListener('change',onPreference);
      docRef.removeEventListener('visibilitychange',onVisibility);
      acquired.release();
      atlas=null;
      if(ownsCanvas&&canvas.parentNode===element)canvas.remove();
    },
  };
}

const escapeHTML=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/** Generate a website integration snippet using `@posecraft/runtime/sprite-puppet`. */
export function createSpritePuppetEmbed(document,{label=document.name,elementId='posecraft-puppet',puppetURL='/puppets/puppet.web.json'}={}){
  const doc=validateSpritePuppet(document);
  const atlas=spriteAtlasDimensions(doc.atlas);
  const [,,w,h]=doc.bounds;
  const html=`<div id="${escapeHTML(elementId)}" aria-label="${escapeHTML(label)}"></div>`;
  const css=`#${elementId} { width: 100%; aspect-ratio: ${w} / ${h}; }\n#${elementId} canvas { display: block; width: 100%; height: 100%; }`;
  const code=`import { mountSpritePuppet, validateSpritePuppet } from '@posecraft/runtime/sprite-puppet';

const response = await fetch(${JSON.stringify(puppetURL)});
if (!response.ok) throw new Error(\`Puppet request failed: \${response.status}\`);
const puppet = validateSpritePuppet(await response.json());
const player = mountSpritePuppet(document.getElementById(${JSON.stringify(elementId)}), puppet, {
  label: ${JSON.stringify(String(label))},
  onError: error => console.error(error),
});
await player.ready;
// Call player.dispose() when the host element is removed.
`;
  return {packageEntries:['@posecraft/runtime/sprite-puppet'],atlas,html,css,code};
}
