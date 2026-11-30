// Small reference helpers shared by core validation, the lite package validator and the kernel.
export const roleRef=/^\$role\.([a-zA-Z][a-zA-Z0-9_-]{0,63})$/;
const record=v=>v&&typeof v==='object'&&!Array.isArray(v);
/** Candidate packs for a role-bound contact endpoint, or null for a literal actor. */
export function contactPacks(doc,actor){const m=typeof actor==='string'&&roleRef.exec(actor);if(!m)return null;const role=doc.behaviorGraph?.roles?.[m[1]];if(!record(role))return [];return (Array.isArray(role.candidates)?role.candidates:doc.actors.map(a=>a.id)).map(a=>doc.packs?.[doc.actors.find(x=>x.id===a)?.pack]);}
/** Scenes that need the command kernel provider (any `graph-*` capability);
 * other scenes keep the previous controller path. */
export const kernelNeeded=d=>!!d.requiredFeatures?.some?.(f=>f.startsWith?.('graph-'));
/** Whether a core action uses kernel constructs: command IDs or `$`-references beyond an action's own `$actor`. */
export const kernelConstruct=a=>a.id!==undefined||roleRef.test(a.actor)||/^\$/.test(a.command?.actor)||/^\$/.test(a.command?.from);
