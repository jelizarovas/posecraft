// Which scene actors are characters. Lighting is a rendering choice: scenes with lighting
// disabled mark every actor `unlit`, their hero included, so `unlit` cannot tell a character
// from scenery. A character is an actor on the characters layer whose pack is an articulated
// rig, meaning at least one joint chain of three (root → limb → segment). Props drawn on the
// characters layer for depth sorting (a desk, a fire, a book with one hinged leaf) stay scenery.

/** Longest parent chain below the root, in joints. A single-joint prop is 0, a hinged prop is 1. */
export function rigDepth(pack){
 const joints=Array.isArray(pack?.joints)?pack.joints:[],byId=new Map(joints.map(j=>[j?.id,j]));let max=0;
 for(const joint of joints){let depth=0,at=joint;const seen=new Set();while(at?.parent!=null&&!seen.has(at.id)&&depth<joints.length){seen.add(at.id);depth++;at=byId.get(at.parent);}if(depth>max)max=depth;}
 return max;
}
/** True when the actor is a character rather than scenery. */
export function isCharacterActor(doc,actor){
 return !!actor&&(!actor.layer||actor.layer==='characters')&&rigDepth(doc?.packs?.[actor.pack])>=2;
}
/** The scene's characters, in document order. */
export function sceneCharacters(doc){
 return (Array.isArray(doc?.actors)?doc.actors:[]).filter(actor=>isCharacterActor(doc,actor));
}
