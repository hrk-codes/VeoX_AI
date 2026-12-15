export type ProjectInput = {name: string; sceneName: string; frames: number};
export type Scene = {
  id: string;
  position: number;
  name: string;
  startFrame: number;
  frameCount: number;
  spec: {schemaVersion: 1; layers: unknown[]; review?: import('./review.ts').Review};
};
export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';

export type Project = {
  creative: import('./creative.ts').Specification | null;
  id: string;
  name: string;
  revision: number;
  createdAt: string;
  fps: {num: number; den: number};
  canvas: {width: number; height: number};
  scenes: Scene[];
  manifest: {status: JobStatus; attempts: number; assetId: string | null};
};

export type Health = {
  database: 'online' | 'unavailable';
  worker: 'online' | 'offline' | 'unknown';
};

export const createProjectSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'sceneName', 'frames'],
  properties: {
    name: {type: 'string', minLength: 1, maxLength: 100, pattern: '\\S'},
    sceneName: {type: 'string', minLength: 1, maxLength: 100, pattern: '\\S'},
    frames: {type: 'integer', minimum: 1, maximum: 18000},
  },
} as const;
