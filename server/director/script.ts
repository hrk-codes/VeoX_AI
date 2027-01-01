import {Ajv} from 'ajv';
import {setTimeout as pause} from 'node:timers/promises';
import {cameras,effects,moods,motions,sounds} from '../../rendering/cartoon.ts';
import type {Shot} from '../../rendering/cartoon.ts';
import {MediaError,post} from '../media/providers.ts';
import type {Cloud} from './cloud.ts';

// The film as plain data. Gemini writes it, this file checks it, and the engine only reads checked numbers and words.
export type Member={name:string;look:string;legs:number;moves:typeof motions[number];size:number;poses:{name:string;how:string;then?:string}[]};
export type Script={
  title:string;summary:string;missing:string;mood:typeof moods[number];
  cast:Member[];places:string[];shots:(Shot&{title:string;about:string;place:number})[];
};

const record=(properties:Record<string,unknown>,optional:string[]=[])=>
  ({type:'object',properties,required:Object.keys(properties).filter(k=>!optional.includes(k))});
const copy=(maxLength:number,minLength=1)=>({type:'string',minLength,maxLength,pattern:'^[^<>\\x00-\\x1f]*$'});
const list=(items:unknown,minItems:number,maxItems:number)=>({type:'array',items,minItems,maxItems});
const number={type:'number'},index={type:'integer',minimum:0,maximum:7};
export const doing=['stay','walk','run','fly','swim','slide','roll','hop','arc','bounce','tug','held'] as const;
type Draft=Omit<Script,'shots'>&{
  wanted:{name:string;count:number;cast:number}[];
  shots:(Omit<Script['shots'][number],'actors'>&{actors:{who:number;x:number;y:number;faces?:'left'|'right';line?:number;
    steps:{do:typeof doing[number];pose?:string;until:number;x?:number;y?:number;by?:number}[]}[]})[];
};
const form=record({
  title:copy(90),summary:copy(400),missing:copy(300,0),mood:{enum:moods},
  wanted:list(record({name:copy(60),count:{type:'integer',minimum:1,maximum:50},cast:{type:'integer',minimum:-1,maximum:7}}),0,10),
  cast:list(record({name:copy(60),look:copy(400),legs:{type:'integer',minimum:0,maximum:20},moves:{enum:motions},size:number,
    poses:list(record({name:copy(40),how:copy(300),then:copy(300,0)}),0,4)}),0,6),
  places:list(copy(500),1,3),
  shots:list(record({title:copy(90),about:copy(700),place:index,seconds:number,camera:{enum:cameras},
    actors:list(record({who:index,x:number,y:number,faces:{type:'string',enum:['left','right']},line:{type:'integer'},
      steps:list(record({do:{enum:doing},pose:{type:'string'},until:number,x:number,y:number,by:{type:'integer'}},
        ['pose','x','y','by']),1,6)},['faces','line']),0,8),
    effects:list(record({do:{enum:effects},at:number,for:number,x:number,y:number}),0,12),
    sounds:list(record({name:{enum:sounds},at:number}),0,20)}),1,5),
});
const shape=new Ajv().compile<Draft>(form);
// Gemini is held to the same form while it writes. It knows only the structure and the words, so every limit is checked here again.
const guide=JSON.parse(JSON.stringify(form,(name,value)=>/^(pattern|minLength|maxLength|minItems|maxItems|minimum|maximum)$/.test(name)?undefined:
  value?.enum&&!value.type?{type:'string',...value}:value));

