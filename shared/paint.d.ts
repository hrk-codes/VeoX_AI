import type {Film} from './film.ts';
export function paintFilm(canvas:HTMLCanvasElement,film:Film,frame:number,
  drawWorld?:(world:import('./world.ts').World,progress:number)=>HTMLCanvasElement):void;
