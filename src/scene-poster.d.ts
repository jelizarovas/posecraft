import type {SceneDocument} from './schema.js';
import type {Frame} from './scene.js';
import type {IllustrationProviders} from './illustration.js';

/** Host actor inputs applied before the first frame: {actor:{input:value}}. */
export type PosterInputs=Record<string,Record<string,string|number|boolean>>;
export interface PosterTheme {
  /** Numeric actor input that carries the theme. Default "night". */
  input?:string;
  /** Input value for the light theme. Default 0. */
  light?:number;
  /** Input value for the dark theme. Default 1. */
  dark?:number;
  /** Selector for elements that set light paint for their descendants. Default "[data-theme=light]". */
  lightSelector?:string;
  /** Selector for elements that set dark paint for their descendants. Default "[data-theme=dark]".
   * The nearest ancestor matching either selector decides; with neither, the poster is light. */
  darkSelector?:string;
}
export interface ScenePosterOptions {
  /** Feature providers mountIllustration needs for this scene. exportScenePoster loads them. */
  providers?:IllustrationProviders&Record<string,unknown>;
  /** Prefix for every id and themed custom property. Letters, digits, - and _; starts with a
   * letter. Defaults to scenePosterPrefix(document). */
  idPrefix?:string;
  /** Accessible name on the root. Defaults to the scene name. */
  label?:string;
  inputs?:PosterInputs;
  /** false exports one static poster from the saved inputs. */
  theme?:PosterTheme|false;
}
export interface ScenePoster {
  /** css: one SVG whose themed paint is CSS custom properties. static: the theme input is absent or changes nothing.
   * variants: the theme changes geometry inside groups; use the per-theme files. */
  mode:'css'|'static'|'variants';
  /** The SVG to embed, or null in variants mode. */
  svg:string|null;
  /** Static per-theme renders. */
  variants:{light:string;dark?:string};
  /** Actors whose theme input the poster sets. */
  actors:string[];
  idPrefix:string;
  lightSelector?:string;
  darkSelector?:string;
  reason?:string;
}
/** The default idPrefix shared by the API, Studio and the CLI: "pc-" and the scene id. */
export function scenePosterPrefix(document:{id?:string}):string;
/** Merge light and dark renderSVG output for one scene into a themed poster. */
export function mergeScenePosterThemes(lightMarkup:string,darkMarkup:string,options?:{idPrefix?:string;label?:string;lightSelector?:string;darkSelector?:string}):Omit<ScenePoster,'actors'|'idPrefix'>;
/** The first frame mountIllustration paints, before any time advances. */
export function scenePosterFrame(document:SceneDocument,options?:{providers?:ScenePosterOptions['providers'];inputs?:PosterInputs}):{document:SceneDocument;frame:Frame};
/** Render a complete scene document's first frame as a static, script-free SVG poster. */
export function renderScenePoster(document:SceneDocument,options?:ScenePosterOptions):ScenePoster;
/** renderScenePoster with the scene's optional feature providers loaded on demand. */
export function exportScenePoster(document:SceneDocument,options?:ScenePosterOptions):Promise<ScenePoster>;
/** Normalize renderSVG output, or a mounted runtime's serialized SVG, to poster form. */
export function canonicalPosterSVG(markup:string,options?:{idPrefix?:string;label?:string;sorted?:boolean}):string;
/** Resolve a theme-merged poster to the static SVG one theme displays. */
export function resolvePosterTheme(markup:string,theme:'light'|'dark',options?:{sorted?:boolean}):string;
export interface PosterMarkupNode {tag?:string;attrs?:[string,string][];children?:PosterMarkupNode[];text?:string}
export function parsePosterMarkup(markup:string):PosterMarkupNode;
export function serializePosterMarkup(node:PosterMarkupNode):string;