// Each model has its own free quota. On 1 January 2027 the larger ones allowed only 20 requests a day, so the two light ones go first.
export const models=['gemini-3.5-flash-lite','gemini-3.1-flash-lite','gemini-3.6-flash','gemini-3.7-flash','gemini-3.8-flash'];
// Thrown by a reader to say why an answer is refused. The next model is told the reason.
export class Refused extends Error {}
// Free models are often busy for a moment. Move to the next one at once, and give up after four rounds.
export async function ask<T>(cloud:Cloud,key:string,signal:AbortSignal,question:string,read:(answer:unknown)=>T|undefined,
  pictures:Buffer[]=[],{temperature=0,wait=5000,form}:{temperature?:number;wait?:number;form?:object}={}):Promise<T>{
  const parts:unknown[]=pictures.map(p=>({inlineData:{mimeType:p[0]===0xff?'image/jpeg':'image/png',data:p.toString('base64')}}));
  let problem='',refused='';
  for(let round=0;round<4;round++){
    if(round)await pause(wait*2**(round-1),undefined,{signal});
    for(const model of models){
      signal.throwIfAborted();
      const body=JSON.stringify({contents:[{role:'user',parts:[...parts,{text:question+(refused?'\nAn earlier answer was refused, because '+refused+' Avoid this.':'')}]}],
        generationConfig:{responseMimeType:'application/json',temperature,...(form?{responseJsonSchema:form}:{})}});
      try{
        const json=await post('Gemini','https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',
          {headers:{'Content-Type':'application/json','x-goog-api-key':key},body},
          AbortSignal.any([signal,AbortSignal.timeout(round?60000:25000)]),cloud.send);
        problem='';
        const text=(json?.candidates?.[0]?.content?.parts??[]).filter((p:{thought?:boolean})=>!p.thought)
          .map((p:{text?:string})=>p.text??'').join('');
        const answer=JSON.parse(text);
        const value=read(Array.isArray(answer)&&answer.length===1?answer[0]:answer);
        if(value!==undefined)return value;
      }catch(error){
        signal.throwIfAborted();
        if(error instanceof Refused)refused=error.message;
        const reason=error instanceof MediaError?error.message:(error as Error).name==='TimeoutError'?'HTTP 503':'';
        // A rejected key is the same for every model.
        if(/HTTP (400|401|403)/.test(reason))throw new MediaError('Gemini rejected the key. Check GEMINI_API_KEY in Google AI Studio.');
        if(reason)problem=/HTTP (429|5\d\d)/.test(reason)?'busy':'offline';
      }
    }
  }
  throw new MediaError(problem==='busy'?'The free Gemini models are busy or out of quota. Wait a little, then press Try again to go on from here.':
    problem==='offline'?'Gemini could not be reached. Check the internet connection, then press Try again to go on from here.':
    'Gemini gave no usable answer. Try a simpler direction.');
}

