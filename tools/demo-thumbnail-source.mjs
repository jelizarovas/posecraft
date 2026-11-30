import {createHash} from 'node:crypto';
import {demoCatalog,createDemo} from '../examples/showcase.js';
import {SceneController} from '../src/scene.js';
import {EpisodeController} from '../src/episode.js';
import {renderSVG} from '../src/svg.js';

/** The largest gallery card box (CSS px) is 94×62; thumbnails are baked at twice that. */
export const thumbnailBox={width:188,height:124};

/** Pixel size of a baked thumbnail: the scene fitted inside `thumbnailBox` at its own aspect. */
export function thumbnailSize(source){
 const scale=Math.min(thumbnailBox.width/source.width,thumbnailBox.height/source.height);
 return {width:Math.round(source.width*scale),height:Math.round(source.height*scale)};
}

/**
 * First-frame SVG for every gallery scene and episode, exactly as the gallery used to draw
 * its cards. Renderer-local filter ids are numbered per call, so the hash ignores them.
 */
export function demoThumbnailSources(){
 return demoCatalog.filter(d=>d.kind!=='map').map(d=>{
  const doc=createDemo(d.id),episode=doc.kind==='episode',engine=episode?new EpisodeController(doc):new SceneController(doc),frame=engine.frame(0);
  const svg=renderSVG(episode?doc.scenes[frame.scene]:doc,frame);engine.dispose?.();
  const [,,,width,height]=svg.match(/viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/).map(Number);
  const hash=createHash('sha256').update(svg.replace(/pc-view-\d+-/g,'pc-view-')).digest('hex').slice(0,12);
  return {id:d.id,svg,hash,width,height};
 });
}

/**
 * Demos whose baked thumbnail no longer matches the current first frame: a changed SVG hash,
 * a changed size, or a missing or empty WebP. `manifest` is examples/demo-thumbnails.json;
 * `fileSize(id)` returns the WebP's byte size, or 0 when it is missing.
 */
export function staleThumbnails(sources,manifest,fileSize){
 return sources.filter(source=>{
  const entry=manifest[source.id],size=thumbnailSize(source);
  return !entry||entry.hash!==source.hash||entry.width!==size.width||entry.height!==size.height||!(fileSize(source.id)>0);
 }).map(source=>source.id);
}
