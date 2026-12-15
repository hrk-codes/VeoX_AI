export type Instruction = {prompt: string; source: 'text' | 'voice' | 'sample-transcript'};
export type CreativeBrief = {
  title: string; intent: string; tone: string; audience: string; style: string; narrative: string;
};
export type Asset = {kind: 'character' | 'environment' | 'object' | 'sound'; description: string};
export type Scene = {
  title: string; beat: string; description: string; characters: string; environment: string;
  camera: string; animation: string; audio: string; narration: string;
  palette: string[]; durationFrames: number; assets: Asset[];
};
export type Storyboard = {brief: CreativeBrief; scenes: Scene[]};
export type Timeline = {fps: 30; totalFrames: number; clips: {position: number; startFrame: number; frameCount: number}[]};
export type Usage = {
  provider: 'fixture' | 'ollama'; model: string; inputTokens: number; outputTokens: number;
  costUSD: number; elapsedMs: number;
};
export type Specification = {
  schemaVersion: 1; instruction: Instruction; storyboard: Storyboard; timeline: Timeline; usage: Usage;
};

export const examples = {
  Educational: 'Explain the water cycle to children in 15 seconds. Use playful paper cutouts, blue and gold, with soft narration.',
  Emotional: 'Tell a tender 24-second story about a daughter rediscovering a letter from her mother. Watercolor, warm amber and rose, slow push in, quiet piano.',
  Commercial: 'Make a bold 12-second coffee ad for commuters. Show the morning ritual in macro shots. Use espresso brown and cream, with no narration.',
  Technical: 'Visualize an electric motor in a precise 3D cutaway for engineering students. 18 seconds, orbit camera, cyan and orange. No music.',
};
