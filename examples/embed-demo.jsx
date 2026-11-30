import React, {StrictMode, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {createPortal} from 'react-dom';
// The published package, exactly as a website installs it.
import {mountIllustration} from '@posecraft/runtime';
import {illustrationFeatures} from '@posecraft/runtime/features';
import {PosecraftIllustration} from '@posecraft/runtime/react';
import {createRuntimeEmbed, sceneHostInputs} from '../src/scene-export.js';
import {createWwwzardHomeScene} from './wwwzard-home.js';
import {createWwwzardStoriesScene} from './wwwzard-stories.js';
import {createWwwzardProjectsScene} from './wwwzard-projects.js';
import {createWwwzardContactScene} from './wwwzard-contact.js';
import {mountSiteNav} from '../studio/site-nav.js';
import './embed-demo.css';
// One source for the install step: the runtime package's own version.
import {version as runtimeVersion} from '../packages/runtime/package.json';
for(const element of document.querySelectorAll('[data-runtime-version]'))element.textContent=runtimeVersion;

mountSiteNav(document.getElementById('embed-header'), 'embed');

/** Friendly button text for host events; unknown events fall back to their name. */
const eventLabels = {
  visitor: 'Say hello', 'open-laptop': 'Open laptop', 'close-laptop': 'Close laptop', quiet: 'Give him a moment',
  'mood-disappointed': 'Disappointed', 'mood-normal': 'Normal mood', 'mood-angry': 'Angry', 'turn-page': 'Turn the page',
  'inspect-project': 'Inspect the model', typing: 'Visitor is typing', sent: 'Message sent', error: 'Send failed',
};
const label = event => eventLabels[event] || event.replaceAll('-', ' ').replace(/^./, c => c.toUpperCase());
/** Events a page would plausibly send from its own UI; pointer and theme plumbing stays in the scene. */
const hostEvents = (scene, wanted) => sceneHostInputs(scene).events.filter(event => wanted.includes(event));
const players = [];

// Plain JavaScript
{
  const scene = createWwwzardHomeScene(), host = document.getElementById('vanilla-host'), status = document.getElementById('vanilla-status');
  host.style.aspectRatio = `${scene.bounds.width} / ${scene.bounds.height}`;
  const player = mountIllustration(host, scene, {
    ...illustrationFeatures, label: 'Wwwzard at work',
    // Scenes report their own named events back to the host page.
    onEvent: event => { status.textContent = `Scene event: ${event.type}`; },
    onError: error => { status.textContent = 'Could not play: ' + error.message; },
  });
  players.push(player);
  const controls = document.getElementById('vanilla-controls');
  for (const event of hostEvents(scene, ['visitor', 'open-laptop', 'close-laptop', 'quiet', 'mood-disappointed', 'mood-normal', 'mood-angry'])) {
    const button = document.createElement('button');
    button.type = 'button'; button.dataset.event = event; button.textContent = label(event);
    button.onclick = () => { player.dispatch(event); status.textContent = `Sent “${event}”`; };
    controls.append(button);
  }
  status.textContent = 'Live · send an event, or just watch.';
  document.getElementById('vanilla-code').textContent = createRuntimeEmbed(scene, {label: 'Wwwzard at work', elementId: 'wwwzard', sceneURL: '/illustrations/wwwzard-home.scene.json'}).code;
}

// React
function ReactExample() {
  // Stable references: replacing either remounts playback.
  const [scene] = useState(createWwwzardStoriesScene);
  const illustration = useRef(null);
  const [last, setLast] = useState('Live · reading');
  const events = hostEvents(scene, ['turn-page', 'visitor']);
  return <>
    <div className="embed-controls" role="group" aria-label="Send events to the reader">
      {events.map(event => <button key={event} type="button" data-event={event} onClick={() => { illustration.current?.dispatch(event); setLast(`Sent “${event}”`); }}>{label(event)}</button>)}
    </div>
    <p className="embed-status" role="status">{last}</p>
    {createPortal(<PosecraftIllustration ref={illustration} scene={scene} features={illustrationFeatures} label="Wwwzard reads" className="embed-host" onError={error => setLast('Could not play: ' + error.message)} />, document.getElementById('react-stage'))}
  </>;
}
createRoot(document.getElementById('react-root')).render(<StrictMode><ReactExample /></StrictMode>);
document.getElementById('react-code').textContent = `import { PosecraftIllustration } from '@posecraft/runtime/react';
import { illustrationFeatures } from '@posecraft/runtime/features';
import scene from './wwwzard-stories.scene.json';

export function Reader() {
  const illustration = useRef(null);
  return <>
    <button onClick={() => illustration.current?.dispatch('turn-page')}>Turn the page</button>
    <PosecraftIllustration ref={illustration} scene={scene} features={illustrationFeatures} label="Wwwzard reads" />
  </>;
}`;

// Several embeds
{
  const grid = document.getElementById('many-grid');
  for (const [title, create] of [['At the workbench', createWwwzardProjectsScene], ['A message for Wwwzard', createWwwzardContactScene], ['Reading', createWwwzardStoriesScene]]) {
    const scene = create(), figure = document.createElement('figure'), host = document.createElement('div');
    figure.className = 'embed-tile'; host.className = 'embed-host'; host.style.aspectRatio = `${scene.bounds.width} / ${scene.bounds.height}`;
    figure.append(host); const caption = document.createElement('figcaption'); caption.textContent = title; figure.append(caption); grid.append(figure);
    players.push(mountIllustration(host, scene, {...illustrationFeatures, label: title, onError: error => { caption.textContent = `${title} · ${error.message}`; }}));
  }
}

document.getElementById('playground-link').href = './react-demo.html';
// Console access for embedding checks.
window.posecraftEmbeds = players;
window.addEventListener('pagehide', () => { for (const player of players) player.dispose(); }, {once: true});
