import {IllustrationController} from './illustration-core.js';
import {renderSVG} from './svg.js';

// A scene poster is the first frame mountIllustration paints, as static SVG: the
// initial states at t=0 with the scene's saved inputs. It is drawn by the runtime's own
// renderSVG and controller; this module only removes runtime-only markup and merges the
// light and dark renders. It accepts any complete, valid scene document, so a scene
// resolved from shared character and room data can be passed in unchanged.

const ENTITY={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
const decode=value=>value.replace(/&(?:#x([\da-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi,(_,hex,dec,name)=>hex?String.fromCodePoint(parseInt(hex,16)):dec?String.fromCodePoint(Number(dec)):ENTITY[name.toLowerCase()]);
const escapeAttribute=value=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
const escapeText=value=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

/** Parse the markup renderSVG (or a browser serializing its DOM) produces. */
export function parsePosterMarkup(markup){
  const root={tag:'#root',attrs:[],children:[]},stack=[root];
  const token=/<!--[\s\S]*?-->|<\/([\w:-]+)\s*>|<([\w:-]+)((?:\s+[\w:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let match,consumed=0;
  while((match=token.exec(markup))){
    if(match.index!==consumed)throw new Error(`Unsupported SVG markup at ${consumed}.`);
    consumed=token.lastIndex;
    const [all,close,open,attributes,selfClosing,text]=match,parent=stack.at(-1);
    if(all.startsWith('<!--'))continue;
    if(text!==undefined){if(text.trim())parent.children.push({text:decode(text)});continue;}
    if(close){if(parent.tag!==close)throw new Error(`Mismatched </${close}>.`);stack.pop();continue;}
    const node={tag:open,attrs:[...attributes.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(([,key,a,b])=>[key,decode(a??b)]),children:[]};
    parent.children.push(node);if(!selfClosing)stack.push(node);
  }
  if(consumed!==markup.length||stack.length!==1)throw new Error('Incomplete SVG markup.');
  return root;
}

export function serializePosterMarkup(node){
  if(node.text!==undefined)return escapeText(node.text);
  const inner=node.children.map(serializePosterMarkup).join('');
  if(node.tag==='#root')return inner;
  const attrs=node.attrs.map(([key,value])=>` ${key}="${escapeAttribute(value)}"`).join('');
  return inner?`<${node.tag}${attrs}>${inner}</${node.tag}>`:`<${node.tag}${attrs}/>`;
}

const attr=(node,key)=>node.attrs?.find(([name])=>name===key)?.[1];
const walk=(node,visit)=>{visit(node);for(const child of node.children||[])walk(child,visit);};
const references=root=>{const ids=new Set();walk(root,node=>{for(const [key,value] of node.attrs||[]){if((key==='href'||key==='xlink:href')&&value.startsWith('#'))ids.add(value.slice(1));for(const m of value.matchAll(/url\(#([^)]+)\)/g))ids.add(m[1]);}if(node.tag==='style')for(const child of node.children)for(const m of (child.text||'').matchAll(/url\(#([^)]+)\)/g))ids.add(m[1]);});return ids;};
const hasId=node=>!!attr(node,'id')||(node.children||[]).some(hasId);

// Attributes only scripts, assistive technology or pointer input read. The root keeps
// its accessible name.
function stripRuntime(node,isRoot=true){
  node.attrs=node.attrs.filter(([key])=>!key.startsWith('data-')&&key!=='pointer-events'&&!(key==='aria-hidden'||(!isRoot&&(key==='role'||key==='aria-label'))));
  node.children=node.children.filter(child=>child.tag!=='title').map(child=>child.text!==undefined?child:stripRuntime(child,false));
  return node;
}
// Short, deterministic ids in document order. The same scene and options give the same
// names, and several posters with distinct prefixes can share a page.
function renameIds(root,idPrefix){
  const names=new Map();walk(root,node=>{const id=attr(node,'id');if(id!==undefined&&!names.has(id))names.set(id,`${idPrefix}-${names.size.toString(36)}`);});
  const swap=value=>value.replace(/url\(#([^)]+)\)/g,(all,id)=>names.has(id)?`url(#${names.get(id)})`:all);
  walk(root,node=>{if(node.attrs)node.attrs=node.attrs.map(([key,value])=>[key,key==='id'?names.get(value):(key==='href'||key==='xlink:href')&&value.startsWith('#')&&names.has(value.slice(1))?'#'+names.get(value.slice(1)):swap(value)]);});
}
function dropUnreferencedIds(root){const used=references(root);walk(root,node=>{if(node.attrs)node.attrs=node.attrs.filter(([key,value])=>key!=='id'||used.has(value));});}
// Remove subtrees that cannot paint: display="none" without referenced ids, and empty
// groups that carry no effect a reference or filter region could still draw.
function prune(node){
  if(!node.children)return true;
  node.children=node.children.filter(child=>{if(child.text!==undefined)return true;if(attr(child,'display')==='none'&&!hasId(child))return false;prune(child);return !((child.tag==='g'||child.tag==='defs')&&!child.children.length&&!attr(child,'id')&&!attr(child,'filter'));});
  return true;
}
function canonical(markup,{idPrefix,label}){
  const root=parsePosterMarkup(markup),svg=root.children.find(child=>child.tag==='svg');
  if(!svg)throw new Error('Expected an SVG root.');
  stripRuntime(svg);if(label!==undefined)svg.attrs=svg.attrs.map(([key,value])=>[key,key==='aria-label'?label:value]);
  renameIds(svg,idPrefix);return svg;
}
// Remove attributes that equal what the element would paint without them: initial values
// of non-inherited properties, default gradient geometry and stroke settings of unstroked
// leaves. visibility="visible" is kept: unlike inheriting, it shows through host CSS that
// hides an ancestor, and the poster must react to host CSS exactly as the runtime does.
function simplify(svg){
  const isLeaf=node=>!node.children.some(child=>child.tag);
  let inheritedStroke=false;walk(svg,node=>{if(node.attrs&&(!isLeaf(node)||node.tag==='use')&&(attr(node,'stroke')!==undefined||/stroke/.test(attr(node,'style')||'')))inheritedStroke=true;});
  const visit=node=>{
    const unstroked=isLeaf(node)&&attr(node,'stroke')==='none';
    node.attrs=node.attrs.filter(([key,value])=>!(
      key==='display'&&value==='inline'||key==='opacity'&&value==='1'||key==='transform'&&!value.trim()||key==='clipPathUnits'&&value==='userSpaceOnUse'
      ||node.tag==='linearGradient'&&attr(node,'gradientUnits')===undefined&&attr(node,'href')===undefined&&((key==='x1'||key==='y1'||key==='y2')&&value==='0'||key==='x2'&&value==='1')
      ||node.tag==='stop'&&key==='offset'&&value==='0'
      ||unstroked&&(key==='stroke-width'||key==='stroke-linejoin'||key==='stroke-linecap'||key==='stroke'&&!inheritedStroke)));
    for(const child of node.children)if(child.tag)visit(child);
  };
  visit(svg);
}
// Pruning can orphan an id that only a hidden group referenced; repeat until stable.
function finish(svg){for(let before='';;){simplify(svg);dropUnreferencedIds(svg);prune(svg);const after=serializePosterMarkup(svg);if(after===before)return svg;before=after;}}
const sortAttributes=node=>{if(node.attrs)node.attrs.sort(([a],[b])=>a<b?-1:a>b?1:0);for(const child of node.children||[])sortAttributes(child);return node;};

/** Normalize a renderSVG string, or a mounted runtime's serialized SVG, to poster form. */
export function canonicalPosterSVG(markup,{idPrefix='pc-poster',label,sorted=false}={}){
  const svg=finish(canonical(markup,{idPrefix,label}));
  return serializePosterMarkup(sorted?sortAttributes(svg):svg);
}

/** The default idPrefix, shared by the API, Studio and the CLI: "pc-" and the scene id. */
export const scenePosterPrefix=document=>('pc-'+String(document.id??'scene').replace(/[^\w-]+/g,'-')).slice(0,64);

const themeActors=(document,input)=>document.actors.filter(actor=>document.packs[actor.pack]?.inputs?.[input]?.type==='number').map(actor=>actor.id);

/** The initial frame exactly as mountIllustration first paints it. `inputs` applies host
 * actor inputs before the first frame, as a host does on mount: {actor:{name:value}}. */
export function scenePosterFrame(document,{providers={},inputs={}}={}){
  const controller=new IllustrationController(document,{...providers,checkpoints:false});
  for(const [actor,values] of Object.entries(inputs))for(const [name,value] of Object.entries(values))controller.setInput(actor,name,value);
  return {document:controller.document,frame:controller.frame()};
}

function renderVariant(document,{providers,inputs,label}){
  const {document:scene,frame}=scenePosterFrame(document,{providers,inputs});
  return renderSVG(scene,frame,{label:label??scene.name,validated:true});
}

const CSS_PROPERTIES=new Set(['fill','stroke','opacity','fill-opacity','stroke-opacity','stop-color','stop-opacity','visibility','display']);
// Elements that display:none removes from painting, so a per-theme copy can be toggled.
const TOGGLEABLE=new Set(['path','rect','circle','ellipse','line','polyline','polygon','use','image','text']);
// Content drawn through a reference. display does not remove a <stop>, and clip, mask and
// filter content is not toggled here, so inside these only paint values may change.
const REFERENCED_CONTENT=new Set(['linearGradient','radialGradient','pattern','filter','mask','clipPath','marker','symbol']);
const PAINT=new Set(['fill','stroke','opacity','fill-opacity','stroke-opacity','stop-color','stop-opacity']);
class PosterThemeError extends Error {}

// Align the light and dark trees. Paint differences become custom properties; a leaf shape
// whose geometry differs is emitted once per theme and the other copy is hidden.
function mergeThemes(light,dark,vars,idPrefix){
  const variable=(a,b)=>{const key=a+'\n'+b;if(!vars.has(key))vars.set(key,{name:`--${idPrefix}-${vars.size.toString(36)}`,light:a,dark:b});return `var(${vars.get(key).name})`;};
  const merge=(a,b,referenced)=>{
    if(a.text!==undefined||b.text!==undefined){if(a.text!==b.text)throw new PosterThemeError('Text differs between themes.');return [a];}
    if(a.tag!==b.tag||a.children.length!==b.children.length||a.attrs.length!==b.attrs.length||a.attrs.some(([key],i)=>b.attrs[i][0]!==key))throw new PosterThemeError(`Theme changes the structure of <${a.tag}>.`);
    if(attr(a,'style')!==undefined)throw new PosterThemeError('Rendered SVG already uses inline styles.');
    const changed=a.attrs.filter(([key,value],i)=>b.attrs[i][1]!==value).map(([key])=>key);
    if(referenced&&changed.some(key=>!PAINT.has(key)))throw new PosterThemeError(`Theme changes ${changed.join(', ')} of <${a.tag}> inside a gradient, pattern, filter, mask or clip; emit theme variants instead.`);
    if(changed.some(key=>!CSS_PROPERTIES.has(key))){
      if(a.children.length||attr(a,'id')||!TOGGLEABLE.has(a.tag))throw new PosterThemeError(`Theme changes ${changed.join(', ')} of <${a.tag}>; emit theme variants instead.`);
      return [[a,'inline','none'],[b,'none','inline']].filter(([node])=>attr(node,'display')!=='none').map(([node,shown,hidden])=>({tag:node.tag,attrs:[...node.attrs.filter(([key])=>key!=='display'),['style',`display:${variable(shown,hidden)}`]],children:[]}));
    }
    const styles=changed.map(key=>`${key}:${variable(attr(a,key),attr(b,key))}`),inside=referenced||REFERENCED_CONTENT.has(a.tag);
    return [{tag:a.tag,attrs:[...a.attrs.filter(([key])=>!changed.includes(key)),...(styles.length?[['style',styles.join(';')]]:[])],children:a.children.flatMap((child,i)=>merge(child,b.children[i],inside))}];
  };
  return merge(light,dark,false)[0];
}

/** Resolve a theme-merged poster to the static SVG one theme displays. Used to verify
 * that the merged file paints the same as each theme's direct render. */
export function resolvePosterTheme(markup,theme,{sorted=false}={}){
  const root=parsePosterMarkup(markup),svg=root.children.find(child=>child.tag==='svg'),style=svg.children.find(child=>child.tag==='style');
  const values=new Map();
  if(style){const css=style.children.map(child=>child.text).join(''),blocks=[...css.matchAll(/([^{}]+)\{([^}]*)\}/g)];for(const [index,[, ,body]] of blocks.entries())if(index===0||theme==='dark')for(const [,name,value] of body.matchAll(/(--[\w-]+):([^;]*)/g))values.set(name,value);svg.children=svg.children.filter(child=>child!==style);}
  svg.attrs=svg.attrs.filter(([key])=>key!=='class');
  walk(svg,node=>{const css=attr(node,'style');if(css===undefined)return;node.attrs=node.attrs.filter(([key])=>key!=='style');for(const rule of css.split(';')){const [key,value]=rule.split(':'),resolved=value.replace(/var\((--[\w-]+)\)/,(_,name)=>values.get(name));node.attrs.push([key,resolved]);}});
  finish(svg);return serializePosterMarkup(sorted?sortAttributes(svg):svg);
}

/**
 * Render a scene's first frame as a static, script-free SVG poster.
 * `providers` are the feature providers mountIllustration needs (see illustrationProviders
 * in illustration-entry.js). `theme.input` names a numeric actor input; when the scene has
 * one, the light and dark values are merged into one SVG whose themed paint follows the
 * nearest ancestor matching `theme.lightSelector` or `theme.darkSelector`. When a theme
 * changes more than paint, only the two static variants are returned.
 */
export function renderScenePoster(document,{providers={},idPrefix=scenePosterPrefix(document),label,inputs={},theme={}}={}){
  const {input='night',light=0,dark=1,...selectors}=theme===false?{}:theme;
  const themed=theme===false?[]:themeActors(document,input);
  const withTheme=value=>{const merged=structuredClone(inputs);for(const actor of themed)merged[actor]={...merged[actor],[input]:value};return merged;};
  const render=value=>renderVariant(document,{providers,inputs:withTheme(value),label});
  if(!themed.length){const svg=serializePosterMarkup(finish(canonical(render(undefined),{idPrefix:checkPrefix(idPrefix),label})));return {mode:'static',svg,variants:{light:svg},actors:[],idPrefix};}
  return {...mergeScenePosterThemes(render(light),render(dark),{idPrefix,label,...selectors}),actors:themed,idPrefix};
}

const checkPrefix=idPrefix=>{if(!/^[a-zA-Z][\w-]{0,63}$/.test(idPrefix))throw new Error('idPrefix must start with a letter and use letters, digits, - or _.');return idPrefix;};

/** Merge a scene's light and dark renderSVG output into one poster. Themed paint becomes
 * custom properties named --<idPrefix>-N, set on the root and on every element matching
 * the light or dark selector, so the nearest such ancestor decides by inheritance. */
export function mergeScenePosterThemes(lightMarkup,darkMarkup,{idPrefix='pc-poster',label,lightSelector='[data-theme=light]',darkSelector='[data-theme=dark]'}={}){
  checkPrefix(idPrefix);
  for(const selector of [lightSelector,darkSelector])if(typeof selector!=='string'||!selector.trim()||/[{}<;]/.test(selector))throw new Error('lightSelector and darkSelector must be plain CSS selectors.');
  const lightTree=canonical(lightMarkup,{idPrefix,label}),darkTree=canonical(darkMarkup,{idPrefix,label});
  const variants={light:serializePosterMarkup(finish(structuredClone(lightTree))),dark:serializePosterMarkup(finish(structuredClone(darkTree)))};
  if(variants.light===variants.dark)return {mode:'static',svg:variants.light,variants};
  const vars=new Map();let merged;
  try{merged=mergeThemes(lightTree,darkTree,vars,idPrefix);}catch(error){if(error instanceof PosterThemeError)return {mode:'variants',svg:null,variants,reason:error.message};throw error;}
  const entries=[...vars.values()],css=`:root,${lightSelector}{${entries.map(v=>`${v.name}:${v.light}`).join(';')}}${darkSelector}{${entries.map(v=>`${v.name}:${v.dark}`).join(';')}}`;
  merged.children.unshift({tag:'style',attrs:[],children:[{text:css}]});
  return {mode:'css',svg:serializePosterMarkup(finish(merged)),variants,lightSelector,darkSelector};
}

/** renderScenePoster with the scene's optional feature providers loaded on demand. */
export async function exportScenePoster(document,options={}){
  const {illustrationProviders}=await import('./illustration-entry.js');
  return renderScenePoster(document,{...options,providers:{...await illustrationProviders(document),...options.providers}});
}
