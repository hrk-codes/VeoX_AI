import type {Cue,Track} from '../../shared/media.ts';
import {MediaError} from './providers.ts';

export const rate=48000;
const frameSamples=rate/30;
export type Take={start:number;pcm:Buffer;cue:Cue};
export type Captioner=(cues:Cue[])=>string;
export type Score=(frames:number,cuts:number[],takes:Take[],track:Track)=>Buffer;

// Use integer audio samples as the master clock. Each video frame is exactly 1600 samples.
export function cueWindow(startFrame:number,frames:number){
  const margin=Math.min(Math.round(rate*.22),Math.floor(frames*frameSamples*.08));
  return {start:startFrame*frameSamples+margin,available:frames*frameSamples-2*margin};
}
export function tempoFor(samples:number,available:number,shot:number){
  const tempo=samples/available;
  if(tempo>1.25)throw new MediaError('Shorten the narration for scene '+shot+'. It needs more than 1.25× speed.');
  return tempo>1?Math.min(1.25,tempo*1.015):1;
}
const ms=(samples:number)=>Math.round(samples*1000/rate);
export function makeTake(line:string,shot:number,start:number,available:number,original:number,tempo:number,pcm:Buffer):Take{
  if(!pcm.length||pcm.length%2||pcm.length/2>available)throw new MediaError('Shorten scene '+shot+' to fit its time slot.');
  return {start,pcm,cue:{line,shot,startMs:ms(start),endMs:ms(start+pcm.length/2),originalMs:ms(original),tempo}};
}
function stamp(ms:number){
  return new Date(ms).toISOString().slice(11,23);
}
export const subtitles:Captioner=cues=>'WEBVTT\n\n'+cues.map(({line,startMs,endMs})=>{
  const escaped=line.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  return stamp(startMs)+' --> '+stamp(endMs)+'\n'+escaped+'\n\n';
}).join('');

const tau=2*Math.PI;
const wave=(hz:number,t:number)=>Math.sin(tau*hz*t);
const chords=[[146.83,220,277.18,329.63],[110,220,293.66,369.99],[130.81,196,261.63,329.63],[98,196,246.94,293.66]];
// Original, deterministic score. Wide plucked overtones leave the centre channel for speech.
export const mix:Score=(frames,cuts,takes,track)=>{
  const length=frames*frameSamples;
  const output=Buffer.alloc(length*4);
  let next=0,cut=0;
  for(let i=0;i<length;i++){
    const t=i/rate;
    while(next<takes.length&&i>=takes[next].start+takes[next].pcm.length/2+rate*.28)next++;
    const take=takes[next];
    const offset=take?i-take.start:0;
    const voice=take&&offset>=0&&offset<take.pcm.length/2?take.pcm.readInt16LE(offset*2)/32768:0;
    const gap=take?Math.max(0,-offset,offset-take.pcm.length/2)/rate:1;
    const duck=.36+.64*Math.min(1,gap/.25);
    const fade=Math.max(0,Math.min(1,t/.45,(length-i)/rate/1.2));
    const chord=chords[Math.floor(t/3)%4],n=Math.floor(t/.75)%4;
    const u=t%.75;
    const note=chord[[1,3,2,3][n]]*2;
    const bell=(1-Math.exp(-u*70))*Math.exp(-u*4);
    const pad=Math.sin(Math.PI*t% (Math.PI*3)/3);
    const bed=track.music?fade*duck:0;
    const low=bed*pad*(.064*wave(chord[0],t)+.033*wave(chord[1],t)+.018*wave(chord[2],t));
    const high=bed*bell*(.052*wave(note,u)+.009*wave(2*note,u));
    while(cut+1<cuts.length&&i>=cuts[cut+1]*frameSamples)cut++;
    const s=t-cuts[cut]/30;
    const fx=track.effects&&s<.7?.052*Math.sin(Math.PI*s/.7)*Math.exp(-3*s)*
      (wave(659.25,s)+.45*wave(987.77,s)+wave(110+90*s,s)):0;
    const centre=.84*voice+low+fx;
    for(const channel of [0,1]){
      const value=centre+high*(channel===n%2?1:.58);
      output.writeInt16LE(Math.round(Math.max(-.98,Math.min(.98,value))*32767),i*4+channel*2);
    }
  }
  return output;
};
