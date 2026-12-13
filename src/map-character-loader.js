export const defaultBlendMs=110;

export function characterLoader(map,stock=false,editable=false,extraCast=[]){
  const cast=map.actors.filter(actor=>actor.motion||stock&&(actor.id==='hero'||actor.id==='hero-horse'||actor.appearance?.kind==='villager'||actor.appearance?.kind==='livestock'));
  if(!cast.length||cast.length>36)return;
  const team=stock&&cast.find(actor=>actor.npc?.species==='ox');
  if(team&&cast.length<36&&!map.actors.some(actor=>actor.id==='npc-wagon'))cast.push({...team,id:'npc-wagon'});
  for(const actor of extraCast)if(cast.length<36&&!cast.some(entry=>entry.id===actor.id))cast.push(actor);
  return async (scene,invalidate)=>{
    const {createMapCharacterAtlas}=await import('./map-character-atlas.js');
    return createMapCharacterAtlas(scene,cast,'./assets/map/characters/adventurer.gltf',invalidate,editable);
  };
}
