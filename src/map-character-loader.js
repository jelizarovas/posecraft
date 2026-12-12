export const defaultBlendMs=110;

export function characterLoader(map,stock=false,editable=false){
  const cast=map.actors.filter(actor=>actor.motion||stock&&(actor.id==='hero'||actor.appearance?.kind==='villager'||actor.appearance?.kind==='livestock'));
  if(!cast.length||cast.length>36)return;
  return async (scene,invalidate)=>{
    const {createMapCharacterAtlas}=await import('./map-character-atlas.js');
    return createMapCharacterAtlas(scene,cast,'./assets/map/characters/adventurer.gltf',invalidate,editable);
  };
}
