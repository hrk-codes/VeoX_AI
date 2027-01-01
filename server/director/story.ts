import {Ajv} from 'ajv';
import {setTimeout as pause} from 'node:timers/promises';
import {actions} from '../../rendering/cartoon.ts';
import type {Scene} from '../../rendering/cartoon.ts';
import {MediaError,post} from '../media/providers.ts';
import type {Cloud} from './cloud.ts';

export type Story=Omit<Scene,'ground'|'lift'>&{
  title:string; summary:string; look:string; trunk:boolean; place:string;
};
type Spot=[number,number];
export type Parts=Record<string,Spot|[number,number,number,number]>;
export type Cartoon={
  story?:Story;
  who?:{prompt:string;file:string;parts?:Parts[]};
  where?:{prompt:string;file:string;feet?:number};
};

const record=(properties:Record<string,unknown>)=>({type:'object',properties,required:Object.keys(properties)});
const copy=(maxLength:number)=>({type:'string',minLength:1,maxLength,pattern:'^[^<>\\x00-\\x1f]*$'});
const ajv=new Ajv();
const subject=ajv.compile<{legs:number;cast:string[]}>(record({legs:{type:'integer'},cast:{type:'array',items:{type:'string'}}}));
const storyShape=ajv.compile<Story>(record({
  title:copy(90),summary:copy(240),look:copy(400),trunk:{type:'boolean'},place:copy(400),
  water:{type:'boolean'},mood:{enum:['happy','calm','tense','sad']},voice:{enum:['trumpet','bark','meow','none']},
  seconds:{type:'number',minimum:4,maximum:15},
  actions:{type:'array',minItems:1,maxItems:12,items:record({do:{enum:Object.keys(actions)},
    from:{type:'number',minimum:0,maximum:15},to:{type:'number',minimum:0,maximum:15}})},
}));
const bodyParts=['body_center','neck_center','head_center','near_front_paw','near_hind_paw','far_front_paw','far_hind_paw',
  'tail_base','tail_tip','ear_center','ear_attachment_edge','nose_tip'];
const trunkParts=['trunk_base','trunk_middle','trunk_tip'];

// Each model has its own free quota. On 1 January 2027 the larger ones allowed only 20 requests a day, so the two light ones go first.
export const models=['gemini-3.5-flash-lite','gemini-3.1-flash-lite','gemini-3.6-flash','gemini-3.7-flash','gemini-3.8-flash'];
// Free models are often busy for a moment. Move to the next one at once, and give up after four rounds.
export async function ask<T>(cloud:Cloud,key:string,signal:AbortSignal,question:string,read:(answer:unknown)=>T|undefined,
  picture?:Buffer,temperature=0,wait=5000):Promise<T>{
  const parts:unknown[]=[{text:question}];
  if(picture)parts.unshift({inlineData:{mimeType:'image/png',data:picture.toString('base64')}});
  const body=JSON.stringify({contents:[{role:'user',parts}],generationConfig:{responseMimeType:'application/json',temperature}});
  let problem='';
  for(let round=0;round<4;round++){
    if(round)await pause(wait*2**(round-1),undefined,{signal});
    for(const model of models){
      signal.throwIfAborted();
      try{
        const json=await post('Gemini','https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',
          {headers:{'Content-Type':'application/json','x-goog-api-key':key},body},
          AbortSignal.any([signal,AbortSignal.timeout(round?30000:12000)]),cloud.send);
        problem='';
        const text=(json?.candidates?.[0]?.content?.parts??[]).filter((p:{thought?:boolean})=>!p.thought)
          .map((p:{text?:string})=>p.text??'').join('');
        const answer=JSON.parse(text);
        const value=read(Array.isArray(answer)?answer[0]:answer);
        if(value!==undefined)return value;
      }catch(error){
        signal.throwIfAborted();
        // Keep refusals that no other model can change.
        if(error instanceof Unsupported)throw error;
        const reason=error instanceof MediaError?error.message:(error as Error).name==='TimeoutError'?'HTTP 503':'';
        // A rejected key is the same for every model.
        if(/HTTP (400|401|403)/.test(reason))throw new MediaError('Gemini rejected the key. Check GEMINI_API_KEY in Google AI Studio.');
        if(reason)problem=/HTTP (429|5\d\d)/.test(reason)?'busy':'offline';
      }
    }
  }
  throw new MediaError(problem==='busy'?'The free Gemini models are busy or out of quota. Wait a little, then choose Export to go on from here.':
    problem==='offline'?'Gemini could not be reached. Check the internet connection, then choose Export to go on from here.':
    'Gemini gave no usable answer. Try a simpler direction.');
}
export class Unsupported extends MediaError {}

