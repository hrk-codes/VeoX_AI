// Frame ranges are half-open. Positions use a 1280 × 720 design surface.
export const artwork = ['stars','moon','sunlight','orbit','phases','plot','spark','can','slice','fizz','burst',
  'valley','fly','swarm','circle','star','bar','type'] as const;
export const faces = ['display','label','body','serif','brand','italic'] as const;
export const transitions = ['cut','iris','sweep','dissolve'] as const;
export type Pose = {x:number; y:number; scale:number; angle:number};
export type Layer = {
  kind:typeof artwork[number]; from:Pose; to:Pose; start:number; end:number;
  color:string; text:string; size:number; face:typeof faces[number]; align:'left'|'center'|'right';
  enter:'none'|'rise'|'pop'|'letters'|'fade'; values:number[];
};
export type Shot = {
  world?:import('./world.ts').World;
  name:string; frames:number; background:string; transition:typeof transitions[number];
  camera:{from:Pose; to:Pose}; layers:Layer[];
};
export type Film = {
  version:1; title:string; width:1280; height:720; fps:30; frames:number;
  scenes:Shot[];
};
export const directions = {
  moon:'Explain Moon phases in 30 seconds. Show sunlight, the orbit, four phases and a graph of how much of the Moon looks bright.',
  zest:'Make a 30-second bold citrus soda ad for ZEST. Use a yellow can, sliced oranges, bubbles and kinetic type.',
  glow:'Tell a tender 30-second illustrated story of a little firefly lost at dusk. A second light answers and guides it home.',
};
export type Example = keyof typeof directions;
