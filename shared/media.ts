import type {Film} from './film.ts';

export type Source = {film:Film}|{projectId:string;runId:string};
export type Track = {
  voice:'windows'|'gemini'|'none';
  lines:string[];
  music:boolean;
  effects:boolean;
  captions:boolean;
  artwork:string;
  edit:string;
  freeOnly:boolean;
  maxRequests?:number;
};
export type Availability={cloudflare:boolean;gemini:boolean;windows:boolean};
export type Cue={line:string;shot:number;startMs:number;endMs:number;originalMs:number;tempo:number};
export const openingFrames=90;
export const usesCloud=(t:Track)=>Boolean(t.artwork.trim())||t.voice==='gemini';
export const maximumRequests=(t:Track)=>Number(!!t.artwork.trim())+Number(!!t.edit.trim())+
  (t.voice==='gemini'?new Set(t.lines.map(l=>l.trim()).filter(Boolean)).size:0);

export function defaultLines(film:Film) {
  const examples:Record<string,string[]>={
    'Form 35':['Light meets metal.','Look closer at the glass.','Find a different point of view.'],
    'The Sun Gate':['Between the last pillars, a ring of sunlight marks the passage home.'],
    'Moon phases':['Why does the Moon change shape?','The Sun lights up half of it.',
      'As the Moon travels, our view changes.','The bright part grows, then shrinks.','The cycle takes about a month.'],
    'ZEST':['Meet Zest.','A twist of orange.','Bubbles that pop.','Served ice cold.','Stay zesty.'],
  };
  return film.scenes.map((s,i)=>examples[film.title]?.[i]??s.layers.find(l=>l.kind==='type')?.text??s.name);
}
export function defaultTrack(lines:string[]):Track {
  return {voice:'windows',lines,music:true,effects:true,captions:true,artwork:'',edit:'',freeOnly:false};
}
