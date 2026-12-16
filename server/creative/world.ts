import type {World,Body,Vec3} from '../../shared/world.ts';
import type {Film,Layer,Shot} from '../../shared/film.ts';
import {validateFilm} from '../../rendering/film.ts';
import {BriefError,requestedTiming} from './fixture.ts';

const origin:Vec3=[0,0,0];
function object(name:string,kind:Body['geometry']['kind'],color:string,position:Vec3=origin,size:Vec3=[1,1,1]):Body{
  return {name,geometry:{kind,size},material:{color,roughness:.55,metalness:.1,texture:'plain'},
    keys:[0,1].map(at=>({at,position:[...position],rotation:[...origin],scale:1}))};
}
const view=(at:number,eye:Vec3,target:Vec3,fov=32)=>({at,eye,target,fov});
const center={x:0,y:0,scale:1,angle:0};
function caption(words:string,x:number,y:number,size:number,color:string,face:Layer['face'],start=0):Layer{
  const from={...center,x,y};
  return {kind:'type',text:words,from,to:from,color,face,start,end:1,size,align:'left',enter:'fade',values:[]};
}
const colors:Record<string,string>={orange:'#CF531A',red:'#B82319',blue:'#1961AB',black:'#212328',
  mint:'#61BBA6',green:'#24745A',yellow:'#E8AF17',pink:'#DF6983',violet:'#7762C8',white:'#E6E3DB'};

export function planWorld(prompt:string):Film {
  const {frames=360}=requestedTiming(prompt);
  if (!prompt.trim()||frames<150||frames>900)throw new BriefError('Choose a 5–30 second 3D scene.');
  const desert=/\b(desert|portal|sandstone|canyon|ruins?)\b/i.test(prompt);
  const shape=prompt.toLowerCase().match(/\b(box|sphere|cylinder|torus)\b/)?.[1] as Body['geometry']['kind']|undefined;
  if(!desert&&!shape&&!/\b(camera|rangefinder|product)\b/i.test(prompt))
    throw new BriefError('Try a rangefinder camera, desert portal, box, torus, cylinder or sphere.');
  const color=prompt.match(/#[a-f0-9]{6}\b/i)?.[0]??colors[prompt.toLowerCase().match(/\b(orange|red|blue|black|mint|green|yellow|pink|violet|white)\b/)?.[1]??''];
  const light=/\bdim\b/i.test(prompt)?1.7:4;
  const count=desert||shape?1:3;
  const scenes:Shot[]=[];
  function add(name:string,world:World,layers:Layer[]) {
    const index=scenes.length;
    const n=Math.round(frames*(index+1)/count)-Math.round(frames*index/count);
    if(/\bstatic camera\b/i.test(prompt)){
      world.camera.keys=[world.camera.keys[0],{...world.camera.keys[0],at:1}];
    }
    if(/\bclose.up\b/i.test(prompt))world.camera.zoom=1.12;
    scenes.push({name,frames:n,background:world.environment.sky,transition:index===2?'dissolve':'cut',
      camera:{from:center,to:center},world,layers:layers.map(l=>({...l,start:Math.min(l.start,n-1),end:n}))});
  }
  if(desert) {
    const portal=object('Sun gate','portal',color??'#FAB453',[0,5,-37]);
    portal.material.metalness=.7;
    portal.keys[1].rotation[2]=47;
    const objects=[portal];
    for(let i=0;i<8;i++)for(const side of [-1,1]){
      const h=6.4+1.4*Math.sin(i*2+side);
      const pillar=object('Spire '+(i+1)+(side<0?' L':' R'),'pillar','#A95037',[side*(4.4+i*.15),h/2,-4*i],[1.48,h,1.72]);
      pillar.material.texture='stone';
      objects.push(pillar);
    }
    add('Passage through the valley',{
      environment:{kind:'desert',sky:'#5C4B78',ground:'#BB6040',fog:.022},
      lights:{key:'#FFDBAE',position:[-24,17,-21],power:light,fill:1.6},
      camera:{yaw:0,pitch:0,zoom:1,keys:[
        view(0,[-1.65,1.1,7],[.55,3.3,-12],58),
        view(.34,[1.15,1.65,-6],[0,2.9,-27],60),
        view(.68,[-.87,3.35,-18],[0,4.6,-37],54),
        view(1,[.6,6,-26],[0,5,-37],51),
      ]},objects,
    },[caption('THE SUN GATE',76,595,44,'#FFEED0','serif',20),caption('D U S K    /    0 1',78,643,15,'#FFEED0','label',28)]);
    for(const l of scenes[0].layers)l.end=Math.round(frames*.36);
  }else{
    const primary=object(shape??'Camera body',shape??'rangefinder',color??'#CF531A',origin,shape?[2.15,2.15,2.15]:[1,1,1]);
    primary.material.texture=/\bsmooth\b/i.test(prompt)?'plain':/\bwoven\b/i.test(prompt)?'weave':'grain';
    primary.material.metalness=/\bmetal(lic)?\b/i.test(prompt)?.88:.16;
    primary.material.roughness=primary.material.metalness>.5?.23:.56;
    primary.keys[0].rotation=[0,-12,0];
    primary.keys[1].rotation=[0,shape?186:10,0];
    function studio(keys:World['camera']['keys'],body=primary):World {
      return {environment:{kind:'studio',sky:'#D4D1C9',ground:'#BAB6AD',fog:0},
        lights:{key:'#FFF1DF',position:[-5,7,4],power:light,fill:1.85},
        camera:{yaw:0,pitch:0,zoom:1,keys},objects:[structuredClone(body)]};
    }
    const ink='#1F2326';
    const headline=shape?shape.toUpperCase():'FORM 35';
    add('Orbit',studio([view(0,[3.7,2.25,8.4],[-.96,.08,.24],32),view(1,[-2.9,.82,7.2],[-1,0,.38],32)]),[
      caption(shape?'VOLUME     /     01':'ANALOG     /     01',78,256,17,ink,'label',0),
      caption(headline,72,332,79,ink,'display',6),
      caption(shape?'A study in light':'A different point of view.',77,409,25,ink,'body',14),
    ]);
    if(!shape){
      const detail=structuredClone(primary);
      detail.keys[0].rotation=[0,-8,0];detail.keys[1].rotation=[0,4,0];
      add('Lens detail',studio([view(0,[2.55,1.8,3.15],[.34,.07,.7],37),view(1,[.32,.3,3.83],[.16,-.04,1],36)],detail),
        [caption('02    /    OPTICS',60,671,19,ink,'label')]);
      add('Final reveal',studio([view(0,[-3.42,2.6,6],[.07,.07,.2],32),view(1,[1.85,1.44,8.37],[.07,.19,.24],31)]),
        [caption('F O R M      /      3 5',516,70,21,ink,'label',6)]);
    }
  }
  const film:Film={version:1,width:1280,height:720,fps:30,frames,title:desert?'The Sun Gate':shape??'Form 35',scenes};
  validateFilm(film);
  return film;
}
