# Scene posters

A scene poster is the first frame `mountIllustration` paints, saved as a static SVG. A website shows it while the live rig loads and removes it when the rig mounts. It contains no script and no animation, and it is drawn by the runtime's own SVG renderer, so the swap does not change a pixel.

## What the poster is

- The scene's `initial` states at t = 0. Saved actor inputs apply, plus any host inputs set before the first frame (`inputs`, and the theme input below).
- `IllustrationController` evaluates the frame and `renderSVG` draws it, using the same viewBox, bounds, depth order, lighting and material lighting as the runtime. Nothing is redrawn separately.
- Runtime-only markup is removed: `data-*` attributes, `<title>`, `pointer-events` and `aria-hidden`. The root keeps `role="img"` and its `aria-label`.
- Some attributes cannot change what is painted, so they are removed: `opacity="1"`, empty transforms, stroke settings of unstroked leaves, default gradient coordinates, `display="none"` subtrees, and `visibility="visible"` under visible ancestors. Ids get a short `idPrefix-N` form, and unreferenced ids are dropped. The same scene and options always produce the same bytes.
- Reduced motion is excluded. With reduced motion, a host input change advances one fixed step, so that runtime's first frame can differ.

## Theme

Scenes with a numeric actor input (default `night`, 0 = light and 1 = dark) render both values. When the two renders differ only in paint, they are merged into one SVG (`mode: "css"`):

- The root has `class="<idPrefix>"`.
- Paint that changes with the theme (`fill`, `stroke`, `stop-color`, `opacity`, `visibility` and `display`) becomes `style="fill:var(--pN)"`.
- An embedded `<style>` sets the light values on `.<idPrefix>` and the dark values on `[data-theme=dark] .<idPrefix>`.
- A leaf path whose geometry moves with the theme, such as the sun and moon, is emitted once per theme. The copy that is not shown gets `display:none`.

To set a different theme selector, use `theme.darkSelector`. In the CLI, use `--dark-selector`.

If the theme changes geometry inside a group, merging is not exact. The result is then `mode: "variants"`, with `svg: null` and separate `variants.light` and `variants.dark` files. A scene without the input exports one file (`mode: "static"`).

The page switches themes by setting the attribute on an ancestor, for example `<html data-theme="dark">`. The poster must be inline SVG, because page CSS does not reach an `<img src>` SVG. An `<img>` poster always shows light paint.

## API

`posecraft/scene-poster` is a Node- and browser-usable module. It is not part of `@posecraft/runtime`, so it adds nothing to website bundles.

```js
import {exportScenePoster,renderScenePoster} from 'posecraft/scene-poster';
const poster=await exportScenePoster(scene,{idPrefix:'wwz-home',label:'Wwwzard working at his laptop'});
poster.mode;      // 'css' | 'static' | 'variants'
poster.svg;       // one themed SVG, or null in variants mode
poster.variants;  // {light, dark}: static per-theme renders
```

- `exportScenePoster` loads the scene's optional feature providers on demand, as `mountExport` does.
- `renderScenePoster(scene,{providers,...})` is synchronous for callers that already hold providers.
- `scenePosterFrame` returns the evaluated first frame.
- `canonicalPosterSVG` and `resolvePosterTheme` normalize a mounted runtime's SVG and a poster to the same form for comparison.

The functions accept any complete, valid scene document. A scene assembled from shared character and room data can be resolved first and passed in unchanged, for example `exportScenePoster(resolveScene(overlay,{character,room}))`.

## CLI and Studio

```sh
node tools/export-scene-poster.mjs wwwzard.scene.json --out posters --prefix wwz-home --label "Wwwzard working at his laptop"
```

This writes `<name>.poster.svg` and prints the mode, bytes and gzip bytes. The other options are:

- `--variants`: also write `<name>.light.svg` and `<name>.dark.svg`.
- `--no-theme`: export only the saved inputs.
- `--input`, `--light`, `--dark` and `--dark-selector`: configure the theme.
- `--name`: set the output file name.

In Studio, open **More** and choose **Export poster**, next to **Export website illustration**. It downloads the same bytes for the open scene.

## Embedding

```html
<div class="stage">
  <div class="poster" aria-hidden="true"><!-- inline wwz-home.poster.svg --></div>
  <div class="runtime"></div>
</div>
```

- Give the poster and runtime hosts the same box. `.stage>div{position:absolute;inset:0}` and `.stage svg{display:block;width:100%;height:100%}` reproduce the runtime layout. The poster's root uses `width="100%" height="100%"` and the scene viewBox.
- After `mountIllustration` returns, remove the poster or set it to `display:none`. Mounting renders synchronously, and the runtime's first animation frame paints the same frame. Do not hide either layer with `visibility:hidden`: parts with their own `visibility="visible"` attribute stay visible through an inherited `visibility:hidden`.
- If several posters share a page, give each a distinct `idPrefix`. Ids and the theme class are scoped by it.
- Set the theme input on mount from the same value the page uses for `data-theme`. Posters snap between light and dark, while a live scene may tween its input.

## Evidence

`npm run test:scene-poster` mounts the built `@posecraft/runtime` in Edge for the four Wwwzard website scenes, in light and dark. For each one it checks:

- The DOM the first animation frame paints and the poster are identical after normalization.
- Both are captured at the same page position at 1× and 2× DPR, and their rasters match pixel for pixel.

Rasterize at the same page position: Edge's tiled rasterization can move a seam pixel when identical markup is placed elsewhere.

Environment variables:

- `PORTFOLIO_SCENES=<dir>` tests a website's exported `*.scene.json`.
- `POSTER_EVIDENCE=<dir>` writes the posters and runtime, poster and difference PNGs.

`npm run test:scene-poster-studio` covers the Studio command.

Sizes for the Wwwzard scenes are reported by the test. All four themed posters are under 10 KB gzip, so the optional WebP fallback was not built.
