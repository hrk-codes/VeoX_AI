import type {CreativeBrief, Scene, Storyboard} from '../../shared/creative.ts';

type Beat = [title: string, description: string, camera: string, animation: string, narration: string];
type Treatment = CreativeBrief & {
  characters: string; environment: string; colors: string[]; sound: string; beats: Beat[];
};

const water: Treatment = {
  title: 'A Drop’s Journey', intent: 'Explain how water moves from the surface into clouds and back.',
  tone: 'Playful', audience: 'Children', style: 'Layered paper cutouts',
  narrative: 'Evaporation → condensation → precipitation', characters: 'One curious water droplet',
  environment: 'A lake below a sunlit mountain', colors: ['#102D46','#438CC7','#A5E7EE','#F8D068','#FFFAE3'],
  sound: 'Soft narration, ripples and light plucked strings',
  beats: [
    ['Into the air', 'Sunlight warms the lake. Follow a droplet as it becomes invisible water vapor above the surface.',
      'Tilt up from the waterline', 'Lift translucent curls past cutout hills.', 'Sunlight warms the lake. Water turns to vapor.'],
    ['A cloud takes shape', 'High above the lake, cooling vapor becomes tiny droplets. A cloud forms around them.',
      'Push through a gap in the clouds', 'Gather tiny beads into soft overlapping shapes.', 'The vapor cools into drops that make a cloud.'],
    ['Back to the lake', 'Drops join, grow heavy and fall as rain. A stream carries them back to the opening view.',
      'Follow the rain down to the lake', 'Stagger falling drops and loop the final ripple.', 'Rain falls and flows back into the lake.'],
  ],
};
const letter: Treatment = {
  title: 'In Her Handwriting', intent: 'Find a connection between a daughter and her mother through a letter.',
  tone: 'Tender', audience: 'Families', style: 'Hand-painted watercolor', narrative: 'Discovery → memory → reply',
  characters: 'An adult daughter and her mother in a memory', environment: 'A quiet kitchen at dusk',
  colors: ['#482F45','#A45763','#DF8995','#EEAE52','#FFEBD4'], sound: 'Quiet piano and the rustle of paper',
  beats: [
    ['The blue envelope', 'A daughter opens a drawer. Beneath a stack of recipes she recognizes her mother’s handwriting.',
      'Slow push in', 'Let the paper edges lift in the draft.', 'I knew the shape of her letters before I could read.'],
    ['A familiar table', 'A line in the letter becomes the edge of the same kitchen table years ago. Her mother is rolling dough.',
      'Drift over the table', 'Bleed warm washes of memory into the present.', 'She always saved a corner of the dough for me.'],
    ['A new page', 'Back at the table, the daughter lays a blank page beside the letter and starts to write.',
      'Hold over her shoulder', 'Focus on the pen as a fresh line appears.', 'Tonight I wrote back.'],
  ],
};
const coffee: Treatment = {
  title: 'Before the Rush', intent: 'Introduce a coffee ritual that fits a busy morning.',
  tone: 'Bold', audience: 'Commuters', style: 'High-contrast product photography',
  narrative: 'Anticipation → pour → product reveal', characters: 'A commuter’s hands',
  environment: 'A café beside a busy station', colors: ['#271811','#643A24','#C37844','#F9E6C3','#FFFBEE'],
  sound: 'Grinder, espresso pour and a crisp cup tap',
  beats: [
    ['First light', 'A blade of morning light crosses fresh coffee beans. One bean rolls toward the grinder.',
      'Macro close-up', 'Cut on the beat of the grinder.', 'Before the streets wake.'],
    ['The pour', 'A ribbon of espresso folds into a bright ring of crema. The cup fills the frame.',
      'Macro tracking shot', 'Slow the pour, then cut on the last drop.', 'Take a moment.'],
    ['Out the door', 'A hand lifts the cup beside the pack. Hold the product in focus as the train passes behind.',
      'Low product angle', 'Slide the pack into light. Hold the end line.', 'Make it your morning.'],
  ],
};
const motor: Treatment = {
  title: 'Inside an Electric Motor', intent: 'Connect the rotating magnetic field to rotor and shaft motion.',
  tone: 'Precise', audience: 'Engineering students', style: '3D technical cutaway',
  narrative: 'Identify components → trace field → follow rotation', characters: 'No human characters',
  environment: 'A dark neutral engineering workbench', colors: ['#101F35','#15557C','#41D5E6','#FF9638','#D9F7FF'],
  sound: 'Measured narration with a low motor hum',
  beats: [
    ['Expose the assembly', 'Separate the housing of a permanent-magnet motor to reveal the stator windings and rotor.',
      'Orbit the housing', 'Slide the shell away along the shaft axis.', 'The stator surrounds a rotor carrying permanent magnets.'],
    ['Trace the field', 'Identify successive stator phases with color. Show a field arrow turning around the rotor.',
      'Axial cutaway', 'Pulse the windings in sequence and rotate the field arrow.', 'Changing currents create a rotating magnetic field.'],
    ['Follow the shaft', 'The rotor follows the field. A stripe on the shaft makes the mechanical output visible.',
      'Pull back along the shaft', 'Synchronize the shaft stripe with rotor rotation.', 'Torque turns the rotor and its attached shaft.'],
  ],
};

