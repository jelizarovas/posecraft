// Which scene actors are characters. "Character" is an authored role, not something inferred
// from lighting or rig shape: scenes with lighting disabled mark every actor `unlit`, Draw & Rig
// characters can have a single joint, and an articulated prop (a ship in a bottle, a hinged
// book) can have a deep rig. `actor.role` states it: `'character'` or `'prop'`. Without a role,
// an actor on the characters layer (the default layer) is a character, and an actor on the
// background or foreground layer is scenery. Props drawn on the characters layer for depth
// sorting (a desk, a fire, a ship) are marked `role: 'prop'`.

/** True when the actor is a character rather than scenery or a prop. */
export function isCharacterActor(actor){
 return !!actor&&(actor.role?actor.role==='character':!actor.layer||actor.layer==='characters');
}
/** The scene's characters, in document order. */
export function sceneCharacters(doc){
 return (Array.isArray(doc?.actors)?doc.actors:[]).filter(isCharacterActor);
}
/** The actor Studio and tools select first: the first character, else the first actor on the characters layer
 * (an articulated prop such as the ship in a bottle), else the first actor. */
export function primaryActor(doc){
 const actors=Array.isArray(doc?.actors)?doc.actors:[];
 return actors.find(isCharacterActor)||actors.find(a=>!a.layer||a.layer==='characters')||actors[0];
}