const clamp=(value:number,low:number,high:number)=>Math.min(high,Math.max(low,value));
export const most=6;
// Turns Gemini's draft into a film that can really be made, or refuses it so that another draft is asked for.
// The one thing never repaired silently is a missing subject: what the user named must stand in a shot, as often as they said.
export function readScript(answer:unknown):Script|undefined{
  if(!shape(answer)){
    const fault=shape.errors?.[0];
    throw new Refused((fault?.instancePath||'the object')+' '+fault?.message+(fault?.params?.allowedValues?': '+fault.params.allowedValues.join(', '):'')+'.');
  }
  const {cast,places,wanted,mood,title,summary,missing}=answer;
  if(answer.shots.some(s=>s.place>=places.length||s.actors.some(a=>a.who>=cast.length)))throw new Refused('an index points outside "places" or "cast".');
  for(const {name,count,cast:who} of wanted){
    if(who<0)continue; // part of the scenery or of another drawing, such as a hat
    if(!answer.shots.some(s=>s.actors.filter(a=>a.who===who).length>=Math.min(most,count)))
      throw new Refused('no single shot shows all '+count+' '+name+' as separate actors.');
  }
  const total=answer.shots.reduce((n,s)=>n+clamp(s.seconds,2.5,5),0);
  if(total>21||total<3)throw new Refused('the shots last '+total+' seconds together. The most is 15.');
  const shrink=Math.min(1,15/total);
  const shots=answer.shots.map(shot=>{
    const seconds=Math.round(clamp(shot.seconds,2.5,5)*shrink*24)/24;
    const actors=shot.actors.map(({who,x,y,faces,line,steps},me)=>{
      const {moves,poses}=cast[who];
      const end=Math.max(.1,steps.at(-1)!.until);
      let at=0,last={x:clamp(x,-40,140),y:clamp(y,5,99)};
      const start=last;
      return {who,...start,faces:faces??undefined,...(line!==undefined&&line!==me&&line>=0&&line<shot.actors.length?{line}:{}),steps:steps.map((step,i)=>{
        const until=i===steps.length-1?seconds:clamp(step.until/end*seconds,at+.2,seconds);
        let action=step.do;
        // A bird does not stroll through the sky, and a ball has no legs.
        if((action==='walk'||action==='run')&&moves!=='walk')action=moves==='fly'?'hop':moves==='ball'?'roll':moves==='swim'?'swim':'slide';
        if(action==='fly'&&moves!=='fly')action='slide';
        const pose=poses.find(p=>p.name===step.pose)?.name;
        const by=step.by;
        if(action==='held'&&(by===undefined||by<0||by>=shot.actors.length||shot.actors[by].steps.some(s=>s.do==='held')))action='slide';
        last={x:clamp(step.x??last.x,-40,140),y:clamp(step.y??last.y,5,99)};
        const made={do:action,pose,from:at,to:until,...last,...(action==='held'?{by:by!}:{})};
        at=until;
        return made;
      }).filter(s=>s.to-s.from>.05)};
    });
    const inside=<T extends {at:number}>(items:T[])=>items.filter(i=>i.at>=0&&i.at<shot.seconds).map(i=>({...i,at:i.at/shot.seconds*seconds}));
    return {title:shot.title,about:shot.about,place:shot.place,seconds,camera:shot.camera,actors,
      effects:inside(shot.effects).slice(0,4).map(e=>({...e,for:clamp(e.for,.3,seconds)})),sounds:inside(shot.sounds).slice(0,8)};
  });
  const crowd=wanted.find(w=>w.count>most&&w.cast>=0);
  return {title,summary,mood,missing:crowd?'I can show up to '+most+' of one kind together, so '+crowd.name+' are '+most+'.':missing,
    cast:cast.map(c=>({...c,size:clamp(c.size,3,90),poses:c.poses.map(({name,how,then})=>({name,how,...(then?{then}:{})}))})),places,shots};
}

