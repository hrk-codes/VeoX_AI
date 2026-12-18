import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';

const rad=Math.PI/180;
const mat=(color,metalness=0,roughness=.5,options={})=>new T.MeshStandardMaterial({color,metalness,roughness,...options});
const solid=color=>new T.MeshBasicMaterial({color});
function place(parent,item,x=0,y=0,z=0){
  parent.add(item);item.position.set(x,y,z);return item;
}
function mesh(parent,geometry,material,...xyz){
  const obj=place(parent,new T.Mesh(geometry,material),...xyz);
  obj.castShadow=true;obj.receiveShadow=true;
  return obj;
}
function box(parent,m,x,y,z,w,h,d,r=.04){
  return mesh(parent,r?new RoundedBoxGeometry(w,h,d,3,r):new T.BoxGeometry(w,h,d),m,x,y,z);
}
function cyl(parent,m,x,y,z,r,d,axis='z',segments=64){
  const o=mesh(parent,new T.CylinderGeometry(r,r,d,segments),m,x,y,z);
  if(axis==='z')o.rotation.x=Math.PI/2;
  if(axis==='x')o.rotation.z=Math.PI/2;
  return o;
}
function ring(parent,m,x,y,z,r,width){
  return mesh(parent,new T.TorusGeometry(r,width,12,96),m,x,y,z);
}
function texture(w,h,draw){
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  draw(canvas.getContext('2d'));
  const t=new T.CanvasTexture(canvas);
  t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;
}
function random(seed){
  let state=seed;
  return ()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296};
}
function surface(kind){
  if(kind==='plain')return null;
  const rand=random(417);
  const tex=texture(512,512,ctx=>{
    const pixels=ctx.createImageData(512,512);
    for(let i=0;i<512*512;i++){
      const x=i%512,y=i>>9;
      const v=kind==='weave'?192+30*Math.sin((x+y)*.9)+16*Math.cos(y-x):
        kind==='stone'?202+rand()*45+7*Math.sin(y*.14+3*Math.sin(x*.019)):160+rand()*95;
      pixels.data.set([v,v,v,255],i*4);
    }
    ctx.putImageData(pixels,0,0);
  });
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  return tex;
}
function decal(g,x,y,z,w,h,draw){
  const map=texture(1024,Math.round(1024*h/w),draw);
  const o=mesh(g,new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}),x,y,z);
  o.castShadow=false;return o;
}
function cameraModel(root,leather) {
  const chrome=mat('#DADBD6',.86,.26),black=mat('#181C20',.68,.34),rubber=mat('#171818',.06,.67);
  const trim=mat('#8C9094',.91,.22),bronze=mat('#D18B3C',.84,.28),glass=mat('#113248',.63,.11);
  box(root,black,0,0,0,3.3,1.93,1.02,.18);
  box(root,leather,0,-.119,.008,3.33,1.43,1.04,.14);
  box(root,chrome,0,.748,0,3.34,.48,1.052,.126);
  box(root,chrome,0,-.898,0,3.32,.195,1.05,.087);
  box(root,black,0,.518,0,3.324,.038,1.03,.018);
  box(root,leather,-1.338,-.138,.433,.58,1.33,.443,.14);
  for(let i=0;i<9;i++)box(root,leather,-1.51+i*.043,-.14,.654,.017,1.13,.018,.007);
  for(const side of [-1,1]){
    cyl(root,black,side*1.68,.278,0,.093,.112,'x');
    cyl(root,chrome,side*1.74,.278,0,.074,.04,'x');
    ring(root,chrome,side*1.79,.242,0,.09,.018);
  }
  function dial(x,z,r,y){
    cyl(root,black,x,y,z,r,.052,'y');
    cyl(root,chrome,x,y+.084,z,r,.145,'y');
    cyl(root,trim,x,y+.16,z,r*.79,.01,'y');
    const teeth=new T.InstancedMesh(new T.BoxGeometry(.017,.105,.016),trim,60);
    const temp=new T.Object3D();
    for(let i=0;i<60;i++){
      const a=i*Math.PI/30;temp.position.set(x+r*Math.sin(a),y+.083,z+r*Math.cos(a));temp.rotation.y=a;
      temp.updateMatrix();teeth.setMatrixAt(i,temp.matrix);
    }
    root.add(teeth);
  }
  dial(-1.2,-.012,.29,1);dial(1.18,0,.315,1);
  cyl(root,black,-.67,.986,.19,.171,.063,'y');
  cyl(root,mat('#B22612',.38),-.67,1.05,.19,.127,.08,'y');
  box(root,black,.14,1,0,.55,.077,.51,.022);
  for(const d of [-1,1])box(root,chrome,.14+.228*d,1.055,0,.12,.06,.505,.012);
  box(root,black,1.165,.755,.515,.692,.355,.098,.056);
  box(root,trim,1.165,.755,.566,.546,.247,.04,.024);
  box(root,glass,1.165,.755,.591,.483,.204,.025,.012);
  box(root,black,-.488,.76,.535,.28,.265,.054,.026);
  cyl(root,glass,-.488,.76,.575,.098,.048);
  cyl(root,solid('#F25120'),-.915,.353,.543,.064,.028);
  decal(root,-1.137,.752,.534,.788,.211,ctx=>{
    ctx.fillStyle='#141515';ctx.textAlign='center';ctx.font='bold 207px Arial';ctx.fillText('FORM 35',512,212);
  });
  const lens=place(root,new T.Group(),.222,-.085,.518);
  for(const [z,r,d,m] of [[.056,.841,.129,black],[.127,.801,.069,chrome],[.226,.755,.15,black],
    [.293,.732,.024,bronze],[.43,.735,.252,rubber],[.609,.698,.106,black],[.678,.706,.036,trim],
    [.719,.691,.061,black],[.753,.641,.02,rubber]]){
    cyl(lens,m,0,0,z,r,d);
  }
  const ribs=new T.InstancedMesh(new T.BoxGeometry(.019,.026,.215),black,144);
  const rib=new T.Object3D();
  for(let i=0;i<144;i++){
    const a=i*Math.PI/72;rib.position.set(.735*Math.cos(a),.735*Math.sin(a),.43);rib.rotation.z=a;
    rib.updateMatrix();ribs.setMatrixAt(i,rib.matrix);
  }
  lens.add(ribs);
  for(let i=0;i<7;i++)ring(lens,i===0?trim:black,0,0,.774+i*.002,.491-i*.019,.009);
  const lensMap=texture(512,512,ctx=>{
    const g=ctx.createRadialGradient(223,289,15,256,256,251);
    ['#050813','#090E21','#322A54','#112D46','#469C9C','#081626'].forEach((s,i)=>g.addColorStop(i/5,s));
    ctx.fillStyle=g;ctx.fillRect(0,0,512,512);
    for(const [x,y,r,col] of [[153,144,67,'#98ECFF55'],[215,186,23,'#E7FEFF99'],[324,340,27,'#BA72EC66']]){
      ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=col;ctx.fill();
    }
  });
  const optic=mesh(lens,new T.SphereGeometry(.373,64,32),mat('#FFFFFF',.24,.13,{map:lensMap,envMapIntensity:.32}),0,0,.789);
  optic.scale.z=.22;
  // Radially mapped markings sit on the metal bezel, so they turn with the object.
  decal(lens,0,0,.787,1.34,1.34,ctx=>{
    ctx.translate(512,512);ctx.textAlign='center';ctx.fillStyle='#E2DECC';ctx.font='bold 37px Arial';
    for(const [s,base] of [['F O R M   •   O P T I C S',0],['1 : 2 . 8    /    3 5 m m',Math.PI]]){
      [...s].forEach((ch,i)=>{
        ctx.save();ctx.rotate(base+(i-(s.length-1)/2)*.074);ctx.fillText(ch,0,-411);ctx.restore();
      });
    }
    for(let i=0;i<11;i++)for(const a of [1.57,4.71]){
      ctx.save();ctx.rotate(a+(i-5)*.072);ctx.fillRect(-1,-453,3,i%5===0?29:13);ctx.restore();
    }
  });
  box(root,black,0,-.05,-.54,2.36,1.27,.075,.035);
  box(root,glass,0,-.05,-.586,2.18,1.12,.029,.01);
}
function monument(root,m,kind){
  if(kind==='pillar'){
    box(root,m,0,0,0,.91,1,.91,.021);
    box(root,m,0,.44,0,1,.097,1,.025);
    box(root,m,0,-.4,0,1,.2,1,.024);
    for(const side of [-1,1])box(root,solid('#FFC37E'),side*.458,.064,0,.012,.57,.035,0);
  }else{
    for(const [r,w] of [[3.88,.2],[3.45,.052],[4.32,.055]])ring(root,m,0,0,0,r,w);
    ring(root,solid('#FFF7BD'),0,0,.19,3.8,.065);
    ring(root,solid('#FFBC63'),0,0,.24,4.17,.024);
    const marks=new T.InstancedMesh(new T.BoxGeometry(.04,.23,.08),m,72);
    const p=new T.Object3D();
    for(let i=0;i<72;i++){
      const a=i*Math.PI/36;p.position.set(-4.12*Math.sin(a),4.12*Math.cos(a),.05);
      p.rotation.z=a;p.scale.y=i%6?1:2.4;p.updateMatrix();marks.setMatrixAt(i,p.matrix);
    }
    root.add(marks);
  }
}

