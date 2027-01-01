export const styles = ['Auto','2D','3D'] as const;
export type Style = typeof styles[number];
export const services = ['planning','visuals','speech','music','transcription','rendering'] as const;
export type Service = typeof services[number];
export type Connection = {service:Service; provider:string; connected:boolean; acceptsKey:boolean};
export type PreviewMode = 'local'|'gemini';
export type Setup = {available:boolean; pilot?:boolean; preview?:PreviewMode; cartoon?:boolean; message?:string; video?:string; connections:Connection[]};
export type Status = 'planning'|'illustrating'|'rendering'|'mixing'|'draft'|'complete'|'failed'|'cancelled';
export type Summary = {id:string; title:string; status:Status; revision:number; editable?:boolean};
export type Appearance = {
  text:string; color:string; x:number; y:number; camera?:number;
};
export type Shot = {
  id:string; title:string; transcript:string; seconds:number; preview?:string;
  appearance:Appearance; locked?:boolean;
};
export type Conversation = Summary & {
  cartoon?:boolean;
  style:Style;
  preview?:PreviewMode;
  messages:{role:'user'|'assistant'; text:string; sceneId?:string}[];
  scenes:Shot[];
  tasks:{name:string; state:'waiting'|'running'|'done'|'failed'}[];
  video?:string;
  captions?:string;
  musicCredit?:{id:number;name:string;artist:string};
  error?:string;
};
export type Command =
  | {kind:'create'; text:string; style:Style}
  | {kind:'direct'; text:string; sceneId?:string}
  | {kind:'adjust'; sceneId:string; appearance:Appearance}
  | {kind:'cancel'|'export'};
export type Submission = {
  requestId:string; workspace:string; id?:string; revision?:number; command:Command;
};
export function inProgress(status:Status) {
  return ['planning','illustrating','rendering','mixing'].includes(status);
}
