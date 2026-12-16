import type {Film, Layer, Pose, Shot} from '../../shared/film.ts';
import {validateFilm} from '../../rendering/film.ts';
import {plan, fixture} from './planner.ts';
import type {Planner} from './planner.ts';
import {BriefError, requestedTiming} from './fixture.ts';

const pose = (x=0,y=0,scale=1,angle=0):Pose=>({x,y,scale,angle});
const paper='#FFF6DA', gold='#FFCE52', ink='#0C1533', red='#EA351A', lemon='#FFDA22', plum='#39132C';
function art(kind:Layer['kind'],from=pose(),to=from,values:number[]=[],props:Partial<Layer>={}):Layer {
  return {kind,from,to,start:0,end:180,color:paper,text:'',size:32,face:'body',align:'center',enter:'none',values,...props};
}
function title(text:string,x:number,y:number,size:number,face:Layer['face']='display',color=paper,
  start=0,align:Layer['align']='left',enter:Layer['enter']='rise'):Layer {
  return art('type',pose(x,y),undefined,[],{text,size,face,color,start,align,enter});
}
function shot(name:string,background:string,transition:Shot['transition'],layers:Layer[],to=pose(),from=pose()):Shot {
  return {name,frames:180,background,transition,layers,camera:{from,to}};
}
const label=(n:string)=>title('LUNAR NOTES     /     0'+n,76,80,20,'label',gold,0,'left','none');
const body=(text:string,y:number,start=12)=>title(text,76,y,34,'body',paper,start);
const sky=()=>art('stars');
function lunar():Shot[] {
  return [
    shot('The changing Moon',ink,'cut',[sky(),label('1'),
      art('moon',pose(951,356,1.13,-18),pose(921,355,1.28,-10),[.18,.38]),
      title('Moon',70,260,135,'display',paper,0,'left','letters'),
      title('phases',70,389,135,'display',gold,7,'left','letters'),
      body('Why does the Moon',531,22),body('seem to change shape?',575,29)],pose(-9,0,1.035)),
    shot('Sunlight',ink,'sweep',[sky(),label('2'),art('sunlight',pose(908,356),pose(880,356)),
      title('One half',74,258,100),title('is sunlit.',74,358,100,'display',gold,8),
      body('The Moon reflects sunlight.',488,24),body('The other half faces away.',534,32)]),
    shot('The view from Earth',ink,'iris',[sky(),label('3'),art('orbit',pose(911,357)),
      title('Our view',72,222,92),title('changes.',72,319,92,'display',gold,6),
      body('As the Moon orbits Earth,',441,18),body('we see different amounts',486,24),
      body('of its sunlit half.',531,30)]),
    shot('Four phases',ink,'dissolve',[sky(),label('4'),
      title('Four views of one Moon',640,185,76,'display',paper,0,'center'),
      art('phases',pose(640,389)),title('The bright part grows, then shrinks.',640,621,36,'body',gold,37,'center')]),
    shot('The lunar cycle',ink,'dissolve',[sky(),label('5'),
      title('About 29.5 days',74,176,88,'display',gold),
      title('from one new moon to the next.',76,262,39,'body',paper,9),
      art('plot',pose(140,555),undefined,[0,3.8,14.6,30.9,50,69.1,85.4,96.2,100,96.2,85.4,69.1,50,30.9,14.6,3.8,0],{color:gold}),
      art('moon',pose(1095,172,.50),undefined,[0,1])]),
  ];
}

