import type {BakedSpriteSkin,SpriteAtlasDimensions,SpriteBinding,SpritePuppet,SpriteRig} from './sprite-puppet.js';

export interface SpritePuppetFrameState {
  time:number;
  playing:boolean;
  reducedMotion:boolean;
}

export interface SpritePuppetMountOptions {
  autoplay?:boolean;
  reducedMotion?:'system'|boolean;
  label?:string;
  bindings?:Record<string,SpriteBinding>;
  baked?:BakedSpriteSkin;
  maxDpr?:number;
  time?:number;
  overrides?:Record<string,number>;
  focus?:string|null;
  onFrame?:(state:SpritePuppetFrameState)=>void;
  onError?:(error:Error)=>void;
}

export interface SpritePuppetPlayer {
  readonly ready:Promise<void>;
  readonly atlas:HTMLImageElement|null;
  readonly canvas:HTMLCanvasElement;
  readonly rig:SpriteRig;
  readonly time:number;
  readonly playing:boolean;
  readonly reducedMotion:boolean;
  play():void;
  pause():void;
  seek(seconds:number):void;
  setOverrides(overrides:Record<string,number>,focus?:string|null):void;
  dispose():void;
}

export interface SpriteAtlasCacheStats {
  entries:number;
  totalRefs:number;
  decodedBytes:number;
}

export interface SpritePuppetEmbedSnippet {
  packageEntries:string[];
  atlas:SpriteAtlasDimensions;
  html:string;
  css:string;
  code:string;
}

export function spriteAtlasCacheStats():SpriteAtlasCacheStats;
export function mountSpritePuppet(element:HTMLElement,document:SpritePuppet,options?:SpritePuppetMountOptions):SpritePuppetPlayer;
export function createSpritePuppetEmbed(document:SpritePuppet,options?:{label?:string;elementId?:string;puppetURL?:string}):SpritePuppetEmbedSnippet;
