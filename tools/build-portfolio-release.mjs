import {copyFile, cp, readFile} from 'node:fs/promises';
import {assertDocument} from '@posecraft/runtime';

const releases = new URL('../releases/', import.meta.url);
const output = new URL('../dist/releases/portfolio/', import.meta.url);

// The portfolio installs the adapters and the JSON they import in one directory.
await cp(new URL('portfolio/', releases), output, {recursive: true});
for (const scene of ['wwwzard', 'wwwzard-contact', 'wwwzard-projects', 'wwwzard-stories']) {
  const filename = scene + '.scene.json';
  const source = new URL(filename, releases);
  assertDocument(JSON.parse(await readFile(source, 'utf8')));
  await copyFile(source, new URL(filename, output));
}
