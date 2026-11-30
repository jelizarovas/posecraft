import {createHash} from 'node:crypto';
import {demoCatalog,createDemo} from '../examples/showcase.js';
import {SceneController} from '../src/scene.js';
import {EpisodeController} from '../src/episode.js';
import {renderSVG} from '../src/svg.js';

/** The largest gallery card box (CSS px) is 94×62; thumbnails are baked at twice that. */
export const thumbnailBox={width:188,height:124};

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
