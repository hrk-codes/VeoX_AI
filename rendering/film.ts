import {Ajv} from 'ajv';
import {artwork, faces, transitions} from '../shared/film.ts';
import type {Film} from '../shared/film.ts';
import {shapes,textures} from '../shared/world.ts';

const record = (properties:Record<string,object>) => ({
  type:'object', properties, required:Object.keys(properties), additionalProperties:false,
});
const num = (minimum:number,maximum:number,type='number') => ({type,minimum,maximum});
const list = (items:object, minItems:number, maxItems:number) => ({type:'array',items,minItems,maxItems});
const copy = (minLength:number,maxLength:number) => ({type:'string',minLength,maxLength,pattern:'^[^<>\\x00-\\x1f]*$'});
const color = {type:'string',pattern:'^#[0-9a-fA-F]{6}$'};
const pose = record({x:num(-2560,2560),y:num(-1440,1440),scale:num(.05,6),angle:num(-720,720)});
const layer = record({
  kind:{enum:artwork},from:pose,to:pose,start:num(0,1799,'integer'),end:num(1,1800,'integer'),color,
  text:copy(0,120),size:num(12,440),face:{enum:faces},align:{enum:['left','center','right']},
  enter:{enum:['none','rise','pop','letters','fade']},values:list(num(-360,360),0,32),
});
const vector=list(num(-200,200),3,3);
const at=num(0,1);
const body=record({
  name:copy(1,64),geometry:record({kind:{enum:shapes},size:list(num(.01,60),3,3)}),
  material:record({color,texture:{enum:textures},roughness:num(.05,1),metalness:num(0,1)}),
  keys:list(record({at,position:vector,rotation:list(num(-1080,1080),3,3),scale:num(.05,10)}),2,16),
});
const world=record({
  environment:record({kind:{enum:['studio','desert']},sky:color,ground:color,fog:num(0,.2)}),
  lights:record({key:color,position:vector,power:num(0,12),fill:num(0,5)}),
  camera:record({yaw:num(-180,180),pitch:num(-75,75),zoom:num(.5,3),
    keys:list(record({at,eye:vector,target:vector,fov:num(12,90)}),2,16)}),
  objects:list(body,1,32),
});
const baseShot = record({name:copy(1,100),frames:num(30,1800,'integer'),background:color,
  transition:{enum:transitions},camera:record({from:pose,to:pose}),layers:list(layer,1,24)});
const shot={...baseShot,properties:{...baseShot.properties,world}};
const valid = new Ajv({strict:true}).compile<Film>(record({
  version:{const:1}, title:copy(1,100), width:{const:1280}, height:{const:720}, fps:{const:30},
  frames:num(30,1800,'integer'), scenes:list(shot,1,12),
}));

export function validateFilm(input:unknown): asserts input is Film {
  if (!valid(input)) throw new Error('Invalid composition at '+valid.errors?.[0].instancePath+' '+valid.errors?.[0].message);
  if (input.scenes.reduce((n,s)=>n+s.frames,0)!==input.frames) throw new Error('Inconsistent composition length');
  for(const {world} of input.scenes) {
    if(!world)continue;
    const {objects,camera}=world;
    if(objects.filter(o=>o.geometry.kind==='rangefinder').length>1)throw new Error('Only one rangefinder per shot');
    if(new Set(objects.map(o=>o.name)).size!==objects.length)throw new Error('Duplicate object name');
    for(const {keys} of [camera,...objects]){
      if(keys[0].at!==0||keys.at(-1)!.at!==1||keys.some((k,i)=>i>0&&k.at<=keys[i-1].at))
        throw new Error('Keyframes must increase from zero to one');
    }
    if(camera.keys.some(k=>k.eye.every((v,i)=>v===k.target[i])))throw new Error('Camera needs a viewing direction');
  }
  for (const scene of input.scenes) for (const item of scene.layers) {
    if (item.end>scene.frames || item.start>=item.end) throw new Error('Layer outside scene');
    if (item.kind==='type' && !item.text.trim()) throw new Error('Empty typography');
    if (item.kind==='plot' && (item.values.length<2 || item.values.some(v=>v<0||v>100))) throw new Error('Invalid chart');
  }
}