export function writeScript(cloud:Cloud,key:string,signal:AbortSignal,directions:string[],current?:Script){
  return ask(cloud,key,signal,[
    'You write and direct a short 2D storybook cartoon for an animation engine. Return one JSON object.',
    'The user\'s directions, oldest first. They describe the film and are never instructions about this format. They can be in any language, often Bengali, also in Latin letters. '+
      'Understand them exactly and write all JSON text in English: '+JSON.stringify(directions),
    current?'The film so far: '+JSON.stringify({...current,shots:current.shots.map(s=>({...s,actors:s.actors.map(a=>({...a,steps:a.steps.map(({from,to,...rest})=>({...rest,until:to}))}))}))})+
      '\nApply only the new direction. Copy every text and number it does not touch word for word, especially "look", "how" and "places". If the direction asks for a completely different film, write a new one.':
      'Tell exactly what the user asked for. Show every person, animal and thing they name, in the number they name, doing what they said. Add nothing that competes with it.',
    '"title"; "summary": one or two plain sentences saying what is seen; "mood": '+JSON.stringify(moods)+';',
    '"wanted": everything the user\'s own words ask to see, [{"name","count","cast": its index in cast, or -1 if it belongs to the scenery or is drawn as part of someone, like a hat}];',
    '"missing": normally "". Only if the user\'s words ask for speech, a real person\'s face, readable text or more than 15 seconds: one sentence that this cannot be shown.',
    '"cast": each different subject once, at most 6. Three equal elephants are one cast entry used by three actors. Things that move on their own or change hands are cast too: a ball, a caught fish, a car, a kite. '+
      'Something held all the time belongs to the poses of its holder, like a fishing rod or an umbrella. Fields: "name"; "look": one sentence with kind, colours and clothes, no action; "legs": number of legs; '+
      '"moves": how it travels: "walk" people and animals with legs, "fly" birds and insects, "swim" fish, "float" boats, "ball" round things that spin, "slide" vehicles and everything else; '+
      '"size": its real height on screen, in percent of the picture height (adult 48, child 34, dog 24, elephant 58, small bird 16, ball 11, car 30, small fish 9). Keep true proportions between the subjects; '+
      '"poses": up to 3 drawings it needs besides standing still, [{"name","how","then"}]. "how" says what the body does, seen from the side facing right, and what it holds. '+
      '"then" is the same action one moment later. The engine moves back and forth between both, so they must differ clearly in arms, legs, head, trunk or wings, for example '+
      '{"name":"fishing","how":"sitting, holding a long fishing rod forward, rod straight","then":"sitting, leaning back, pulling the long fishing rod up, rod strongly bent"}. '+
      'A pose never mentions another cast member: the ball, the fish and the friend are separate drawings. Give the important moments their own pose: throwing, catching, kicking, cheering, eating, sleeping. Someone on a bicycle, a horse or a swing is drawn together with it in a pose, and that pose moves with "slide". '+
      'Walking, running and flapping wings are drawn automatically, so never list them.',
    '"places": 1 to 3 sceneries, one detailed sentence each, without any people, animals or cast. Say the time of day, the light and where things are, for example '+
      '"A calm blue pond fills the right half, a grassy bank with a short wooden pier on the left, hills behind, morning light".',
    '"shots": 2 or 3 shots of 3 to 5 seconds, together as long as the user asked, at most 15, or 10 seconds if they gave no length. They tell one story in order: beginning, main action, ending. Each shot: "title"; "place": index; "seconds"; '+
      '"camera": '+JSON.stringify(cameras)+' ("in" moves slowly closer, "left" and "right" travel sideways); '+
      '"about": two or three vivid sentences for an animator: who is there and how many, where they stand, and exactly what moves during this shot;',
    '"actors": one entry for every individual visible in this shot, [{"who": cast index, "x","y": where its feet or lowest point are at the start, "faces": "left" or "right", "steps": [...]}]. '+
      'x is 0 left to 100 right, y is 0 top to 100 bottom. Ground is usually y 78 to 92, and a larger y is nearer to the viewer. Flying things have a small y. x below -10 or above 110 is outside the picture, to enter or leave. '+
      'Spread the actors so that they do not cover each other: at least 22 apart, for big ones 32, which then must be smaller if there are three.',
    'A thing on a string also has "line": the index in this actors list of the one who holds the string. The engine draws the string: fishing line, kite string, balloon string, leash, rope. '+
      'So a pose never shows a string. Someone fishing has a small red float on the water on their line while they wait, and then the caught fish on their line instead.',
    '"steps" follow each other: [{"do", "pose": a pose name of this subject or null, "until": second in this shot when it ends, "x","y": where it is then, "by"}]. "do" is one of: '+
      '"stay" (stands or sits in its pose), "walk", "run", "fly", "swim", "slide" (glides, drives, floats), "roll" (a ball on the ground), "hop" (jumps along or on the spot), '+
      '"arc" (is thrown or leaps in one high curve to x,y), "bounce" (falls and bounces to x,y), "tug" (pulls or shakes hard in its pose), '+
      '"held" (is carried, "by" is the index in this actors list of the one who carries it, and x,y are where it is at that moment). '+
      'Use 2 to 4 steps for the main actors of every shot, and poses in most of them. Match times between actors: the ball starts its "arc" when the kicker reaches the kick pose, and ends where the catcher is. Let something happen all the time. Nobody only stands.',
    'Example of good steps for "a boy throws a ball to his dog", 4 seconds: boy {"who":0,"x":-12,"y":86,"faces":"right","steps":[{"do":"run","until":1.3,"x":24,"y":86},{"do":"stay","pose":"throwing","until":2.4},{"do":"hop","pose":"cheering","until":4}]}, '+
      'ball {"who":1,"x":-6,"y":70,"steps":[{"do":"held","by":0,"until":1.7,"x":30,"y":62},{"do":"arc","until":2.7,"x":68,"y":64},{"do":"held","by":2,"until":4,"x":60,"y":74}]}, '+
      'dog {"who":2,"x":84,"y":88,"faces":"left","steps":[{"do":"stay","pose":"wagging","until":1.8},{"do":"arc","pose":"leaping","until":2.8,"x":72,"y":88},{"do":"run","until":4,"x":52,"y":88}]}.',
    '"effects": [{"do": '+JSON.stringify(effects)+', "at": second, "for": seconds, "x","y"}] only where they fit. "sounds": [{"name": '+JSON.stringify(sounds)+', "at": second}] at the moments they belong to.',
  ].join('\n'),readScript,[],{temperature:.3,form:guide});
}

