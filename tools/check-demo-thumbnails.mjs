// Fails when a gallery thumbnail is stale, so a demos build cannot ship outdated cards.
import fs from 'node:fs';
import {demoThumbnailSources,staleThumbnails} from './demo-thumbnail-source.mjs';

const manifest=JSON.parse(fs.readFileSync(new URL('../examples/demo-thumbnails.json',import.meta.url),'utf8'));
const size=id=>{try{return fs.statSync(new URL('../public/assets/demos/'+id+'.webp',import.meta.url)).size;}catch{return 0;}};
const stale=staleThumbnails(demoThumbnailSources(),manifest,size);
if(stale.length){console.error('Stale gallery thumbnails: '+stale.join(', ')+'. Run `npm run bake:thumbnails`.');process.exit(1);}
console.log('Gallery thumbnails are current.');
