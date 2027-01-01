import {Ajv} from 'ajv';
import {randomUUID} from 'node:crypto';
import type {Conversation,Shot} from '../../shared/director.ts';
import {decode,MediaError,post} from '../media/providers.ts';
import type {Cloud} from './cloud.ts';
import type {Cartoon} from './cartoon.ts';

export type Design={
  original:number; title:string; transcript:string; seconds:number; art:string;
  text:string; color:string; camera:number; x:number; y:number;
  objects:{shape:'box'|'sphere'|'cylinder'|'torus'; color:string; size:number;
    x:number; y:number; endX:number; endY:number; rotation:number}[];
};
type Script={style:'2D'|'3D'; title:string; music:string; scenes:Design[]};
export type State={
  chat:Conversation; music:string; designs:Design[]; render:boolean;
  pending:{text:string;sceneId?:string}[];
  score?:string; scoreCredit?:Conversation['musicCredit']; voices:Record<string,string>;
  cartoon?:Cartoon;
};
const record=(properties:Record<string,unknown>)=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const copy=(maxLength:number,minLength=1)=>({type:'string',maxLength,minLength,pattern:'^[^<>\\x00-\\x1f]*$'});
const color={type:'string',pattern:'^#[0-9a-fA-F]{6}$'};
const number=(minimum:number,maximum:number)=>({type:'integer',minimum,maximum});
const pos=number(0,100);
const schema=record({
  style:{type:'string',enum:['2D','3D']},title:copy(90),music:copy(400),
  scenes:{type:'array',minItems:1,maxItems:8,items:record({
    original:number(0,8),title:copy(90),transcript:copy(240),seconds:number(2,15),art:copy(900),
    text:copy(120,0),color,camera:number(-180,180),x:pos,y:pos,
    objects:{type:'array',minItems:1,maxItems:10,items:record({
      shape:{type:'string',enum:['box','sphere','cylinder','torus']},color,size:number(1,35),x:pos,y:pos,
      endX:pos,endY:pos,rotation:number(-360,360),
    })},
  })},
});
const validate=new Ajv().compile<Script>(schema);
// Gemini constrains the JSON structure. VeoX validates all limits before use.
const providerSchema=JSON.parse(JSON.stringify(schema,(name,value)=>
  /^(pattern|minLength|maxLength|minItems|maxItems|minimum|maximum)$/.test(name)?undefined:value));
const base='https://generativelanguage.googleapis.com/v1beta/';
export async function gemini(cloud:Cloud,key:string,signal:AbortSignal,parts:unknown[],structured=false){
  const json=await post('Gemini',base+'models/gemini-3.5-flash-lite:generateContent',{
    headers:{'Content-Type':'application/json','x-goog-api-key':key},
    body:JSON.stringify({contents:[{role:'user',parts}],generationConfig:structured?
      {responseMimeType:'application/json',responseJsonSchema:providerSchema}:undefined}),
  },signal,cloud.send);
  const text=json?.candidates?.[0]?.content?.parts?.find((part:{text?:string;thought?:boolean})=>part.text&&!part.thought)?.text;
  if(typeof text!=='string'||!text.trim())throw new MediaError('Gemini returned no usable text. Try rephrasing.');
  return text.trim();
}
export async function music(cloud:Cloud,key:string,prompt:string,signal:AbortSignal){
  if(!cloud.billing||cloud.freeOnly||cloud.oracle)throw new MediaError('Paid music disabled.');
  const data=await post('Lyria',base+'interactions',{
    headers:{'Content-Type':'application/json','x-goog-api-key':key},
    body:JSON.stringify({model:'lyria-3-clip-preview',store:false,input:'Instrumental music only, no vocals. Loopable underscore for narration. '+prompt}),
  },signal,cloud.send);
  return decode(data?.steps?.filter((s:{type:string})=>s.type==='model_output')
    .flatMap((s:{content:unknown[]})=>s.content).find((c:{type:string})=>c?.type==='audio')?.data);
}

