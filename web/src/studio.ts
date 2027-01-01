import {useEffect, useState} from 'react';
import {parseComposition} from '../../rendering/composition.ts';
import source from '../../rendering/fixtures/stage-03.json?raw';
import type {JobStatus, Project} from '../../shared/projects.ts';
export {default as original} from '../../docs/history/stage-03/demo.mp4?url';

export const study = parseComposition(JSON.parse(source));
export const statusLabel: Record<JobStatus, string> = {
  queued: 'Queued', running: 'Writing manifest', succeeded: 'Manifest ready',
  failed: 'Manifest failed', cancelled: 'Cancelled',
};
export const pad = (n: number) => String(n).padStart(2, '0');
export const time = (frames: number, fps: number) => {
  const seconds = Math.floor(frames / fps);
  return pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60) + ':' + pad(frames % fps);
};

export function sequence(project?: Project) {
  if (project) return {
    width: project.canvas.width, height: project.canvas.height, fps: project.fps.num / project.fps.den,
    frames: Math.max(...project.scenes.map(s => s.startFrame + s.frameCount)),
    scenes: project.scenes.map(s => ({name: s.name, start: s.startFrame, length: s.frameCount, art: null,
      direction: project.creative?.storyboard.scenes[s.position]})),
  };
  return {
    width: study.width, height: study.height, fps: study.fps, frames: study.frames,
    scenes: study.scenes.map(s => ({
      name: s.title.toLowerCase().replace(/\n/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).replace(' Of ', ' of '),
      start: s.startFrame, length: s.endFrame - s.startFrame, art: s, direction: undefined,
    })),
  };
}

export type Sequence = ReturnType<typeof sequence>;
export type Shot = Sequence['scenes'][number];

// One offscreen decoder samples the actual MP4 without moving the editor playhead.
export function useStills(url?: string) {
  const [images, setImages] = useState<string[]>([]);
  useEffect(() => {
    setImages([]);
    if (!url) return;
    const sampler = document.createElement('video');
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 225;
    sampler.muted = true;
    sampler.preload = 'auto';
    let index = 0;
    const sample = () => {
      const scene = study.scenes[index];
      sampler.currentTime = Math.floor((scene.startFrame + scene.endFrame) / 2) / study.fps;
    };
    sampler.onloadedmetadata = sample;
    sampler.onseeked = () => {
      canvas.getContext('2d')!.drawImage(sampler, 0, 0, canvas.width, canvas.height);
      const image = canvas.toDataURL('image/webp', .92);
      setImages(old => [...old, image]);
      if (++index < study.scenes.length) sample();
    };
    sampler.src = url;
    return () => {
      sampler.onseeked = sampler.onloadedmetadata = null;
      sampler.removeAttribute('src');
      sampler.load();
    };
  }, [url]);
  return images;
}