const swatches: Record<string,string> = {
  blue:'#438CC7', gold:'#F8D068', cyan:'#41D5E6', orange:'#FF9638', amber:'#EEAE52', rose:'#DF8995',
  brown:'#643A24', cream:'#F9E6C3', teal:'#23B4A0', purple:'#8D65F0', red:'#DD4049', coral:'#FE8365',
  navy:'#102D46', pink:'#ED84B8', black:'#121212', white:'#FFFFFF', yellow:'#FFDD53', green:'#369E58',
};

function general(prompt: string): Treatment {
  const subject = (prompt.match(/\b(?:about|featuring|showing|of)\s+([^.,;\n]+)/i)?.[1] ?? prompt)
    .replace(/\s+/g,' ').trim().slice(0,80);
  const commercial = /\b(ad|commercial|launch|brand)\b/i.test(prompt);
  const explainer = /\b(teach|explain|educational|explainers?)\b/i.test(prompt);
  return {
    title: subject.charAt(0).toUpperCase() + subject.slice(1), intent: prompt.slice(0,300), tone: commercial ? 'Confident' : 'Curious',
    audience: 'General audience', style: 'Graphic 2D animation', narrative: 'Establish → develop → resolve',
    characters: 'Subject of the brief', environment: 'A minimal studio set',
    colors: ['#171D37','#347675','#6EEAC6','#FFE5A1','#FFF6DB'], sound: 'Light instrumental rhythm',
    beats: [
      ['Opening detail', 'Start with a tight detail of ' + subject + '. Gradually reveal the setting.',
        'Slow pull back', 'Reveal the silhouette in layers.', 'Introduce the subject.'],
      [explainer ? 'How it works' : 'In motion', 'Show ' + subject + ' in action. Isolate the most important change.',
        'Track the main action', 'Contrast the before and after states.', 'Describe the change.'],
      [commercial ? 'Call to action' : 'A wider view', 'Return to the opening detail of ' + subject + ' in a wider composition.',
        'Static wide shot', 'Settle into a still closing frame.', commercial ? 'Invite the viewer to try it.' : 'Restate the central idea.'],
    ],
  };
}

export class BriefError extends Error {}

export function requestedTiming(prompt: string) {
  const duration = prompt.match(/\b(\d+(?:\.\d+)?)\s*[- ]?\s*(s|secs?|seconds?|min(?:ute)?s?)\b/i);
  const count = prompt.match(/\b(\d+|zero|one|two|three|four|five|six|seven|eight|nine|ten)[- ]+scenes?\b/i)?.[1].toLowerCase();
  const scenes = count ? Number(count) || ['zero','one','two','three','four','five','six','seven','eight'].indexOf(count) : undefined;
  const frames = duration ? Math.round(Number(duration[1]) * (/^m/i.test(duration[2]) ? 1800 : 30)) : undefined;
  if (scenes !== undefined && (scenes < 1 || scenes > 8)) throw new BriefError('Choose between 1 and 8 scenes.');
  if (frames !== undefined && (frames < (scenes ?? 1) || frames > 18000)) throw new BriefError('Choose up to 600 seconds with at least one frame per scene.');
  return {scenes, frames};
}

