import {copyFile, cp, mkdir, readFile, readdir} from 'node:fs/promises';
import {assertDocument} from '@posecraft/runtime';
import {resolveScene} from '@posecraft/runtime/compose';

const releases = new URL('../releases/', import.meta.url);
const output = new URL('../dist/releases/portfolio/', import.meta.url);
const scenes = ['wwwzard', 'wwwzard-contact', 'wwwzard-projects', 'wwwzard-stories'];

// The portfolio installs the adapters and the JSON they import in one directory.
await cp(new URL('portfolio/', releases), output, {recursive: true});
for (const scene of scenes) {
  const filename = scene + '.scene.json';
  const source = new URL(filename, releases);
  assertDocument(JSON.parse(await readFile(source, 'utf8')));
  await copyFile(source, new URL(filename, output));
}

// Shared form: one character library, one desk library, overlays for the scenes that gain from sharing, and
// resolved full scenes for those that do not (see tools/export-portfolio-overlays.mjs). Each overlay must resolve
// to, and each resolved scene must equal, the full scene shipped beside it, byte for byte.
const shared = new URL('shared/', releases), sharedOutput = new URL('shared/', output);
await mkdir(sharedOutput, {recursive: true});
const files = (await readdir(shared)).filter(file => file.endsWith('.json'));
const libraries = await Promise.all(files.filter(file => file.endsWith('.library.json')).map(async file => JSON.parse(await readFile(new URL(file, shared), 'utf8'))));
for (const scene of scenes) {
  const overlay = files.includes(scene + '.overlay.json'), full = files.includes(scene + '.scene.json');
  if (overlay === full) throw new Error(`releases/shared/ must hold exactly one of ${scene}.overlay.json and ${scene}.scene.json. Run npm run export:portfolio-overlays.`);
  const text = JSON.parse(await readFile(new URL(scene + (overlay ? '.overlay.json' : '.scene.json'), shared), 'utf8'));
  const resolved = overlay ? resolveScene(text, libraries) : assertDocument(text);
  if (JSON.stringify(resolved) !== JSON.stringify(JSON.parse(await readFile(new URL(scene + '.scene.json', releases), 'utf8'))))
    throw new Error(`releases/shared/${scene}${overlay ? '.overlay.json' : '.scene.json'} is stale. Run npm run export:portfolio-overlays.`);
}
for (const file of files) await copyFile(new URL(file, shared), new URL(file, sharedOutput));