function citrus():Shot[] {
  const fruit=(x:number,y:number,s:number,r:number,b:number)=>art('slice',pose(x,y,s,r),pose(x+b,y-28,s,r+72));
  const fizzy=()=>art('fizz');
  const word=(s:string,y:number,size:number,c:string,t=0)=>title(s,640,y,size,'brand',c,t,'center','letters');
  return [
    shot('Crack of citrus',red,'cut',[art('burst'),word('ZEST',349,399,lemon),
      fruit(76,14,.68,32,35),fruit(1211,730,.92,-44,-65),fizzy(),
      title('SPARKLING ORANGE',640,598,32,'label',paper,22,'center')],pose(0,0,1.06)),
    shot('The peel',lemon,'iris',[fruit(1094,345,2.27,-20,-84),fruit(805,666,.91,5,35),
      title('REAL',68,237,174,'brand',plum,0),title('ZING.',68,413,174,'brand',red,6),
      title('A twist of orange.',80,560,48,'italic',plum,20),fizzy()]),
    shot('Carbonation',plum,'sweep',[word('POP!',202,230,lemon),word('POP!',400,230,red,13),word('POP!',598,230,paper,26),
      art('can',pose(422,1050,1.34,39),pose(967,280,1.45,-18)),fizzy()]),
    shot('The close-up',red,'cut',[fruit(132,680,1.42,-10,88),fizzy(),
      art('can',pose(870,620,2.05,19),pose(907,190,2.05,7)),
      title('ICE',65,150,130,'brand',paper),title('COLD.',65,280,130,'brand',lemon,9)]),
    shot('The pack shot',lemon,'iris',[art('burst',pose(),undefined,[],{color:'#FA990D'}),
      fruit(91,62,.90,-32,46),fruit(1192,710,1.15,-8,-58),fizzy(),
      art('can',pose(636,344,1.04,-12),pose(650,337,1.14,6)),
      title('STAY',64,341,119,'brand',plum,10),title('ZESTY.',1218,374,106,'brand',plum,17,'right'),
      title('ZEST    /    SPARKLING ORANGE',640,670,20,'label',plum,28,'center')]),
  ];
}
function story():Shot[] {
  const valley=(n:number)=>art('valley',pose(),undefined,[n]);
  const bug=(a:Pose,b:Pose,n=0)=>art('fly',a,b,[n]);
  const line=(words:string)=>title(words,640,108,44,'serif','#FFF1CD',7,'center','fade');
  return [
    shot('Dusk','#192547','cut',[valley(0),bug(pose(234,403,.65,-8),pose(822,369,.78,7)),
      line('Pip followed the last light of summer.')],pose(-18,-6,1.065)),
    shot('The empty marsh','#14213D','dissolve',[valley(1),bug(pose(838,351,1.36,8),pose(686,415,1.14,-4),1),
      line('Then the path went dark.')],pose(),pose(9,-6,1.11)),
    shot('A small signal','#141B38','dissolve',[valley(2),bug(pose(476,381,1.68,-6),pose(528,363,1.93,2),2),
      line('He blinked a little hello.')],pose(0,-10,1.045)),
    shot('The answer','#151C32','dissolve',[valley(3),bug(pose(225,438,.83,-7),pose(565,348,1,0),2),
      bug(pose(1074,320,.32,5),pose(795,312,.87,-5),3),line('Across the reeds, a light blinked back.')]),
    shot('Home','#151C32','dissolve',[valley(4),art('swarm'),
      bug(pose(492,430,.9,2),pose(631,309,.58,-4)),bug(pose(808,409,.87,-4),pose(740,276,.51,4),3),
      line('Home was a hundred little hellos.')],pose(),pose(0,-9,1.12)),
  ];
}

// One timing pass keeps every local animation aligned when a scene is retimed.
export function retime(scene:Shot,frames:number):Shot {
  const ratio=frames/scene.frames;
  return {...scene,frames,layers:scene.layers.map(layer=>{
    const start=Math.min(frames-1,Math.round(layer.start*ratio));
    return {...layer,start,end:Math.min(frames,Math.max(start+1,Math.round(layer.end*ratio)))};
  })};
}

export async function planFilm(prompt:string, planner:Planner=fixture) {
  const {frames=900,scenes}=requestedTiming(prompt);
  if (!prompt.trim() || prompt.length>1600 || frames<150 || frames>1800) throw new BriefError('Use a 5–60 second direction.');
  const preset = /\b(moon|lunar)\b/i.test(prompt) ? ['Moon phases',lunar()] as const :
    /\b(zest|citrus soda|orange soda)\b/i.test(prompt) ? ['ZEST',citrus()] as const :
    /\bfirefl(y|ies)\b/i.test(prompt) ? ['Little hellos',story()] as const : null;
  let name:string, shots:Shot[];
  if (preset && (!scenes || scenes===5) && planner===fixture) {
    [name,shots]=preset;
  } else {
    const spec=await plan({prompt,source:'text'},planner);
    name=spec.storyboard.brief.title;
    shots=spec.storyboard.scenes.map((s,i)=>shot(s.title,ink,'sweep',[
      sky(),art('star',pose(997,366,1,-30),pose(902,362,1.5,38),[],{color:s.palette[0]}),
      title('SCENE    /    0'+(i+1),72,102,23,'label',gold),
      title(s.title.slice(0,26),72,301,Math.min(78,960/s.title.length)),
      ...Array.from(s.description.matchAll(/.{1,38}(?:\s|$)/g)).slice(0,4)
        .map((m,k)=>title(m[0].trim(),72,414+k*45,29,'body',paper,12+6*k)),
    ]));
  }
  if (frames<shots.length*30) throw new BriefError('Allow at least one second per scene.');
  const film:Film={version:1,title:name,width:1280,height:720,fps:30,frames,scenes:shots.map((s,i)=>
    retime(s,Math.round(frames*(i+1)/shots.length)-Math.round(frames*i/shots.length)))};
  validateFilm(film);
  return film;
}
