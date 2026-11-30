# Scene posters

A scene poster is the first frame `mountIllustration` paints, saved as a static SVG. A website shows it while the live rig loads and removes it at the swap moment described under [Embedding](#embedding). It contains no script and no animation, and it is drawn by the runtime's own SVG renderer, so the swap does not change a pixel.

## What the poster is

- The scene's `initial` states at t = 0. Saved actor inputs apply, plus any host inputs set before the first frame (`inputs`, and the theme input below).
- `IllustrationController` evaluates the frame and `renderSVG` draws it, using the same viewBox, bounds, depth order, lighting and material lighting as the runtime. Nothing is redrawn separately.
- Runtime-only markup is removed: `data-*` attributes, `<title>`, `pointer-events` and `aria-hidden`. The root keeps `role="img"` and its `aria-label`.
- Some attributes cannot change what is painted, so they are removed: `opacity="1"`, empty transforms, stroke settings of unstroked leaves, default gradient coordinates and `display="none"` subtrees. Ids get a short `idPrefix-N` form, and unreferenced ids are dropped. The same scene and options always produce the same bytes.
- `visibility="visible"` attributes are kept. Under host CSS that hides an ancestor with `visibility:hidden`, those parts stay visible, in the poster exactly as in the runtime.
- Reduced motion is excluded. With reduced motion, a host input change advances one fixed step, so that runtime's first frame can differ.

## Theme

Scenes with a numeric actor input (default `night`, 0 = light and 1 = dark) render both values. When the two renders differ only in paint, they are merged into one SVG (`mode: "css"`):

- Paint that changes with the theme (`fill`, `stroke`, `stop-color`, `opacity`, `visibility` and `display`) becomes `style="fill:var(--<idPrefix>-N)"`.
- An embedded `<style>` sets the light values with `:root,[data-theme=light]{…}` and the dark values with `[data-theme=dark]{…}`.
- A leaf shape (`path`, `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon`, `use`, `image`) whose geometry moves with the theme, such as the sun and moon, is emitted once per theme. The copy that is not shown gets `display:none`.

### Theme contract

- The custom properties are set on the matching elements and inherited, so **the nearest ancestor with `data-theme="light"` or `data-theme="dark"` decides**. `data-theme` on `<html>` works, and so does a wrapper. A nearer wrapper overrides `<html>` in either direction.
- With no matching ancestor the poster is light: `:root` carries the light values. This also applies to a standalone file or an `<img>`.
- If one element matches both selectors, dark wins.
- The properties are named `--<idPrefix>-N`, so ordinary page CSS cannot collide with them, for example `body svg{--p3:red}` or another poster's values. Only CSS that deliberately sets these prefixed names changes the poster. The poster root has no theme class, and its specificity does not matter.
- The poster must be in the document tree. Inside a shadow root, `:root` and ancestors outside the shadow root do not match.
- To use other attributes, pass `theme.lightSelector` and `theme.darkSelector`. In the CLI, use `--light-selector` and `--dark-selector`. Each is a plain selector without `{`, `}`, `<` or `;`. The selectors match elements, and the values are inherited from the nearest match.

### Fallback to variants

The result is `mode: "variants"`, with `svg: null` and separate `variants.light` and `variants.dark` files, when merging would not be exact:

- The theme changes structure, or geometry inside a group.
- The theme changes anything other than paint (`fill`, `stroke`, `opacity`, `fill-opacity`, `stroke-opacity`, `stop-color` and `stop-opacity`) inside a gradient, pattern, filter, mask, clip path, marker or symbol. Examples are a stop's `offset` and a clip path's geometry. `display:none` does not remove a `<stop>`, so these are never duplicated and toggled.

A scene without the input exports one file (`mode: "static"`).

The poster must be inline SVG to follow the page theme, because page CSS does not reach an `<img src>` SVG. An `<img>` poster always shows light paint.

### Intermediate theme values

The poster has only the light (0) and dark (1) values. A website clock can ease the input between them. The portfolio's `subscribeNight` eases from 0 to 1 over 1.6 s, scaled by the remaining distance, with smoothstep at up to 30 Hz. If the poster is swapped out while that ease is in flight, the runtime shows an intermediate value that no poster has. Swap only at a settled theme. The portfolio settles immediately with reduced motion or a hidden document.

## API

`posecraft/scene-poster` is a Node- and browser-usable module. It is not part of `@posecraft/runtime`, so it adds nothing to website bundles.

```js
import {exportScenePoster,renderScenePoster} from 'posecraft/scene-poster';
const poster=await exportScenePoster(scene,{idPrefix:'wwz-home',label:'Wwwzard working at his laptop'});
poster.idPrefix;  // defaults to scenePosterPrefix(scene): 'pc-' + scene.id
poster.mode;      // 'css' | 'static' | 'variants'
poster.svg;       // one themed SVG, or null in variants mode
poster.variants;  // {light, dark}: static per-theme renders
```

- `exportScenePoster` loads the scene's optional feature providers on demand, as `mountExport` does.
- `renderScenePoster(scene,{providers,...})` is synchronous for callers that already hold providers.
- `scenePosterFrame` returns the evaluated first frame.
- `scenePosterPrefix(scene)` is the default prefix: `pc-` and the scene id, with characters other than letters, digits, `-` and `_` replaced by `-`, up to 64 characters. The API, Studio and the CLI all use it, so they produce the same bytes for the same scene, whatever the file is called.
- `mergeScenePosterThemes(lightSvg,darkSvg,options)` merges two `renderSVG` outputs.
- `canonicalPosterSVG` and `resolvePosterTheme` normalize a mounted runtime's SVG and a poster to the same form for comparison.

The functions accept any complete, valid scene document. A [scene overlay](scene-overlays.md) is resolved first and passed in unchanged: `exportScenePoster(resolveScene(overlay,[character,desk]))` produces the same bytes as the poster of the full scene.

## CLI and Studio

```sh
node tools/export-scene-poster.mjs wwwzard.scene.json --out posters --prefix wwz-home --label "Wwwzard working at his laptop"
```

This writes `<name>.poster.svg` and prints the mode, prefix, bytes and gzip bytes. `<name>` is the file name without `.scene.json`. Without `--prefix`, the prefix is `scenePosterPrefix(scene)`, from the scene id, as in Studio. The other options are:

- `--variants`: also write `<name>.light.svg` and `<name>.dark.svg`.
- `--no-theme`: export only the saved inputs.
- `--input`, `--light`, `--dark`, `--light-selector` and `--dark-selector`: configure the theme.
- `--name`: set the output file name.

In Studio, open **More** and choose **Export poster**, next to **Export website illustration**. It downloads `<scene id>.poster.svg`, with the same bytes as the CLI and the API for the open scene.

## Embedding

```html
<div class="stage">
  <div class="poster" aria-hidden="true"><!-- inline wwz-home.poster.svg --></div>
  <div class="runtime"></div>
</div>
```

- Give the poster and runtime hosts the same box. `.stage>div{position:absolute;inset:0}` and `.stage svg{display:block;width:100%;height:100%}` reproduce the runtime layout. The poster's root uses `width="100%" height="100%"` and the scene viewBox.
- Set `data-theme` on `<html>` or on a wrapper before mounting. Use the same value the theme input will get.
- If several posters share a page, give each a distinct `idPrefix`. Ids and the theme custom properties are scoped by it.

### Swap contract

1. Call `mountIllustration`. It renders the scene's saved inputs synchronously.
2. In the same task, set each theme actor's input with `player.setInput(actor,'night',0|1)`. Until the runtime's first animation frame has run, `setInput` renders synchronously. The same holds while the player is paused, hidden, offscreen or using reduced motion. Afterwards it renders on the next animation frame. The portfolio's `registerIllustration` does this, because `subscribeNight` calls back synchronously.
3. **Swap now**, still in the same task: remove the poster, or set it to `display:none`, and reveal the runtime. The runtime's DOM already equals the poster for that theme. The browser has not painted in between, and the first animation frame advances by 0 s and repaints the same frame.

Other host inputs set in step 2 are included in the runtime's DOM at the swap, but the poster shows them only if it was exported with the same `inputs`. With reduced motion, each `setInput` advances one fixed step, so the runtime's frame can differ from the poster.

Hiding the runtime with `visibility:hidden` until the swap, as the portfolio's `[data-posecraft-ready="false"] .wwwzard-runtime{visibility:hidden}` does, affects the poster and the runtime identically. Parts with `visibility="visible"` show through in both. To hide either layer completely, use `display:none`.

## Evidence

`npm run test:scene-poster` mounts the built `@posecraft/runtime` in Edge for the four Wwwzard website scenes, in light and dark. For each one it checks:

- The scene is mounted as the portfolio mounts it: autoplay on, `stepRate` 240, the system's reduced motion setting and `data-theme` on `<html>`. Then the night input is set right after `mountIllustration` returns.
- At the swap moment, the runtime's DOM and the poster are identical after normalization. The first animation frame paints the same DOM at t = 0.
- The runtime as painted at the swap and the poster are captured at the same page position at 1× and 2× DPR. Their rasters match pixel for pixel in three placements: the theme on `<html>`; the opposite theme on `<html>` with a nearer wrapper carrying the right theme; and, for light, no `data-theme` at all. The page also sets unrelated custom properties on `svg`.
- At 1×, both are placed under a `visibility:hidden` parent, and their rasters match.

Rasterize at the same page position, and show the paused runtime afresh before capturing it. Edge's tiled rasterization can move a seam pixel when identical markup is placed elsewhere. Tiles kept from an animation frame's partial repaint can also dither gradients by one level.

Environment variables:

- `PORTFOLIO_SCENES=<dir>` tests a website's exported `*.scene.json`.
- `POSTER_EVIDENCE=<dir>` writes the posters and runtime, poster and difference PNGs.

`npm run test:scene-poster-studio` covers the Studio command.

Sizes for the Wwwzard scenes are reported by the test. All four themed posters are under 10 KB gzip, so the optional WebP fallback was not built.
