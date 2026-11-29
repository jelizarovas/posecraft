# Portfolio character usage

All four placements play exported scene JSON through `@posecraft/runtime`. The two example adapters below handle playback and basic page events. The existing portfolio extends its own adapters with theme, page transitions and keyboard input. For that site, update the scene exports or runtime independently and retain its adapter extensions.

| Placement | Behavior | Adapter |
| --- | --- | --- |
| Home | Laptop work, visitor greeting and authored idle | `WwwzardIllustration` |
| Projects header | Draft a blueprint, inspect a model car and pause | `PortfolioCharacter` |
| Stories header | Read, turn pages, think and acknowledge visitors | `PortfolioCharacter` |
| Contact room | Wait, type with input and react to sending, success or failure | `PortfolioCharacter` |

## Files for an integration

1. Download the [runtime archive](https://jelizarovas.github.io/posecraft/releases/posecraft-runtime-0.1.0-alpha.5.tgz) to `apps/portfolio/vendor`. From `apps/portfolio`, run `npm install ./vendor/posecraft-runtime-0.1.0-alpha.5.tgz`.
2. Copy the scene files into `apps/portfolio/src/characters`. [Home](https://jelizarovas.github.io/posecraft/releases/portfolio/wwwzard.scene.json) · [Projects](https://jelizarovas.github.io/posecraft/releases/portfolio/wwwzard-projects.scene.json) · [Stories](https://jelizarovas.github.io/posecraft/releases/portfolio/wwwzard-stories.scene.json) · [Contact](https://jelizarovas.github.io/posecraft/releases/portfolio/wwwzard-contact.scene.json)
3. Place both adapters and their stylesheets in that same directory. The section adapter imports the portfolio's existing `./usage` module for fallback image URLs. Its `characterUsage` export supplies `motion` and `still` for each section. The host provides the stage size and fallback artwork. [Home adapter](https://jelizarovas.github.io/posecraft/releases/portfolio/WwwzardIllustration.jsx) · [Home CSS](https://jelizarovas.github.io/posecraft/releases/portfolio/wwwzard-illustration.css) · [Section adapter](https://jelizarovas.github.io/posecraft/releases/portfolio/PortfolioCharacter.jsx) · [Section CSS](https://jelizarovas.github.io/posecraft/releases/portfolio/portfolio-character.css)

The adapters load the runtime, its motion and behavior providers, and the selected scene when the character enters the viewport. They dispose playback on unmount. The runtime respects reduced motion and suspends playback offscreen or in a hidden tab. Existing image pairs provide loading and failure fallbacks.

`CharacterArt` uses `PortfolioCharacter` by default. `CharacterRendererContext` remains available for an explicit override. The Contact scene includes its room, window, plant and lighting.

## Contact signals

The renderer receives only `ready`, `typing`, `sending`, `sent` or `error`. It never receives names, addresses or message contents. Focus stays ready. Input, including paste and mobile input, signals typing; 450 ms without input or blur clears it. Sending follows submission, sent follows a successful response and error follows failure. New input clears the previous result.

The scene interrupts from the displayed pose. Repeated current-state events do not restart the gesture. Sending starts the paper-plane action. An error triggers the face-covering gesture.

## Update and verify

Author the scenes in Posecraft Studio or run `npm run export:wwwzard` for Home and `npm run export:portfolio` for the three sections. The Posecraft checkout keeps the four exports under `releases/` and the adapters under `releases/portfolio/`. Running `npm run build` puts all nine files together in `dist/releases/portfolio/` and packages the runtime in `dist/releases/`. To update the portfolio, copy the changed files into its characters directory and build the website.

The Posecraft workspace contains `test/portfolio-scenes-browser.mjs` and `test/portfolio-scenes-studio.mjs` for page integration and authoring roundtrips. The browser test mocks contact success and failure; do not send a real message as a test. Run `node --test apps/portfolio/src/characters/usage.test.js` from the portfolio repository root for intent and fallback coverage.
