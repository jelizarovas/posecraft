// Resolve a scene overlay and its shared libraries into a complete scene, for Studio or full-scene export.
//   node tools/resolve-scene.mjs <overlay.json> <library.json...> [--out scene.json]
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {resolveScene} from '../src/scene-compose.js';
import {assertDocument} from '../src/schema.js';

export async function resolveSceneFiles(overlayFile,libraryFiles){
  const read=async file=>JSON.parse(await fs.readFile(file,'utf8'));
  return assertDocument(resolveScene(await read(overlayFile),await Promise.all(libraryFiles.map(read))));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const args=process.argv.slice(2),outIndex=args.indexOf('--out'),out=outIndex>=0?args.splice(outIndex,2)[1]:null;
  if(args.length<1){console.error('Usage: node tools/resolve-scene.mjs <overlay.json> <library.json...> [--out scene.json]');process.exit(2);}
  const scene=await resolveSceneFiles(args[0],args.slice(1)),text=JSON.stringify(scene)+'\n';
  if(out){await fs.writeFile(out,text);console.log(JSON.stringify({scene:path.resolve(out),bytes:Buffer.byteLength(text),id:scene.id}));}
  else process.stdout.write(text);
}
