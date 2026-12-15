import type {Health, Project, ProjectInput} from '../../shared/projects.ts';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch('/api' + path, options);
  if (response.status === 204) return undefined as T;
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? 'The API is unavailable.');
  return data as T;
}

export const api = {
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
