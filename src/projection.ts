import type {Rect} from './targets.js';
import type {CurrentTarget} from './types.js';

interface Point {x:number;y:number}
interface Box extends Point {w:number;h:number}
type Annotation={t:'box';b:Box;underline?:Box}|{t:'measure';a:Point;b:Point};
/** Coordinates are local snapshots supplied by the caller, never by the event payload. */
export interface ProjectionTask {
  elementId:string;
  kind?:string;
  isNew?:boolean;
  from?:Rect|null;
  to?:Rect|null;
  sourceId?:string;
  sourceRect?:Rect;
}
interface Cursor extends Point {
  id:number;
  task?:ProjectionTask;
  ov?:()=>Annotation[];
}
export interface ProjectionStage {
  cursors:Cursor[];
  guides:{axis:'x'|'y';pos:number;cur:number}[];
  editLines:Iterable<{pts:Point[];owner?:Cursor}>;
}
interface Geometry {base:Rect;live:Rect;source?:Geometry}

export class MissingTarget extends Error {}

function axis(value:number,base:number,size:number,live:number,extent:number) {
  // Only the part of a stroke inside the target responds to a size change.
  // Handles and labels retain their pixel offset outside its bounds.
  const fraction=size>0?Math.max(0,Math.min(1,(value-base)/size)):0;
  return value+(live-base)+fraction*(extent-size);
}
function shifted({base,live}:Geometry) {
  return base.x!==live.x||base.y!==live.y||base.width!==live.width||base.height!==live.height;
}
function gap(p:Point,r:Rect){
  return Math.hypot(Math.max(0,r.x-p.x,p.x-r.x-r.width),Math.max(0,r.y-p.y,p.y-r.y-r.height));
}
function point<T extends Point>(p:T,frame:Geometry):T {
  const {base:b,live:l,source}=frame;
  const x=axis(p.x,b.x,b.width,l.x,l.width),y=axis(p.y,b.y,b.height,l.y,l.height);
  if(!source)return {...p,x,y};
  // For a drag the second anchor can reflow independently. Interpolate the
  // layout displacement between anchors, leaving the host trajectory untouched.
  const distal=gap(p,b),proximal=gap(p,source.base);
  if(!distal)return {...p,x,y};
  const origin=point(p,source),weight=distal/(distal+proximal);
  return {...p,x:x+(origin.x-x)*weight,y:y+(origin.y-y)*weight};
}
function box(b:Box,frame:Geometry):Box {
  const first=point(b,frame);
  const last=point({x:b.x+b.w,y:b.y+b.h},frame);
  return {...first,x:Math.min(first.x,last.x),y:Math.min(first.y,last.y),w:Math.abs(last.x-first.x),h:Math.abs(last.y-first.y)};
}
function annotation(item:Annotation,frame:Geometry):Annotation {
  if(item.t==='measure')return {...item,a:point(item.a,frame),b:point(item.b,frame)};
  return {...item,b:box(item.b,frame),underline:item.underline && box(item.underline,frame)};
}

/** Map the existing performer's output at the paint boundary. The active
 * generator keeps its own coordinates and elapsed time throughout reflow. */
export function liveProjection(resolve:CurrentTarget) {
  const frames=new Map<number,Geometry>();
  const hidden=new Set<number>();
  function projectFrame(engine:ProjectionStage):ProjectionStage {
    const anchors=new Map<number,Geometry>();
    hidden.clear();
    let changed=false;
    const cursors=engine.cursors.map(c=>{
      if(c.task) {
        const base=c.task.to??c.task.from;
        if(!base)throw new MissingTarget('Provide a reference rectangle for projection.');
        const live=resolve(c.task.elementId);
        if(!live)throw new MissingTarget('The target disappeared during playback.');
        const next:Geometry={base,live};
        if(c.task.sourceId&&c.task.sourceRect){
          const from=resolve(c.task.sourceId);
          if(!from)throw new MissingTarget('The source disappeared during playback.');
          next.source={base:c.task.sourceRect,live:from};
          if(!from.visible)hidden.add(c.id);
        }
        frames.set(c.id,next);
        if(!live.visible)hidden.add(c.id);
        if(c.task.kind==='text' && c.task.isNew)anchors.set(Math.round(base.x),next);
      }
      const frame=frames.get(c.id);
      if(!frame)return c;
      if(hidden.has(c.id)){changed=true;return {...c,ov:undefined};}
      if(!shifted(frame)&&(!frame.source||!shifted(frame.source)))return c;
      changed=true;
      const copy=point(c,frame);
      if(c.ov)copy.ov=()=>c.ov!().map(item=>annotation(item,frame));
      return copy;
    });
    if(!changed)return engine;
    const guides=engine.guides.map(g=>{
      const frame=anchors.get(g.pos);
      return !frame||g.axis!=='x'?g:{...g,cur:g.cur+frame.live.x-frame.base.x};
    });
    const editLines=Array.from(engine.editLines).filter(line=>!line.owner||!hidden.has(line.owner.id)).map(line=>{
      const frame=line.owner && frames.get(line.owner.id);
      if(!frame||!line.owner)return line;
      return {...line,pts:line.pts.map(p=>point(p,frame)),owner:point(line.owner,frame)};
    });
    return {...engine,cursors,guides,editLines};
  }
  function afterPaint(view:{cursorEls:Map<number,HTMLElement>}){
    for(const [id,el] of view.cursorEls)el.style.visibility=hidden.has(id)?'hidden':'';
  }
  return {projectFrame,afterPaint};
}
