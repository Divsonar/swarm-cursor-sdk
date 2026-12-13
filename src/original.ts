/** Optional, explicit local-file adapter. This module contains no runtime,
 * network loader, page capture, extension startup or third-party assets. */
import {playBatch} from './host.js';
import {center,departure,layer} from './cursor.js';
import type {Renderer} from './types.js';

const pin='eef4b5e38dcfe30064d5272d8ce5ee738d855f80';
const expected='b3b16e41ea033e3dd9870f9adcb0f5398d41d35a45d0f2dcc8ef5a4d3b245d40';
const mismatch='Incompatible swarm.js. Select the unmodified raw file at '+pin+' (not a web page or a bundled copy).';

interface Point {x:number;y:number}
interface Pointer extends Point {id:number;press:number;name:string}
interface Motion {
  nextId:number;
  tempo:number;
  makeCursor(x:number,y:number):Pointer;
  moveTo(cursor:Pointer,end:()=>Point,config:{bend:number}):Generator<void,void,number>;
  click(cursor:Pointer):Generator<void,void,number>;
}
interface Surface {
  cursorEls:Map<number,HTMLElement>;
  cursorsEl:HTMLElement;
  renderCursors(frame:{vp:{sx:number;sy:number;ox:number;oy:number};cursors:Pointer[]}):void;
}
interface LocalModule {Engine:{prototype:Motion};View:{prototype:Surface}}

async function fromLocalFile(file:Blob):Promise<LocalModule>{
  if(!(file instanceof Blob))throw new TypeError('Select a local swarm.js File. Paths and URLs are not accepted.');
  if(file.size!==153179)throw new Error(mismatch);
  if(!globalThis.crypto?.subtle)throw new Error('File verification needs HTTPS or localhost.');
  const bytes=await Blob.prototype.arrayBuffer.call(file);
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  if(Array.from(digest,n=>n.toString(16).padStart(2,'0')).join('')!==expected)throw new Error(mismatch);

  // Extract declarations only from the verified bytes. Skip both extension
  // entry points, the document snapshot pipeline, styles and the audio system.
  // Exact UTF-8 byte spans of the pinned syntax tree. The digest check
  // above is mandatory before interpreting offsets or importing a byte.
  const program=new Blob([
    bytes.slice(594,5328), '\n',      // pointer constants and helpers
    bytes.slice(70897,91588), '\n',   // view declaration
    bytes.slice(91671,123311),       // motion declaration
    '\nexport { Engine, View };\n',
  ],{type:'text/javascript'});
  const url=URL.createObjectURL(program);
  try{
    const module:LocalModule=await import(/* webpackIgnore: true */ /* @vite-ignore */ url);
    return module;
  }catch(cause){
    throw new Error('Could not load the verified local module. This optional adapter needs browser support for blob: module imports. Keep your security policy and use the built-in cursor if blocked.',{cause});
  }finally{
    URL.revokeObjectURL(url);
  }
}

/** Experimental bridge to a single, user-selected extension source revision.
 * The host must obtain its own permission. No download, storage or fallback. */
export async function originalRenderer(file:Blob):Promise<Renderer>{
  const {Engine,View}=await fromLocalFile(file);
  return {play(context){
    return playBatch(context,({target,source},change,index)=>{
      // Never construct the extension's page UI or its introductory swarm.
      // Borrow just the verified cursor methods with per-event state.
      const motion:Motion=Object.create(Engine.prototype);
      motion.nextId=index;
      motion.tempo=1;
      const {root,plane}=layer('original');
      const view:Surface=Object.create(View.prototype);
      view.cursorEls=new Map();
      view.cursorsEl=plane;
      const origin=departure(target,source);
      const pointer=motion.makeCursor(origin.x,origin.y);
      const frame={vp:{sx:0,sy:0,ox:0,oy:0},cursors:[pointer]};
      let end=center(target);
      const travel=motion.moveTo(pointer,()=>end,{bend:index%2 ? -.08 : .08});
      travel.next();
      let press:ReturnType<Motion['click']>|undefined;
      let released:number|undefined;
      document.body.append(root);
      return {
        paint(anchors,elapsed,delta){
          end=center(anchors.target);
          if(!press && travel.next(delta/1000).done){
            press=motion.click(pointer);
            press.next();
          }else if(press&&released===undefined&&press.next(delta/1000).done){
            released=elapsed;
            pointer.press=0;
          }
          if(press)Object.assign(pointer,end);
          view.renderCursors(frame);
          const el=view.cursorEls.get(pointer.id);
          if(!el)throw new Error('The selected runtime did not produce a cursor.');
          el.style.position='absolute';
          el.style.inset='0 auto auto 0';
          const age=released===undefined?0:elapsed-released;
          plane.style.opacity=String(Math.max(0,Math.min(1,(430-age)/210)));
          context.progress?.(change,{visible:age<430,applied:!!press},context.replay);
          return age>=430;
        },
        remove(){root.remove();view.cursorEls.clear();},
      };
    });
  }};
}