export async function plan(state:State,cloud:Cloud,key:string,signal:AbortSignal){
  const {chat,pending,designs}=state;
  const only=pending.length===1&&pending[0].sceneId;
  const index=only?chat.scenes.findIndex(s=>s.id===only):-1;
  const preview=chat.preview;
  const brief=[
    'Direct a coherent, original animated short. Write in English unless another narration language is explicitly requested.',
    preview
      ?'Return just one 4-second scene, with a short title and captions. The preview can show only animated geometric objects and text over a plain background. Convey the subject through shapes, colors and motion.'
      :'For a new film without a requested duration, aim for 15–30 seconds over 3–5 scenes. Compose for 16:9 landscape. Establish the subject, develop the action, then land on a clear final image.',
    'Use up to 8 scenes totaling at most 60 seconds. Keep each spoken transcript under two words per second.',
    'Supply a detailed standalone widescreen background art prompt per scene, repeating important character and style details. No lettering in artwork.',
    'Use animated foreground objects as parts of the subject in 3D or small graphic accents in 2D. Coordinates and sizes are percentages, origin top left. Animate between start and end. Camera is yaw in degrees.',
    'Use short high-contrast titles inside the safe area (x 25–75, y 15–78). Omit unnecessary titles. Reserve space for subtitles. Never insert VeoX branding. Describe instrumental music. Follow directions in order.',
    'Use original=0 for new scenes. For existing scenes preserve their original number and unchanged fields exactly.',
    'Follow the validation rules in this schema '+JSON.stringify(schema),
    index>=0?'Return ONLY a replacement for scene '+(index+1)+'.':'Return the entire revised film.',
    'Current film '+JSON.stringify({style:chat.style,title:chat.title,music:state.music,scenes:designs.map((d,i)=>({...d,original:i+1}))}),
    'Directions '+JSON.stringify(pending.map(d=>({text:d.text,scene:d.sceneId?chat.scenes.findIndex(s=>s.id===d.sceneId)+1:undefined}))),
  ].join('\n');
  let answer:unknown;
  if(preview==='gemini'&&!key)throw new MediaError('Gemini is disconnected. Reconnect it or start a new local preview.');
  try{
    if(preview==='local'){
      const previous=designs[Math.max(0,index)];
      const direction=pending.at(-1)?.text??'Motion study';
      const title=Array.from(direction.replace(/[<>\x00-\x1f]/g,' ').replace(/\s+/g,' ').trim())
        .slice(0,60).join('')||'Motion study';
      const palette:Record<string,string>={red:'#ef7979',orange:'#ffb161',yellow:'#ffdb79',green:'#83e5ad',
        blue:'#7db7ff',purple:'#ad9bf7',pink:'#f49dcc'};
      const color=palette[title.toLowerCase().match(/\b(red|orange|yellow|green|blue|purple|pink)\b/)?.[0]??'']
        ??previous?.objects[0]?.color??'#85e7ce';
      const style=chat.style==='3D'||chat.style==='Auto'&&/\b3d\b/i.test(direction)?'3D':'2D';
      answer={style,title,music:'Quiet preview',scenes:[{
        original:previous?Math.max(0,index)+1:0,title,transcript:title,seconds:4,art:'Local animation backdrop',
        text:title,color:'#f4f7ff',camera:0,x:50,y:78,
        objects:[{shape:style==='3D'&&/\b(cube|box)\b/i.test(direction)?'box':'sphere',
          color,size:14,x:23,y:62,endX:72,endY:31,rotation:120}],
      }]} satisfies Script;
    }else answer=JSON.parse(await gemini(cloud,key,signal,[{text:brief}],true));
  }
  catch(e){if(e instanceof MediaError)throw e;throw new MediaError('Could not read the scene plan. Try a shorter direction.');}
  if(!validate(answer)||index>=0&&answer.scenes.length!==1)
    throw new MediaError('The proposed plan failed scene validation. Try a shorter direction.');
  const style=chat.style==='Auto'?answer.style:chat.style;
  if(preview){
    if(answer.scenes.length!==1)throw new MediaError('The preview needs one scene. Try a simpler prompt.');
    answer.scenes[0].seconds=4;
  }
  const next=index<0?answer.scenes:designs.map((d,i)=>({...(i===index?answer.scenes[0]:d),original:i+1}));
  if(next.reduce((n,s)=>n+s.seconds,0)>60)throw new MediaError('Please shorten the film to 60 seconds or less.');
  const used=new Set<string>();
  const scenes=next.map((d):Shot=>{
    const i=d.original-1,old=chat.scenes[i],before=designs[i];
    if(old&&used.has(old.id))throw new MediaError('The plan duplicated a scene. Please revise the direction.');
    const id=old?.id??randomUUID();
    used.add(id);
    if(old?.locked)throw new MediaError('A locked scene cannot be changed.');
    if(before?.transcript!==d.transcript)delete state.voices[id];
    return {id,title:d.title,transcript:d.transcript,seconds:d.seconds,
      preview:before?.art===d.art?old?.preview:undefined,
      appearance:{text:d.text,color:d.color,x:d.x,y:d.y,camera:style==='3D'?d.camera:undefined}};
  });
  if(index<0){
    chat.title=answer.title;
    if(state.music!==answer.music){delete state.score;delete state.scoreCredit;}
    state.music=answer.music;
  }
  chat.style=style;
  state.designs=next;
  state.pending=[];
  chat.scenes=scenes;
  chat.messages.push({role:'assistant',text:(preview
    ?(preview==='gemini'?'Gemini planned':'The local template prepared')+' a '+style+' scene. The preview uses shapes, motion and captions.'
    :index<0?'I planned '+scenes.length+(scenes.length===1?' scene':' scenes')+' in '+style+'.':'I revised scene '+(index+1)+' and kept the others intact.')+
    (state.render?' I’ll assemble the film when the artwork is ready.':' Choose Export when the revision is ready.')});
}