// Deliberately small, deterministic examples. No trained model or token estimates.
export function fixtureBoard(prompt: string): Storyboard {
  const base = /\bwater cycle\b/i.test(prompt) ? water :
    /\bletter\b/i.test(prompt) && /\b(mother|daughter)\b/i.test(prompt) ? letter :
    /\bcoffee\b/i.test(prompt) ? coffee : /\belectric motor\b/i.test(prompt) ? motor : general(prompt);
  const timing = requestedTiming(prompt);
  const total = timing.frames ?? 450;
  const count = timing.scenes ?? Math.min(3, total);
  const pick = (expression: RegExp, fallback: string) => prompt.match(expression)?.[1] ?? fallback;
  const colors = Array.from(prompt.matchAll(/#[a-f\d]{6}\b|\b[a-z]+\b/gi), m =>
    m[0].startsWith('#') ? m[0].toUpperCase() : Object.hasOwn(swatches,m[0].toLowerCase()) ? swatches[m[0].toLowerCase()] : '');
  const palette = [...new Set([...colors.filter(Boolean), ...base.colors])].slice(0,5);
  const silent = /\b(silent|no audio|without sound)\b/i.test(prompt);
  const noVoice = silent || /\b(?:no|without) (?:voice[- ]?over|narration|dialogue)\b/i.test(prompt);
  const brief = {
    title: pick(/["“]([^"”\n]{1,90})["”]/, base.title), intent: base.intent,
    tone: pick(/\b(playful|emotional|tender|bold|precise|dramatic|calm|energetic|hopeful|nostalgic|cinematic|funny)\b/i, base.tone),
    style: pick(/\b(paper cutouts?|watercolou?r|3d cutaway|2d animation|claymation|anime|photorealistic|pixel art|stop motion)\b/i, base.style),
    audience: pick(/\b(?:for|to) (children|kids|adults|engineers|engineering students|teenagers|students|beginners|commuters|families|designers)\b/i, base.audience),
    narrative: base.narrative,
  };
  const scenes = Array.from({length: count}, (_, i): Scene => {
    const phase = count === 1 ? 0 : Math.round(i * 2 / (count - 1));
    const [title,description,camera,animation,voice] = base.beats[phase];
    const environment = pick(/\b(?:set in|set at|location:)\s*([^.,;\n]{1,120})/i, base.environment);
    const characters = pick(/\b(?:starring|characters?:)\s*([^.,;\n]{1,120})/i, base.characters);
    const sound = pick(/\b(quiet piano|piano|jazz|ambient synth|drums|gentle strings)\b/i, base.sound);
    const effects = /\b(no music|without music)\b/i.test(prompt)
      ? (base === motor ? 'Low motor hum' : 'Ambient sound') + ' · No music' : sound;
    const audio = silent ? 'Silence' : noVoice ? effects.replace(/(?:soft|measured) narration,? (?:with )?/i,'') : effects;
    const accent = palette[i % palette.length];
    return {
      title: count > 3 ? title + ' · ' + (i + 1) : title, beat: ['Opening','Development','Resolution'][phase],
      description, characters, environment, animation, audio, narration: noVoice ? 'None' : voice,
      camera: pick(/\b(orbit camera|slow push in|macro shots?|overhead|drone shot|close-up|wide shot|tracking shot|static camera)\b/i, camera),
      palette: [accent, ...palette.filter(color => color !== accent)],
      durationFrames: Math.round(total * (i+1) / count) - Math.round(total * i / count),
      assets: [{kind: 'environment', description: environment}, {kind: 'object', description: title},
        ...(silent ? [] : [{kind: 'sound' as const, description: audio}])],
    };
  });
  return {brief, scenes};
}
