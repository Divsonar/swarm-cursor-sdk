import type {Target} from './targets.js';

export type {Target};

// Compatibility vocabulary, independent of the site's timing implementation.
const choices=[
  [1,'1\u00d7'],[2,'2\u00d7'],[3,'3\u00d7'],[5,'5\u00d7'],[8,'8\u00d7'],[10,'10\u00d7'],
  ['auto','Auto'],['instant','Instant'],
] as const;
export type PlaybackSpeed = (typeof choices)[number][0];
export const PLAYBACK_SPEEDS = Object.freeze(choices.map(([value])=>value));
export function isPlaybackSpeed(value:unknown):value is PlaybackSpeed {
  return choices.some(([key])=>key===value);
}
export function speedLabel(value:PlaybackSpeed):string {
  const choice=choices.find(([key])=>key===value);
  if(!choice)throw new TypeError('Unsupported playback speed.');
  return choice[1];
}
export type TaskKind = Transfer|'text'|'style'|'box'|'asset'|'line'|'remove';

interface Action {
  /** Unique ID for this committed application action. Never reused for a retry. */
  readonly id: string;
  /** Stable key understood by the consumer's resolver. */
  readonly target: string;
  readonly dependsOn?: readonly string[];
  readonly beforeText?: string;
  readonly text?: string;
  readonly isNew?: boolean;
}

type Transfer = 'move'|'resize'|'duplicate';
/** Two-anchor gestures require both live keys. Only semantic keys cross the boundary. */
export type Change = Action & (
  | {readonly kind:Transfer; readonly source:string}
  | {readonly kind:Exclude<TaskKind,Transfer>; readonly source?:never}
);

export type Committed = Change & {readonly type:'committed'};
export type Input = Committed | {readonly type:'started'|'failed';readonly id:string};
export type Outcome = 'pending'|'played'|'replayed'|'failed'|'duplicate'|'cancelled'|'unresolved'|'empty';
export interface Result {readonly status:Outcome;readonly ids:readonly string[]}
export type Resolver = (key:string)=>Element|null|undefined;
export type CurrentTarget = (key:string)=>Target|null;

/** One validated batch. Resolve semantic keys again on every frame. */
export interface RendererContext {
  readonly changes:readonly Change[];
  readonly replay:boolean;
  readonly resolve:(key:string,owned?:WeakMap<Element,Animation>)=>Target|null;
  readonly speed:PlaybackSpeed;
  readonly muted:boolean;
  readonly reduced:boolean;
  readonly previous?:unknown;
  readonly progress?:(change:Change,paint:Readonly<Paint>,replay:boolean)=>void;
}
export interface Paint {
  readonly visible:boolean;
  readonly applied?:boolean;
  readonly textLength?:number;
  readonly editing?:boolean;
  readonly selecting?:boolean;
  readonly width?:number;
  readonly height?:number;
  readonly offsetX?:number;
  readonly offsetY?:number;
  readonly scale?:number;
}

interface Controls {
  /** Retire visual work without touching application state. */
  cancel():void;
  setMuted(value:boolean):void;
  setSpeed(rate:PlaybackSpeed):void;
  pause():void;
  resume():void;
}
export interface Playback extends Controls {
  readonly finished:Promise<{status:'played'|'unresolved';record?:unknown}>;
}
/** One renderer per mount. Playback owns the lifetime of a single visual batch. */
export interface Renderer {
  play(context:RendererContext):Playback;
  unlockAudio?():void;
  dispose?():void;
}
/** Compatibility names for existing host integrations. */
export type Presentation = Renderer;
export type PresentationContext = RendererContext;

export interface MountOptions {
  resolve:Resolver;
  /** Omit for the built-in first-party cursor. */
  renderer?:Renderer;
  /** Compatibility alias. Supply at most one renderer. */
  presentation?:Presentation;
  speed?:PlaybackSpeed;
  muted?:boolean;
  reducedMotion?:boolean;
  onProgress?:PresentationContext['progress'];
  onResult?:(result:Result)=>void;
}

export interface Swarm extends Controls {
  feed(input:Input|readonly Committed[]):Promise<Result>;
  replay():Promise<Result>;
  resolve(key:string):Target|null;
  watch(key:string,listener:(target:Target|null)=>void):()=>void;
  unlockAudio():void;
  dispose():void;
}
