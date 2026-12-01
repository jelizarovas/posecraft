import test from 'node:test';
import assert from 'node:assert/strict';
import {IllustrationController, assertDocument} from '@posecraft/runtime';
import {illustrationFeatures} from '@posecraft/runtime/features';
import {createWwwzardHomeScene} from '../examples/wwwzard-home.js';
import {createWwwzardContactScene} from '../examples/wwwzard-contact.js';
import {createWwwzardStoriesScene} from '../examples/wwwzard-stories.js';
import {createWwwzardProjectsScene} from '../examples/wwwzard-projects.js';

test('all website scenes retain a travel brace, reverse at the stop, and recover to the running pose', () => {
  for (const create of [createWwwzardHomeScene, createWwwzardContactScene, createWwwzardStoriesScene, createWwwzardProjectsScene]) {
    const scene = assertDocument(JSON.parse(JSON.stringify(create())));
    const c = new IllustrationController(scene, illustrationFeatures);
    const base = c.frame();
    for (const direction of [-1, 1]) {
      const at = progress => {
        c.setHostTransition({phase: 'arrive', direction, progress});
        return c.frame().actors.find(a => a.id === 'wwzard').pose;
      };
      const entry = at(0), travel = at(.5), stop = at(.7), settle = at(.95);
      assert.equal(entry['head.rotation'], -direction * 8, scene.id + ' arrives already braced');
      assert.equal(travel['head.rotation'], entry['head.rotation'], scene.id + ' holds the brace');
      assert.equal(stop['head.rotation'], direction * 8, scene.id + ' reverses at braking');
      const baseline = base.actors.find(a => a.id === 'wwzard').pose;
      assert.ok(Math.abs(settle['head.rotation'] - baseline['head.rotation']) < 1);
      at(1); assert.deepEqual(c.frame(), base, 'finished sample restores the exact live frame');
      at(.6); c.clearHostTransition(); assert.deepEqual(c.frame(), base, 'cancellation restores the live frame');
    }
    c.dispose();
  }
});
