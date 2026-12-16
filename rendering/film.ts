import {Ajv} from 'ajv';
import {artwork, faces, transitions} from '../shared/film.ts';
import type {Film} from '../shared/film.ts';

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
const shot = record({name:copy(1,100),frames:num(30,1800,'integer'),background:color,
  transition:{enum:transitions},camera:record({from:pose,to:pose}),layers:list(layer,1,24)});
const valid = new Ajv({strict:true}).compile<Film>(record({
  version:{const:1}, title:copy(1,100), width:{const:1280}, height:{const:720}, fps:{const:30},
  frames:num(30,1800,'integer'), scenes:list(shot,1,12),
}));

export function validateFilm(input:unknown): asserts input is Film {
  if (!valid(input)) throw new Error('Invalid composition at '+valid.errors?.[0].instancePath+' '+valid.errors?.[0].message);
  if (input.scenes.reduce((n,s)=>n+s.frames,0)!==input.frames) throw new Error('Inconsistent composition length');
  for (const scene of input.scenes) for (const item of scene.layers) {
    if (item.end>scene.frames || item.start>=item.end) throw new Error('Layer outside scene');
    if (item.kind==='type' && !item.text.trim()) throw new Error('Empty typography');
    if (item.kind==='plot' && (item.values.length<2 || item.values.some(v=>v<0||v>100))) throw new Error('Invalid chart');
  }
}
