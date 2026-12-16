export const modes = ['manual','assisted','autonomous'] as const;
export type Mode = typeof modes[number];
export type Permission = {mode:Mode; budgetUSD:0; authorizeMotion:boolean};
export const phases = ['previews','assets','composition','rendering','assembly','verification','export','complete'] as const;
export type Phase = typeof phases[number];
export type RunState = 'queued'|'running'|'waiting'|'failed'|'cancelled'|'complete';
export type Control = 'cancel'|'resume'|'animate'|'hold'|'confirm'|'release';
export type Artifact = {id:string; sha256:string; size_bytes:number};
export type Clip = {
  sceneId:string; title:string; start:number; frames:number; image:Artifact;
  effect:'rise'|'cloud'|'rain'|'steam'|'field'|'glow';
};
export type Segment = {start:number; frames:number; file:Artifact; key?:string; reused?:boolean; renderMs?:number};
export type Production = {
  id:string; projectId:string; revision:number; mode:Mode; budgetUSD:0;
  phase:Phase; state:RunState; sequence:number; attempt:number;
  resumedAt?:number;
  checkpoint?:'motion'|'render'|'release';
  motion:boolean; total:number; progress:number;
  clips:Clip[]; segments:Segment[]; candidate?:Artifact;
  events:{at:string; text:string; phase:Phase}[];
};
export type ProductionView = {run:Production|null; previous:{id:string; revision:number}[]};
export const videoProfile = {width:960,height:540,fps:30} as const;
export const productionPath = (id:string) => '/projects/'+id+'/production';
export const moviePath = (run:Pick<Production,'id'|'projectId'>) =>
  '/api'+productionPath(run.projectId)+'/'+run.id+'/video';
