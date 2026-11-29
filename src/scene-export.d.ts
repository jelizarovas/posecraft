import type {SceneDocument} from './schema.js';
export interface SceneFeatureInspection {runtime:'illustration'|'physics';features:string[];reasons:string[]}
export interface SceneExportManifest {format:'posecraft-website';version:1;scene:string;runtime:'illustration'|'physics';features:string[];runtimeURL:string;runtimeManifestURL:string;documentEmbedded:true;dependencies:string[];notes:string[]}
export function inspectSceneFeatures(document:SceneDocument):SceneFeatureInspection;
export function createSceneExport(document:SceneDocument,options?:{runtimeBase?:string;local?:boolean;label?:string;autoplay?:boolean}):{html:string;manifest:SceneExportManifest};
export interface SceneHostInputs {events:string[];variables:Record<string,number|boolean|string>}
export function sceneHostInputs(document:SceneDocument):SceneHostInputs;
export interface RuntimeEmbed {supported:boolean;reasons:string[];file:string;packageEntries:string[];features:string[];html:string;css:string;code:string;events:string[];variables:Record<string,number|boolean|string>}
export function createRuntimeEmbed(document:SceneDocument,options?:{label?:string;elementId?:string;sceneURL?:string}):RuntimeEmbed;
