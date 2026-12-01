/**
 * Lazy ensemble and fluid providers for `scene-controller.js`. A scene without an ensemble or
 * fluid never fetches those modules. Results are cached; a failed load can be retried.
 */
let ensemble=null,ensemblePromise=null,fluid=null,fluidPromise=null;
const once=(load,set,clear)=>load().then(set,error=>{clear();throw error;});

/** Providers this scene needs, or null while any of them is still unloaded. */
export function currentSceneProviders(document){
  if(document?.ensemble&&!ensemble||document?.fluid&&!fluid)return null;
  return {...(document?.ensemble?{ensembleFactory:ensemble}:{}),...(document?.fluid?{fluidFactory:fluid}:{})};
}

/** Load the providers this scene needs (none for a scene without an ensemble or fluid). */
export async function loadSceneProviders(document){
  const tasks=[];
  if(document?.ensemble&&!ensemble)tasks.push(ensemblePromise??=once(()=>import('./ensemble-legacy.js'),m=>(ensemble=m.AnyCampfireEnsemble),()=>{ensemblePromise=null;}));
  if(document?.fluid&&!fluid)tasks.push(fluidPromise??=once(()=>import('./bottle-fluid.js'),m=>(fluid=m.BottleFluid),()=>{fluidPromise=null;}));
  if(tasks.length)await Promise.all(tasks);
  return currentSceneProviders(document);
}