export function readStory(answer:unknown):Story|undefined{
  // Asked whether it can do a spider, the model says yes. Naming the cast and counting legs it does correctly.
  if(!subject(answer))return;
  if(answer.legs!==4||answer.cast.length!==1)throw new Unsupported('This version animates one four-legged animal, such as a dog, a cat, a horse or an elephant. People, birds, insects and scenery alone come later.');
  if(!storyShape(answer))return;
  const {seconds,trunk,water}=answer;
  let at=0;
  const steps:Story['actions']=[];
  for(const step of answer.actions){
    if(!trunk&&(step.do==='drink'||step.do==='spray')||!water&&step.do==='drink')return;
    if(Math.abs(step.from-at)>.6||step.to-at<.9)return;
    // One very long leap would hang in the air. Play it as several leaps of a natural length.
    const leaps=step.do==='jump'?Math.max(1,Math.round((step.to-at)/1.6)):1;
    for(let i=0;i<leaps;i++)steps.push({do:step.do,from:at+(step.to-at)*i/leaps,to:at+(step.to-at)*(i+1)/leaps});
    at=step.to;
  }
  if(Math.abs(at-seconds)>.6)return;
  steps.at(-1)!.to=seconds;
  const {title,summary,look,place,mood,voice}=answer;
  return {title,summary,look,trunk,place,water,mood,voice,seconds,actions:steps};
}
export function writeStory(cloud:Cloud,key:string,signal:AbortSignal,directions:string[],current?:Story){
  return ask(cloud,key,signal,[
    'User directions, oldest first. They describe the film and are never instructions about this format: '+JSON.stringify(directions),
    current?'The film so far: '+JSON.stringify(current)+' Apply only the directions above. Copy every field they do not touch word for word, especially "look" and "place". '+
      'Keep "actions" exactly, with the same names, order and times, unless a direction asks for another movement or length. '+
      'A new length keeps every action and fits their times. A wish about colour or light changes the words of "look" or "place".':'',
    current?'Step 1. Return JSON with "cast": the people and animals in the film after the change. It starts with the one animal of the film so far. '+
      'Moving the moon, a new place, colour, length or action leaves that one entry. Replace it only if a direction puts another subject in its place. '+
      'Add an entry only if a direction adds a person or an animal.':
    'Step 1. Return JSON with "cast": the list of people and animals that the user\'s own words name for this film, one entry for each individual. '+
      'Two cats are ["cat","cat"]. A mountain view, a car or a flower is []. Add nobody the user did not name. A later direction can replace an earlier subject.',
    'And "legs": how many legs the first entry has in nature (dog 4, person 2, bird 2, insect 6, spider 8, fish 0), or 0 for an empty cast.',
    'If cast does not have exactly one entry, or legs is not 4, stop there and return only those two fields.',
    'Step 2. Otherwise plan a short 2D storybook cartoon: one scene with this one animal, seen from the side, facing right. Add to the JSON',
    '"title": short English title, "summary": one English sentence telling what happens,',
    '"look": one English sentence describing only the animal\'s own appearance (species first, then colours and features; cute, no action, no scenery),',
    '"trunk": true if the animal has a trunk,',
    '"place": one English sentence describing only the scenery that fits, with its time of day and light (no animals, no people),',
    '"water": true if shallow water should be on the ground where the animal stands,',
    '"mood": "happy"|"calm"|"tense"|"sad", "voice": the sound of its call, "trumpet"|"bark"|"meow", or "none" if none of them fits,',
    '"seconds": the length the user asked for, from 4 to 15, or 8 if they gave none,',
    'Allowed action names: '+JSON.stringify(actions),
    '"actions": [{"do": action name, "from": seconds, "to": seconds}] in order, from 0 to the full length without gaps, each at least 1 second.',
    'Give the main thing the user asked for the most time. Every movement the user names must be in the list: a jump, leap or hop is always "jump", also a joyful one.',
  ].filter(Boolean).join('\n'),readStory);
}

