// Light & shade: a lighting study on the shared material-lighting model.
// Material lighting relights the characters' authored colors; the scene's
// receiver lighting keeps only cast shadows, contact shadows and the floor reflection.

/** Saved looks for the study. Each is ordinary scene data the gallery applies. */
export const lightPresets=Object.freeze({
  warm:{label:'Warm key',ambient:.82,tint:'#5b4a6a',lights:[{type:'directional',angle:-135,color:'#ffe2bd',intensity:.55}],receiver:{color:'#fff1d6',shadowColor:'#292438',angle:-135,floorShadow:.24,wallShadow:.14,reflection:.22}},
  moon:{label:'Moonlight',ambient:.5,tint:'#27315c',lights:[{type:'directional',angle:-60,color:'#a9c6ff',intensity:.75}],receiver:{color:'#b8cdfc',shadowColor:'#141a33',angle:-60,floorShadow:.3,wallShadow:.12,reflection:.3}},
  lamp:{label:'Desk lamp',ambient:.55,tint:'#3b2f4f',lights:[{type:'directional',angle:-135,color:'#ffe9cc',intensity:.2},{type:'point',x:420,y:150,range:220,color:'#ffc677',intensity:.75,flicker:.04}],receiver:{color:'#ffd8a0',shadowColor:'#2a1d24',angle:-120,floorShadow:.28,wallShadow:.18,reflection:.18}},
});

/** Material config for a preset: lights only the cast, driven by the studio light's `light` input. */
export function presetMaterial(preset,actors){
  const p=lightPresets[preset]||lightPresets.warm;
  return {weight:{actor:'studio-light',channel:'key.bend'},ambient:p.ambient,tint:p.tint,actors,surfaces:true,lights:p.lights.map(l=>({...l}))};
}

/** Add the studio light, material lighting and shadow-only receiver lighting to the study scene. */
export function addStudioLighting(doc,preset='warm'){
  const cast=doc.actors.map(actor=>actor.id),p=lightPresets[preset]||lightPresets.warm;
  doc.packs['studio-light']={name:'Studio light',spatial:true,
    joints:[{id:'key',parent:null,x:0,y:0,rotation:0,min:-180,max:180,length:0}],parts:[],
    inputs:{light:{type:'number',default:1,min:0,max:1}},
    clips:{still:{duration:1,loop:true,tracks:{'key.bend':[[0,0]]}}},
    states:{still:{clip:'still',transitions:[]}},initial:'still'};
  doc.actors.push({id:'studio-light',name:'Studio light',pack:'studio-light',layer:'background',unlit:true,transform:{x:0,y:0,rotation:0,scale:1}});
  doc.motionLayers=[...(doc.motionLayers||[]),{id:'studio-light-level',actor:'studio-light',joint:'key',channel:'bend',type:'input',amplitude:1,frequency:1,phase:0,seed:0,input:'light',range:[-1,1]}];
  doc.materialLighting=presetMaterial(preset,cast);
  doc.lighting={enabled:true,shading:'cel',elevation:35,intensity:.8,ambient:.6,softness:3,floorY:365,wallY:300,gloss:.35,...p.receiver};
  for(const feature of ['scene-lighting','motion-layers','material-lighting'])if(!doc.requiredFeatures.includes(feature))doc.requiredFeatures.push(feature);
  return doc;
}
