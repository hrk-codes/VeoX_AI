import type {Health, Project, ProjectInput} from '../../shared/projects.ts';
import type {Instruction, Usage} from '../../shared/creative.ts';

import type {Preview, SceneChange, HistoryEntry} from '../../shared/review.ts';

export async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch('/api' + path, options);
  if (response.status === 204) return undefined as T;
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? 'The API is unavailable.');
  return data as T;
}

export const api = {
  previews: (id: string, revision: number, signal: AbortSignal) => request<Preview[]>('/projects/'+id+'/previews', {
    method:'POST', headers:{'Content-Type':'application/json','X-VeoX-Request':'1'}, body:JSON.stringify({revision}), signal,
  }),
  change: (id: string, sceneId: string, change: SceneChange) => request<Project>('/projects/'+id+'/scenes/'+sceneId, {
    method:'POST', headers:{'Content-Type':'application/json','X-VeoX-Request':'1'}, body:JSON.stringify(change),
  }),
  history: (id: string, sceneId: string) => request<HistoryEntry[]>('/projects/'+id+'/scenes/'+sceneId+'/history'),
  creative: () => request<Pick<Usage, 'provider' | 'model'> & {speech: string}>('/creative'),
  storyboard: (instruction: Instruction, requestId?:string) => request<Project>('/storyboards', {
    method: 'POST', headers: {'Content-Type': 'application/json', 'X-VeoX-Request': '1'},
    body: JSON.stringify({...instruction, production:requestId ? {requestId,budgetUSD:0,authorizeMotion:true} : undefined}),
  }),
  transcribe: async (url: string) => {
    const audio = await (await fetch(url)).arrayBuffer();
    const context = new OfflineAudioContext(1, 1, 16000);
    const samples = await context.decodeAudioData(audio);
    const length = Math.min(samples.length, 60 * 16000);
    const pcm = new Int16Array(length);
    const mono = samples.getChannelData(0);
    for (let i = 0; i < length; i++) pcm[i] = Math.round(Math.max(-1, Math.min(1, mono[i])) * 32767);
    return request<{text: string; provider: string}>('/transcribe', {
      method: 'POST', headers: {'Content-Type': 'application/octet-stream', 'X-VeoX-Request': '1'}, body: pcm.buffer,
    });
  },
  renderStudy: async () => {
    const response = await fetch('/api/study/render', {method: 'POST', headers: {'X-VeoX-Request': '1'}});
    if (!response.ok) throw new Error((await response.json()).error);
    if (response.headers.get('content-type') !== 'video/mp4') throw new Error('No video returned.');
    return response.blob();
  },
  projects: (signal?: AbortSignal) => request<Project[]>('/projects', {signal}),
  project: (id: string, signal?: AbortSignal) => request<Project>('/projects/' + id, {signal}),
  health: async (signal: AbortSignal): Promise<Health> => {
    const result = await fetch('/api/health', {signal});
    return result.json();
  },
  create: (input: ProjectInput) => request<Project>('/projects', {
    method: 'POST',
    headers: {'Content-Type': 'application/json', 'X-VeoX-Request': '1'},
    body: JSON.stringify(input),
  }),
  delete: (id: string) => request<void>('/projects/' + id, {
    method: 'DELETE', headers: {'X-VeoX-Request': '1'},
  }),
};