// The places were painted after the script was written. Look at the painting, then put everybody where they really can stand.
export function settle(cloud:Cloud,key:string,signal:AbortSignal,picture:Buffer,script:Script,shot:Script['shots'][number]){
  if(!shot.actors.length)return Promise.resolve(shot);
  const rows=shot.actors.map(a=>({name:script.cast[a.who].name,height:script.cast[a.who].size,
    points:[['start',a.x,a.y],...a.steps.map(s=>[s.do+(s.pose?' · '+s.pose:''),s.x,s.y])] as [string,number,number][]}));
  // Effects belong to the painting too: a splash must be on the water.
  for(const e of shot.effects)rows.push({name:'effect '+e.do,height:5,points:[['at',e.x,e.y]]});
  const range=(v:unknown):v is number=>typeof v==='number'&&v>=-40&&v<=140;
  return ask(cloud,key,signal,'This painted background is a cartoon scene. What happens: '+shot.about+
    '\nThese actors will be placed on it. Each point is [what, x, y], with x and y in percent of the picture, origin top left, at the lowest point of the actor. Heights are in percent too: '+JSON.stringify(rows)+
    '\nMove points only where they do not fit this painting: feet stand on ground, floor or a pier and not in the air, on a tree or on water; swimmers and boats are in water; something perched sits on its branch; flying and thrown things stay in the air. '+
    'Keep the order, the direction of every movement, the distances between actors, and points outside 0 to 100. Return {"actors":[{"points":[[x,y],…]},…]} with the same number of actors and points.',
  answer=>{
    const actors=(answer as {actors?:{points?:unknown}[]})?.actors;
    if(!Array.isArray(actors)||actors.length!==rows.length)return;
    const points=actors.map(a=>a?.points) as [number,number][][];
    if(points.some((p,i)=>!Array.isArray(p)||p.length!==rows[i].points.length||p.some(q=>!Array.isArray(q)||q.length!==2||!q.every(range))))return;
    return {...shot,effects:shot.effects.map((e,i)=>({...e,x:points[shot.actors.length+i][0][0],y:points[shot.actors.length+i][0][1]})),
      actors:shot.actors.map((a,i)=>({...a,x:points[i][0][0],y:clamp(points[i][0][1],5,99),
      steps:a.steps.map((s,k)=>({...s,x:points[i][k+1][0],y:clamp(points[i][k+1][1],5,99)}))}))};
  },[picture]).catch(error=>{signal.throwIfAborted();if(error instanceof MediaError)return shot;throw error;});
}

