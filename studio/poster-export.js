// "Export poster": the scene's first frame as a static SVG, rendered by the runtime's SVG
// renderer through the shared scene-poster contract, with its default idPrefix. Loaded on demand.
export async function exportScenePosterFile(document,{download,notify}){
  try{
    const {exportScenePoster}=await import('../src/scene-poster.js');
    const poster=await exportScenePoster(document);
    if(poster.svg){download(`${document.id}.poster.svg`,poster.svg,'image/svg+xml');notify(poster.mode==='css'?`Poster exported. Light and dark paint follow the nearest ${poster.lightSelector} or ${poster.darkSelector} on the page.`:'Poster exported.');}
    else{for(const [theme,svg] of Object.entries(poster.variants))download(`${document.id}.${theme}.svg`,svg,'image/svg+xml');notify('The theme changes more than paint, so light and dark posters were exported separately.');}
    return poster;
  }catch(error){notify('Poster export failed. '+error.message);return null;}
}