function landscape(scene,env){
  const rand=random(5984);
  const sky=texture(2048,1024,c=>{
    const sky=c.createLinearGradient(0,240,0,552);
    sky.addColorStop(0,'#211F47');sky.addColorStop(.45,env.sky);sky.addColorStop(.77,'#F49169');
    sky.addColorStop(.91,'#FFCD88');sky.addColorStop(1,'#FEBD73');
    c.fillStyle=sky;c.fillRect(0,0,2048,1024);
    for(let i=0;i<100;i++){
      c.fillStyle='#FFFCE76A';c.fillRect(rand()*2048,210+rand()*212,1.55,1.55);
    }
  });
  sky.mapping=T.EquirectangularReflectionMapping;scene.background=sky;
  const glow=texture(512,512,c=>{
    const g=c.createRadialGradient(256,256,0,256,256,255);
    for(const [v,col] of [[0,'#FFFFDE'],[.29,'#FFF4C0'],[.30,'#FFBC7488'],[.58,'#FF99613A'],[1,'#FF865000']])g.addColorStop(v,col);
    c.fillStyle=g;c.fillRect(0,0,512,512);
  });
  const sun=place(scene,new T.Sprite(new T.SpriteMaterial({map:glow,transparent:true,fog:false,depthWrite:false})),0,18,-134);
  sun.scale.setScalar(49);
  const hills=new T.PlaneGeometry(150,141,180,190);hills.rotateX(-Math.PI/2);
  const positions=hills.attributes.position;
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),z=positions.getZ(i),d=Math.max(0,Math.abs(x)-4);
    const dune=(Math.sin(x*.24+z*.22)+.45*Math.cos(z*.43-x*.31)+1.5);
    positions.setY(i,-.25+Math.sin(x*.73+z*.5)*.08+rand()*.067+Math.min(3.7,.127*d)*dune);
  }
  hills.computeVertexNormals();
  const sand=mat(env.ground,.02,.95);
  mesh(scene,hills,sand,0,0,-42).castShadow=false;
  const rock=mat('#91434A',0,.98);
  for(let i=0;i<36;i++){
    const size=3+rand()*15,radius=6+rand()*13,x=(rand()-.5)*148;
    const height=Math.min(size,3+.55*Math.abs(x));
    const mountain=mesh(scene,new T.ConeGeometry(radius,height,7),rock,x,height/2-2,-62-rand()*32);
    mountain.rotation.y=i;
  }
  const blocks=new T.InstancedMesh(new T.DodecahedronGeometry(1),rock,384),temp=new T.Object3D();
  for(let i=0;i<384;i++){
    const x=(i%2?1:-1)*(2.1+rand()*13),r=rand()**3*1.62+.08;
    temp.position.set(x+Math.sign(x)*(r+.6),-.16,-rand()*54+5);
    temp.scale.set(r,r*.65,r*.84);temp.rotation.set(rand(),rand()*6,rand());temp.updateMatrix();
    blocks.setMatrixAt(i,temp.matrix);
  }
  blocks.castShadow=true;blocks.receiveShadow=true;scene.add(blocks);
  for(const side of [-1,1]){
    box(scene,mat('#D88955',.4),2.09*side,-.144,-14,.13,.17,53,.01);
    box(scene,solid('#FFE7AC'),2.09*side,-.052,-14,.046,.018,53,0);
  }
  for(let i=0;i<20;i++)box(scene,mat('#B76750',.16,.7),0,-.137,-2*i,4.04,.14,1.93,.04);
}
function study(world,room){
  const scene=new T.Scene(), env=world.environment, desert=env.kind==='desert';
  const key=place(scene,new T.DirectionalLight(),...world.lights.position);
  key.castShadow=true;
  const range=desert?31:5;
  if(desert){key.position.z-=17;key.target.position.z=-17;scene.add(key.target)}
  Object.assign(key.shadow.camera,{left:-range,right:range,top:range,bottom:-range,near:.1,far:90});
  key.shadow.mapSize.set(1536,1536);key.shadow.normalBias=desert?.04:.008;key.shadow.bias=-.00025;
  const fill=place(scene,new T.HemisphereLight('#DCE8FF',desert?'#D07965':'#FFE2CA'));
  if(desert){
    scene.fog=new T.FogExp2('#F8B286',env.fog);landscape(scene,env);
  }else{
    scene.environment=room;scene.environmentIntensity=.82;
    scene.background=new T.Color(env.sky);
    if(world.plate){
      const backdrop=new T.Texture(world.plate);
      backdrop.colorSpace=T.SRGBColorSpace;backdrop.needsUpdate=true;scene.background=backdrop;
    }
    scene.fog=new T.Fog(env.sky,9,22);
    // An illustrated background already includes its own ground plane.
    const ground=world.plate?new T.ShadowMaterial({opacity:.25}):mat(env.ground,0,.84);
    const floor=mesh(scene,new T.PlaneGeometry(96,96),ground,0,-1.016,0);
    floor.rotation.x=-Math.PI/2;floor.castShadow=false;
    const ao=texture(256,256,c=>{
      const g=c.createRadialGradient(128,128,10,128,128,128);
      g.addColorStop(0,'#221E1AE6');g.addColorStop(.57,'#221E1A88');g.addColorStop(1,'#221E1A00');
      c.fillStyle=g;c.fillRect(0,0,256,256);
    });
    const shadow=mesh(scene,new T.PlaneGeometry(4.6,1.96),new T.MeshBasicMaterial({map:ao,transparent:true,depthWrite:false}),0,-1.012,0);
    shadow.rotation.x=-Math.PI/2;shadow.castShadow=false;shadow.visible=!world.plate;
    place(scene,new T.DirectionalLight('#FFEDC0',2.7),3,2,-4);
  }
  const maps=new Map();
  const roots=world.objects.map(item=>{
    const root=place(scene,new T.Group());
    const {kind}=item.geometry,{texture}=item.material;
    if(!maps.has(texture))maps.set(texture,surface(texture));
    const map=maps.get(texture);
    const m=mat(item.material.color,.1,.5,{map,bumpMap:map,bumpScale:desert?.0005:.0028});
    if(kind==='rangefinder')cameraModel(root,m);
    else if(kind==='portal'||kind==='pillar')monument(root,m,kind);
    else if(kind==='box')box(root,m,0,0,0,1,1,1,.08);
    else if(kind==='sphere')mesh(root,new T.SphereGeometry(.5,56,40),m);
    else if(kind==='torus')ring(root,m,0,0,0,.37,.117);
    else cyl(root,m,0,0,0,.5,1,'y');
    return {root,m};
  });
  return {scene,roots,key,fill};
}