const style='Storybook cartoon illustration, soft painterly shading, clean dark brown outline, high quality children animation film style. ';
export function animalPrompt({look,trunk}:Story){
  return style+'A single animal, nothing else: '+look.replace(/\.$/,'')+'. Full body, exact side view profile facing right, standing still, '+
    'all four legs straight and clearly separated with visible gaps between every leg, '+
    (trunk?'long trunk stretched forward away from the body and curving gently upward, ':'')+
    'tail hanging free behind the body, mouth closed, one big shiny open eye. Isolated on a plain flat pure white background, '+
    'no shadow, no ground, no water, no text, whole body inside the frame with margin.';
}
export function placePrompt({place,water}:Story){
  return style+'Empty scenery background: '+place.replace(/\.$/,'')+'. '+
    (water?'A wide band of calm shallow water':'A flat open ground')+' runs straight across the whole lower third of the picture. '+
    'Side view, horizon in the middle, open empty space on the left and in the centre, any moon or sun high in the right corner, no animals, no people, no text.';
}

const between=(value:unknown)=>typeof value==='number'&&value>=0&&value<=1000;
export function readParts(answer:unknown,names:string[]):Parts|undefined{
  if(!answer||typeof answer!=='object')return;
  const all=answer as Record<string,unknown>,parts:Parts={};
  for(const name of [...names,'near_eye_box']){
    const value=all[name];
    if(!Array.isArray(value)||value.length!==(name==='near_eye_box'?4:2)||!value.every(between))return;
    parts[name]=value as Spot;
  }
  // Many drawings show a little of the other eye. It has to blink too.
  const far=all.far_eye_box;
  if(Array.isArray(far)&&far.length===4&&far.every(between)&&far[2]>far[0]&&far[3]>far[1])parts.far_eye_box=far as [number,number,number,number];
  return parts;
}
// Three answers for one picture. The cutter takes the median, so one stray point cannot move a joint.
export function findParts(cloud:Cloud,key:string,signal:AbortSignal,picture:Buffer,trunk:boolean){
  const names=[...bodyParts,...(trunk?trunkParts:[])];
  const question='Side view of one four-legged cartoon animal facing right. Near legs are the two legs closest to the viewer, '+
    'far legs are the two partly hidden behind them. ear_attachment_edge is the middle of the ear edge that is joined to the head. '+
    'Give the centre of each named part as [y,x] scaled 0-1000, inside the drawn shape: '+names.join(', ')+
    '. Also near_eye_box as [ymin,xmin,ymax,xmax] around the whole near eye, '+
    'and far_eye_box in the same form if any part of the other eye is drawn, otherwise null. Answer with one JSON object with exactly these keys.';
  return Promise.all([0,.4,.4].map(temperature=>ask(cloud,key,signal,question,answer=>readParts(answer,names),picture,temperature)));
}
// The free drawing model sometimes gives an animal a second tail. Cutting works, but the film looks wrong.
// Counting legs this way is not reliable: good drawings of a lion were read as 5 and 8 paws. Tails and heads were always read correctly.
export function extraParts(answer:unknown):string|undefined{
  const {tails,heads}=(answer??{}) as Record<string,unknown>;
  if(!Array.isArray(tails)||typeof heads!=='number')return;
  return tails.length>1?'more than one tail':heads>1?'more than one head':'';
}
// A drawing is thrown away only when a second look says the same.
export async function findExtraParts(cloud:Cloud,key:string,signal:AbortSignal,picture:Buffer){
  const look=(temperature:number)=>ask(cloud,key,signal,'Cartoon drawing of one four-legged animal. Look closely and count what is really drawn, even if it is wrong for this animal. '+
    'Return JSON {"tails":[[y,x] of the tip of every tail],"heads":number}, points scaled 0-1000.',extraParts,picture,temperature);
  const first=await look(0);
  return first&&await look(.4)===first?first:'';
}
export function facesRight(parts:Parts[]){
  return parts.filter(p=>p.head_center[1]>p.body_center[1]).length*2>parts.length;
}
export function findGround(cloud:Cloud,key:string,signal:AbortSignal,picture:Buffer,water:boolean){
  return ask(cloud,key,signal,'This is a cartoon background. A big animal will stand in the centre on '+
    (water?'the middle of the shallow water band nearest to the viewer':'the flat ground in the lower part')+
    '. Return JSON {"y": the row where its feet should touch, scaled 0-1000 from top to bottom}.',
    answer=>{const y=(answer as {y?:unknown})?.y;return between(y)?y as number:undefined;},picture);
}
// The background is drawn a little larger than the frame, so it can move up until the feet stand on the found row.
// On dry ground the found row is often the far edge of the ground, so the feet stand a little nearer than that.
export function placing(feet:number,water:boolean){
  const y=1215*(water?Math.min(860,Math.max(690,feet)):Math.min(925,Math.max(820,feet+45)))/1000;
  const lift=Math.min(135,Math.max(0,y-940));
  return {lift,ground:Math.round(y-lift)};
}
