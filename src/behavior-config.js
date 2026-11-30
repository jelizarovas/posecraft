// Planck-free behavior defaults shared by the physics player and semantic saves.
export const behaviorDefaults={mode:'animated',resistance:.65,gravity:1,bounce:.15,strategy:'auto',autoFace:true,autoRecover:false};
export const behaviorModes=['animated','floating','ragdoll','protective'];
export function behaviorConfig(value={}){return {...behaviorDefaults,...value};}
