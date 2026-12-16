export type SceneStyle = 'orbit' | 'spectrum' | 'signal';

export type Scene = {
  startFrame: number;
  endFrame: number;
  style: SceneStyle;
  label: string;
  title: string;
  caption: string;
};

export type Composition = {
  schemaVersion: 1;
  width: number;
  height: number;
  fps: number;
  frames: number;
  transitionFrames: number;
  scenes: Scene[];
};

export type RenderResult = {
  graphics?:ReturnType<import('../shared/world-render.js').Stage['info']>;
  output: string;
  capturedFrames: number;
  browser: string;
  elapsedMs: number;
  captureMs: number;
  encoder: string;
  encodeStats: string[];
  resources: Sample[];
  outputBytes: number;
  captureSha256: string;
  isolationChecks: string[];
};

export type Sample = {
  frame: number;
  nodeRssMiB: number;
  browserCpuSeconds: number;
  browserWorkingSetMiB?: number;
};

export interface Renderer {
  render(composition: Composition, output: string): Promise<RenderResult>;
}

function record(value: unknown, keys: string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== keys.length || !keys.every(key => Object.hasOwn(value, key))) {
    throw new Error('Unexpected composition fields.');
  }
  return value as Record<string, unknown>;
}

function integer(value: unknown, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new Error('Invalid composition dimension, duration or frame boundary.');
  }
  return value;
}

function copy(value: unknown, max: number, maxLines = 1) {
  if (typeof value !== 'string' || value.length > max ||
      /[<>\u0000-\u0009\u000B-\u001F]/.test(value) || value.split('\n').length > maxLines ||
      value.split('\n').some(line => !line.trim())) {
    throw new Error('Scene text must be plain text with valid length and line breaks.');
  }
  return value.trim();
}

export function parseComposition(input: unknown): Composition {
  const source = record(input, ['schemaVersion', 'width', 'height', 'fps', 'frames', 'transitionFrames', 'scenes']);
  if (source.schemaVersion !== 1) throw new Error('Unsupported composition schema.');
  const width = integer(source.width, 320, 1920);
  const height = integer(source.height, 180, 1080);
  if (width % 2 || height % 2 || width * 9 !== height * 16) throw new Error('Expected an even 16:9 canvas.');
  const fps = integer(source.fps, 24, 60);
  const frames = integer(source.frames, 2, 900);
  const transitionFrames = integer(source.transitionFrames, 1, fps);
  if (!Array.isArray(source.scenes) || source.scenes.length < 2 || source.scenes.length > 8) {
    throw new Error('Expected 2–8 timed scenes.');
  }
  let next = 0;
  const scenes = source.scenes.map((value): Scene => {
    const scene = record(value, ['startFrame', 'endFrame', 'style', 'label', 'title', 'caption']);
    const startFrame = integer(scene.startFrame, 0, frames - 1);
    const endFrame = integer(scene.endFrame, startFrame + transitionFrames * 2, frames);
    if (startFrame !== next) throw new Error('Scenes must cover a continuous timeline.');
    next = endFrame;
    const style = scene.style;
    if (style !== 'orbit' && style !== 'spectrum' && style !== 'signal') throw new Error('Unknown scene style.');
    return {startFrame, endFrame, style, label: copy(scene.label, 32),
      title: copy(scene.title, 36, 2), caption: copy(scene.caption, 64)};
  });
  if (next !== frames) throw new Error('The final scene must end at the composition boundary.');
  return {schemaVersion: 1, width, height, fps, frames, transitionFrames, scenes};
}