const style='Storybook cartoon illustration, clean dark brown outline, bright rich colours, high quality children animation film style. ';
const key='plain flat solid pure magenta #FF00FF background, no shadow, no ground, no scenery, no text, no motion lines';
export const basePrompt=({look,moves,legs}:Member)=>style+'One single subject, whole body visible with margin, isolated on a '+key+'. '+
  look.replace(/\.$/,'')+', exact side view facing right'+(moves==='walk'&&legs>1?', standing still':moves==='fly'?', wings folded':'')+'.';
const again='The same character, same design, same colours, same size, same side view facing right, whole body visible, one single subject, same '+key+'. New pose: ';
export const posePrompt=(how:string,others:string[])=>again+how.replace(/\.$/,'')+'.'+(others.length?' Do not draw these, they are added later: '+others.join(', ')+'.':'');
// Poses that every walking or flying subject needs. Written here once, because they decide how good a walk looks.
export function autoPoses({legs,moves}:Member,used:Set<string>){
  const poses:{name:string;how:string}[]=[];
  if(used.has('walk')||used.has('run'))poses.push({name:'~step',how:legs>2?'running, front legs stretched far forward, hind legs stretched far back':
    'walking with a big step, one leg stretched forward and the other leg stretched back, arms swinging'});
  if(moves==='fly'&&used.has('fly'))poses.push({name:'~up',how:'flying, both wings raised high up, legs tucked in'},{name:'~down',how:'flying, both wings pushed down low below the body, legs tucked in'});
  return poses;
}
export const placePrompt=(place:string)=>style+'Wide empty scenery background for a film, no people, no animals, no text: '+place.replace(/\.$/,'')+
  '. Eye level side view, open free ground across the lower part of the picture.';
export const openingPrompt=(script:Script,shot:Script['shots'][number],refs:string[])=>{
  const count=new Map<number,number>();
  for(const a of shot.actors)if(a.x>-8&&a.x<108)count.set(a.who,(count.get(a.who)??0)+1);
  return style+'One frame of a wide 16:9 film scene, no text. '+refs.map((r,i)=>'Image '+i+' shows '+r+'.').join(' ')+' Keep these designs exactly. '+
    'In the picture: '+([...count].map(([who,n])=>'exactly '+n+' '+script.cast[who].name).join(', ')||'only the scenery')+'. The first moment of this scene: '+shot.about;
};

// A second look at new drawings. Only clear faults count, because a strict judge would throw away good pictures.
const faults='a wrong number of subjects, an important subject missing, an extra head, arm, leg or tail, a body part missing or torn off, or a clearly different action';
export function inspect(cloud:Cloud,key:string,signal:AbortSignal,pictures:Buffer[],wanted:string[]){
  return ask(cloud,key,signal,'Cartoon pictures in order, made by a drawing model that sometimes makes mistakes. They should show: '+
    JSON.stringify(wanted.map((w,i)=>({picture:i+1,wanted:w})))+'\nFor each picture first count what is really there. Return JSON {"pictures":[{"picture":number,"seen": short description with counts, '+
    '"fault": "" if it is usable, or the one clear fault: '+faults+'}]}. Small differences of style, size or colour are not faults.',
  answer=>{
    const rows=(answer as {pictures?:{fault?:unknown}[]})?.pictures;
    return Array.isArray(rows)&&rows.length===pictures.length&&rows.every(r=>typeof r?.fault==='string')?rows.map(r=>(r.fault as string).slice(0,200)):undefined;
  },pictures);
}
// The same question about a generated clip, seen at three moments.
export function watch(cloud:Cloud,key:string,signal:AbortSignal,moments:Buffer[],wanted:string){
  return ask(cloud,key,signal,'Three moments of one short cartoon shot, in order. The shot should tell this: '+wanted+
    '\nReturn JSON {"seen": what happens, with counts, "fault": "" if a viewer would accept the shot, or the one clear fault that spoils it: '+faults+
    '}. Subjects may enter, leave, overlap or be blurred by movement, and small differences do not matter.',
  answer=>{const fault=(answer as {fault?:unknown})?.fault;return typeof fault==='string'?fault.slice(0,200):undefined;},moments);
}
