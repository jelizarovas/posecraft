import type {MapDocument, MapPoint} from './map.js';
import {MapController} from './map-runtime.js';

export interface MapCameraTracking {actor: string | null; following: boolean}

export interface MapViewSnapshot {
  format: 'posecraft-map-view-state'; version: 1;
  camera: {x: number; y: number; zoom: number; tracking?: MapCameraTracking};
  scene: ReturnType<MapController['snapshot']>;
}
export interface MapViewStats {
  characters: {mode:string;active:number;reason?:string;updates?:number;paintMs?:number;drawCalls?:number;triangles?:number};
  renderer: 'canvas2d' | 'webgl2'; rendererFallback: string | null;
  gpu: {textureBytes: number; maxTextureBytes: number; geometryBytes: number; geometryBuilds: number; pages: number; textures: number; uploads: number; uploadBytes: number; drawCalls: number; quads: number; evictions: number} | null;
  visibleTiles: number; visibleProps: number; visibleActors: number;
  candidateActors: number; candidateRouteSegments: number;
  occlusionCandidates: number; maskedActors: number; scratchPixels: number;
  art: {requested: number; loaded: number; failed: number};
  totalTiles: number; totalProps: number; drawnFrames: number;
  terrainBuilds: number; sceneryBuilds: number; viewQueries: number; paintMs: number;
  cachedTiles: number; cachedProps: number;
  terrainCache: {tiles: number; pixels: number; materials: number; builds: number; pending: boolean; maxPixels: number; rasterScale: number; chunks: number; completed: number; tilePixels: number; tileBuilds: number; visibleChunks: number; workingSetPixels: number; workSlices: number; buildMs: number; staging: number; swaps: number; resamples: number; previewBuilds: number};
  sceneryCache: {chunks: number; pixels: number; maxPixels: number; rasterScale: number; builds: number; pending: boolean; visibleChunks: number; workingSetPixels: number; buildMs: number; fallbackDraws: number; detailPixels: number; coarsePixels: number; coarseChunks: number; lodReuses: number; coarseDraws: number};
  backingWidth: number; backingHeight: number;
  camera: {x: number; y: number; zoom: number; tracking?: MapCameraTracking};
  visitedChunks: number; candidateTiles: number; candidateProps: number;
}
export interface MapViewPreferences {
  movementMode: 'auto' | 'walk' | 'run';
  followOnMove: boolean;
  maxPixelRatio: number;
  shadows: boolean;
  showRoute: boolean;
  reducedMotion: boolean | 'system';
}
export interface MapView {
  preferences(): MapViewPreferences;
  /** Update display and pointer movement preferences without resetting the scene. */
  setPreferences(options: Partial<MapViewPreferences>): MapViewPreferences;
  controller: MapController;
  /** Settles after referenced image loads finish; failed images use fallback art and call onError. */
  ready: Promise<void>;
  /** Lightweight visible action state; movement remains owned by MapController. */
  setActorPresentation(id:string,state:({action:string;carrying?:string|null;target?:MapPoint|null;[key:string]:unknown})|null):void;
  setCropStages(stages:Map<string,number>):void;
  setPlayerOutline(enabled:boolean):void;
  setHiddenProps(ids:Iterable<string>):void;
  setTreeStages(stages:Map<string,number>):void;
  invalidate():void;
  setParkedWagon(state:(MapPoint & {cartFacing:number;carrying?:string|null;logCount?:number})|null):void;
  moveTo: MapController['moveTo'];
  /** Center the camera on continuous grid coordinates. */
  panTo(x: number, y: number): void;
  /** Zoom is clamped to 0.45–5. */
  zoomTo(value: number): void;
  /** Recenter once; does not lock the camera to the actor. */
  focusActor(id: string): void;
  visitActor(id: string): Promise<void>;
  /** Smoothly recenter and follow until a drag, pinch, keyboard pan or explicit stop. */
  followActor(id: string): void;
  stopFollowing(): void;
  cameraTracking(): MapCameraTracking;
  /** Coordinates relative to the canvas, in CSS pixels. */
  screenToMap(x: number, y: number): MapPoint;
  mapToScreen(point: MapPoint): MapPoint;
  snapshot(): MapViewSnapshot;
  restore(state: MapViewSnapshot): Promise<void>;
  play(): void; pause(): void;
  frameTiming(): {drawnFrames:number;paintMs?:number;characters:MapViewStats['characters']};
  stats(): Partial<MapViewStats>;
  dispose(): void;
}
export function mountMap(element: HTMLElement, map: MapDocument, options?: {
  loadCharacters?: (map:MapDocument, invalidate:()=>void)=>Promise<{
    prepare(actors:ReturnType<MapController['visibleFrame']>['actors'], reduced:boolean, zoom:number, timeMs:number, presentations:ReadonlyMap<string,{action:string;since:number;[key:string]:unknown}>):void|boolean;
    frame(id:string):{image:CanvasImageSource;x:number;y:number;width:number;height:number;spec:{anchorX:number;anchorY:number;width:number;height:number}}|undefined;
    stats():MapViewStats['characters'];dispose():void;
  }>;
  onEvent?: NonNullable<ConstructorParameters<typeof MapController>[1]>['onEvent'];
  onError?: (error: Error) => void;
  execution?: 'worker' | 'main';
  /** GPU static layers with compatible Canvas2D actors. Falls back on context loss or unsupported hardware. */
  renderer?: 'canvas2d' | 'webgl2' | 'auto';
  autoplay?: boolean;
  movementMode?: 'auto' | 'walk' | 'run';
  maxPixelRatio?: number;
  shadows?: boolean;
  showRoute?: boolean;
  /** Where W A S D, Space and E are heard: the focused map (default) or the whole document, ignoring form controls. */
  keyboard?: 'canvas' | 'document';
  /** Automatically follow accepted movement commands. Defaults to false. */
  followOnMove?: boolean;
  onCameraChange?: (tracking: MapCameraTracking) => void;
  onActorInteract?: (actorId: string, player: MapPoint) => void;
  onActorInspect?: (actorId: string) => boolean;
  worldItems?: Array<MapPoint & {
    id:string; hidden?:boolean; overlay?:boolean;
    bounds:{x:number;y:number;width:number;height:number};
    draw(context:CanvasRenderingContext2D,bounds:{x:number;y:number;width:number;height:number}):void;
    select(gait:'walk'|'run'):void;
  }>;
  reducedMotion?: boolean | 'system';
}): MapView;
