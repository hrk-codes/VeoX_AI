import type {World} from './world.ts';
export type Stage={draw:(world:World,progress:number)=>HTMLCanvasElement;
  info:()=>{revision:string;device:string;triangles:number;calls:number};dispose:()=>void};
export function createStage():Stage;
