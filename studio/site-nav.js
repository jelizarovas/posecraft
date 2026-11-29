import './site-nav.css';

/**
 * One site map for every Posecraft page. `owner` says which standalone build
 * publishes the page: `vite build --mode studio` emits dist/studio and
 * `--mode demos` emits dist/demos as siblings; the combined site is flat.
 */
export const siteGroups=[
 {id:'make',label:'Make',pages:[
  {id:'studio',file:'',owner:'studio',label:'Character Studio',detail:'Rig, animate, behavior and scenes'},
  {id:'draw',file:'draw.html',owner:'studio',label:'Draw & Rig',detail:'Import artwork and build a rig'},
  {id:'puppet',file:'puppet.html',owner:'studio',label:'Sprite puppets',detail:'Painted parts, drawing tracks and collision'},
  {id:'director',file:'director.html',owner:'studio',label:'Director',detail:'Shots, cameras and sequences'},
  {id:'map-editor',file:'map-editor.html',owner:'demos',label:'Map editor',detail:'Paint terrain and place props'},
  {id:'native-studio',file:'native-studio.html',owner:'demos',label:'Native 3D Studio',detail:'3D workout motion and contacts'},
 ]},
 {id:'see',label:'See',pages:[
  {id:'demos',file:'demos.html',owner:'demos',label:'Showcase',detail:'Every demo, grouped by what it shows'},
  {id:'wwwzard',file:'wwwzard.html',owner:'demos',label:'Wwwzard at work',detail:'The living website illustration'},
  {id:'play',file:'play.html',owner:'demos',label:'Littlelands',detail:'Full-window explorable village'},
  {id:'atlas-3d',file:'atlas-3d.html',owner:'demos',label:'Atlas in 3D',detail:'GPU-rendered comparison pilot'},
  {id:'wwwzard-legacy',file:'wwwzard-legacy.html',owner:'demos',label:'Original wwwzard',detail:'The first React character demo, archived'},
 ]},
 {id:'embed',label:'Embed',pages:[
  {id:'embed',file:'embed.html',owner:'demos',label:'Embed the runtime',detail:'@posecraft/runtime in plain JS, React and several embeds'},
  {id:'playground',file:'react-demo.html',owner:'demos',label:'Engine playground',detail:'Full engine in React: ragdoll, crowds and props'},
  {id:'source',href:'https://github.com/jelizarovas/posecraft',label:'Source and docs',detail:'GitHub repository'},
 ]},
];

export function pageURL(page,mode=import.meta.env?.MODE){
 if(page.href)return page.href;
 const file=page.file||'';
 if(mode==='studio')return (page.owner==='studio'?'./':'../demos/')+file;
 if(mode==='demos')return (page.owner==='demos'?'./':'../studio/')+file;
 return './'+file;
}

export const findPage=id=>siteGroups.flatMap(g=>g.pages).find(p=>p.id===id);
export const siteURL=(id,mode)=>pageURL(findPage(id),mode);

const escape=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);

/** Markup for the site menu. `current` is a page id from `siteGroups`. */
export function siteNavHTML(current,{label}={}){
 const page=findPage(current);
 const groups=siteGroups.map(g=>`<li class="pc-site-group"><span class="pc-site-group-label" id="pc-site-group-${g.id}">${g.label}</span><ul aria-labelledby="pc-site-group-${g.id}">${g.pages.map(p=>`<li><a href="${escape(pageURL(p))}"${p.id===current?' aria-current="page"':''}${p.href?' rel="noopener"':''}><strong>${escape(p.label)}</strong><small>${escape(p.detail)}</small></a></li>`).join('')}</ul></li>`).join('');
 return `<nav class="pc-site-nav" aria-label="Posecraft"><button class="pc-site-button" type="button" popovertarget="pc-site-menu" aria-controls="pc-site-menu"><span class="pc-site-mark" aria-hidden="true">p</span><span class="pc-site-name">posecraft</span>${label??(page&&page.id!=='studio'?`<span class="pc-site-current">${escape(page.label)}</span>`:'')}<svg class="pc-site-chevron" aria-hidden="true" viewBox="0 0 12 12" width="12" height="12"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="pc-visually-hidden">menu</span></button><ul id="pc-site-menu" class="pc-site-menu" popover="auto">${groups}</ul></nav>`;
}

/**
 * Insert the site menu. With `floating`, it is fixed over a page that has no
 * header (full-window players and editors), at the given corner.
 */
export function mountSiteNav(target,current,{floating=false,position='start',label,prepend=true}={}){
 const holder=document.createElement('div');holder.innerHTML=siteNavHTML(current,{label});
 const nav=holder.firstElementChild;
 if(floating){nav.classList.add('pc-site-floating');nav.dataset.position=position;}
 if(prepend)target.prepend(nav);else target.append(nav);
 return nav;
}

/** The workspace that edits a showcase entry: scenes in Studio, episodes in Director, maps in the map editor. */
export function demoEditorURL(demo,mode){
 if(demo.kind==='map')return siteURL('map-editor',mode);
 return siteURL(demo.kind==='episode'?'director':'studio',mode)+'?demo='+encodeURIComponent(demo.id);
}
