export type MixUsage={
  completed:number;stopped:number;attempts:number;hits:number;generated:number;
  tokens:number;unmeteredSpeech:number;baseHits:number;elapsedMs:number;
};
export type Round={name:string;elapsedMs:number;nodeCpuMs:number;frames:number;rendered:number;
  reusedFrames:number;reused:boolean[];unique:number;sha256:string;sceneHashes:string[]};
export type Benchmark={input:{source:'text';prompt:string};rounds:Round[];
  planner:{inputTokens:number;outputTokens:number;costUSD:number}};
export type WorkspaceMetrics={
  runs:number;completed:number;cancelled:number;failed:number;frames:number;
  reused:number;renderMs:number;timedFrames:number;elapsedMs:number;mixes:MixUsage;
};