// Local time is normalized to [0,1]. Hermite interpolation keeps the dolly moving through interior keys.
function sample(keys,t){
  const i=Math.max(0,keys.findLastIndex(k=>k.at<=t && k.at<1));
  const a=keys[i],b=keys[i+1],before=keys[i-1]??a,after=keys[i+2]??b;
  const dt=b.at-a.at,u=(t-a.at)/dt;
  const field=get=>{
    const p=get(a),q=get(b);
    const v0=i===0?0:(q-get(before))*dt/(b.at-before.at);
    const v1=i===keys.length-2?0:(get(after)-p)*dt/(after.at-a.at);
    return p+(q-p)*u*u*(3-2*u)+v0*u*(1-u)**2+v1*u*u*(u-1);
  };
  return {scalar:k=>field(v=>v[k]),vec:k=>[0,1,2].map(j=>field(v=>v[k][j]))};
}
function disposeScene(scene){
  const resources=new Set();
  scene.traverse(o=>{
    if(o.geometry)resources.add(o.geometry);
    if(o.isInstancedMesh)resources.add(o);
    if(o.shadow)resources.add(o.shadow);
    if(o.material){
      resources.add(o.material);
      for(const v of Object.values(o.material))if(v?.isTexture)resources.add(v);
    }
  });
  if(scene.background?.isTexture)resources.add(scene.background);
  for(const resource of resources)resource.dispose();
}
export function createStage(width=1280,height=720){
  const renderer=new T.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:true});
  renderer.setSize(width,height,false);
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.02;
  const camera=new T.PerspectiveCamera(36,16/9,.035,245);
  const cache=new Map();
  let room,shaderError=false;
  renderer.debug.onShaderError=()=>{shaderError=true};
  function draw(world,t){
    if(renderer.getContext().isContextLost())throw new Error('Lost WebGL context');
    const id=JSON.stringify([world.environment,world.lights.position,world.objects.map(o=>[o.geometry.kind,o.material.texture])]);
    if(!cache.has(id)){
      if(cache.size>=2){
        const oldest=cache.keys().next().value;
        disposeScene(cache.get(oldest).scene);cache.delete(oldest);
      }
      if(world.environment.kind==='studio'&&!room){
        const generator=new T.PMREMGenerator(renderer),set=new RoomEnvironment();
        room=generator.fromScene(set,.04);
        set.dispose();generator.dispose();
      }
      cache.set(id,study(world,room?.texture));
    }
    const {scene,roots,key,fill}=cache.get(id);
    key.color.set(world.lights.key);key.intensity=world.lights.power;fill.intensity=world.lights.fill;
    for(const [i,obj] of world.objects.entries()){
      const {root,m}=roots[i],state=sample(obj.keys,t);
      root.position.fromArray(state.vec('position'));
      root.rotation.set(...state.vec('rotation').map(v=>v*rad));
      root.scale.fromArray(obj.geometry.size).multiplyScalar(state.scalar('scale'));
      m.color.set(obj.material.color);m.roughness=obj.material.roughness;m.metalness=obj.material.metalness;
    }
    const state=sample(world.camera.keys,t),target=new T.Vector3(...state.vec('target'));
    const orbit=new T.Spherical().setFromVector3(new T.Vector3(...state.vec('eye')).sub(target));
    orbit.theta+=world.camera.yaw*rad;orbit.phi-=world.camera.pitch*rad;orbit.makeSafe();
    camera.position.setFromSpherical(orbit).add(target);
    camera.lookAt(target);
    camera.fov=state.scalar('fov');camera.zoom=world.camera.zoom;camera.updateProjectionMatrix();
    renderer.render(scene,camera);
    if(shaderError||renderer.info.render.triangles<1)throw new Error('3D rendering failed');
    return renderer.domElement;
  }
  function info(){
    const gl=renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info');
    return {revision:T.REVISION,device:gl.getParameter(debug?debug.UNMASKED_RENDERER_WEBGL:gl.RENDERER),
      triangles:renderer.info.render.triangles,calls:renderer.info.render.calls};
  }
  return {draw,info,dispose(){
    cache.forEach(entry=>disposeScene(entry.scene));cache.clear();
    room?.dispose();renderer.dispose();renderer.forceContextLoss();
  }};
}
