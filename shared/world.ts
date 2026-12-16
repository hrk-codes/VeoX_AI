export type Vec3=[number,number,number];
export const textures=['plain','grain','weave','stone'] as const;
export const shapes=['rangefinder','portal','pillar','box','sphere','cylinder','torus'] as const;
export type Transform={at:number;position:Vec3;rotation:Vec3;scale:number};
export type Body={
  name:string;
  geometry:{kind:typeof shapes[number];size:Vec3};
  material:{color:string;texture:typeof textures[number];roughness:number;metalness:number};
  keys:Transform[];
};
export type World={
  environment:{kind:'studio'|'desert';sky:string;ground:string;fog:number};
  lights:{key:string;position:Vec3;power:number;fill:number};
  camera:{yaw:number;pitch:number;zoom:number;keys:{at:number;eye:Vec3;target:Vec3;fov:number}[]};
  objects:Body[];
};
export const worldDirections={
  product:'12 second product showcase of a burnt orange rangefinder camera. Orbit the textured body, move close to the lens, then reveal the full camera.',
  journey:'12 second cinematic desert fly-through at sunset. Glide between sandstone pillars and rise toward a luminous portal.',
};
