/** Expression crossfade state: the emotion shown, the offsets a blend started from, and seconds since it started. */
export interface ExpressionState {emotion:string|undefined;from:Record<string,number>|null;elapsed:number}
/** Offsets for `state`, crossfaded over the pack's `expressionBlend` (default 0.25 s). `snap` shows `emotion` at once. */
export function expressionOffsets(pack:{expressions?:Record<string,Record<string,number>>;expressionBlend?:number},state:ExpressionState,emotion?:string,snap?:boolean):Record<string,number>;
/** Advance an expression blend; a changed emotion restarts it from the offsets showing now. */
export function stepExpression(pack:{expressions?:Record<string,Record<string,number>>;expressionBlend?:number},state:ExpressionState,emotion:string|undefined,dt:number,snap?:boolean):ExpressionState;
/** Offsets at `time` for `base` then ascending [time, emotion] keys, crossfaded like `stepExpression`; a pure function of time for seeking. */
export function keyedExpressionOffsets(pack:{expressions?:Record<string,Record<string,number>>;expressionBlend?:number},base:string|undefined,keys:ReadonlyArray<readonly [number,string]>|undefined,time:number):Record<string,number>;
