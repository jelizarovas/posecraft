import {createWoodlandMap} from './woodland-map.js';
import {createGameExample} from './game-scene.js';
import {createHandoff} from './handoff.js';
import {createCatch} from './catch.js';
import {createBottle} from './bottle.js';
import {createLoveseat} from './loveseat.js';
import {createGym} from './gym.js';
import {createCampfire} from './campfire.js';
import {createWwwzardHomeScene as createWwzardIllustration} from './wwwzard-home.js';
import {createWwwzardStoriesScene} from './wwwzard-stories.js';
import {createWwwzardProjectsScene} from './wwwzard-projects.js';
import {createWwwzardContactScene} from './wwwzard-contact.js';
import {createLibraryDemo} from './showcase-scenes.js';
export {demoGroups,demoCatalog,findDemo,loadDemo} from './demo-catalog.js';
/**
 * Synchronous demo construction for Node tests and tools. Browser pages call
 * loadDemo() from demo-catalog.js so each demo's data loads only when needed.
 */
export function createDemo(id){
 if(id==='wwwzard-stories')return createWwwzardStoriesScene();
 if(id==='wwwzard-projects')return createWwwzardProjectsScene();
 if(id==='wwwzard-contact')return createWwwzardContactScene();
 if(id==='wwzard-desk')return createWwzardIllustration();
 if(id==='littlelands-map')return createWoodlandMap({width:128,height:128,seed:2026});
 if(id==='corner-shop')return createGameExample();
 if(id==='a-little-handoff')return createHandoff();
 if(id==='game-of-catch')return createCatch();
 if(id==='ship-in-a-bottle')return createBottle();
 if(id==='loveseat-stairs')return createLoveseat();
 if(id==='gym-routine')return createGym();
 if(id==='campfire-night')return createCampfire();
 return createLibraryDemo(id);
}
