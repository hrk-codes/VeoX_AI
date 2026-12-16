import {useState} from 'react';
import type {World,Body} from '../../shared/world.ts';
import {textures} from '../../shared/world.ts';

type Props={world:World;edit:(next:World)=>void;seek:(progress:number)=>void};
function Slider({name,value,min,max,step=.05,change}:{
  name:string;value:number;min:number;max:number;step?:number;change:(n:number)=>void;
}) {
  return <label><span className="row">{name}<output>{+value.toFixed(2)}</output></span>
    <input aria-label={name} type="range" min={min} max={max} step={step} value={value}
      onChange={e=>change(+e.target.value)}/></label>;
}
export function WorldControls({world,edit,seek}:Props) {
  const [index,select]=useState(0);
  const [point,selectPoint]=useState(0);
  const [view,selectView]=useState(0);
  const {camera,objects,lights,environment}=world;
  const item=objects[index],key=item.keys[point],pose=camera.keys[view];
  const object=(next:Partial<Body>)=>edit({...world,objects:objects.map(o=>o===item?{...o,...next}:o)});
  const material=(patch:Partial<Body['material']>)=>object({material:{...item.material,...patch}});
  const lens=(patch:Partial<World['camera']>)=>edit({...world,camera:{...camera,...patch}});
  return <>
    <label>Object<select aria-label="3D object" value={index} onChange={e=>{select(+e.target.value);selectPoint(0)}}>
      {objects.map((o,i)=><option key={i} value={i}>{o.name}</option>)}
    </select></label>
    <div className="film-fields">
      <label>Finish<input type="color" aria-label="Finish" value={item.material.color}
        onChange={e=>material({color:e.target.value})}/></label>
      <label>Texture<select aria-label="Texture" value={item.material.texture}
        onChange={e=>material({texture:e.target.value as Body['material']['texture']})}>
        {textures.map(t=><option key={t}>{t}</option>)}
      </select></label>
      <Slider name="Metalness" value={item.material.metalness} min={0} max={1} step={.01} change={metalness=>material({metalness})}/>
      <Slider name="Roughness" value={item.material.roughness} min={.05} max={1} step={.01} change={roughness=>material({roughness})}/>
      <Slider name="Key light" value={lights.power} min={0} max={12} change={power=>edit({...world,lights:{...lights,power}})}/>
      <Slider name="Zoom" value={camera.zoom} min={.5} max={3} step={.01} change={zoom=>lens({zoom})}/>
      <Slider name="Orbit" value={camera.yaw} min={-180} max={180} step={1} change={yaw=>lens({yaw})}/>
      <Slider name="Elevation" value={camera.pitch} min={-75} max={75} step={1} change={pitch=>lens({pitch})}/>
    </div>
    <button className="reset-view" onClick={()=>lens({yaw:0,pitch:0,zoom:1})}>Reset view</button>
    <details><summary>Camera and lighting</summary>
      <div className="film-fields">
        <label>Sky<input type="color" value={environment.sky} onChange={e=>edit({...world,environment:{...environment,sky:e.target.value}})}/></label>
        <label>Ground<input type="color" value={environment.ground} onChange={e=>edit({...world,environment:{...environment,ground:e.target.value}})}/></label>
        <label>Key tint<input type="color" value={lights.key} onChange={e=>edit({...world,lights:{...lights,key:e.target.value}})}/></label>
        <Slider name="Fill" value={lights.fill} min={0} max={5} change={fill=>edit({...world,lights:{...lights,fill}})}/>
        <label>Camera key<select value={view} onChange={e=>{selectView(+e.target.value);seek(camera.keys[+e.target.value].at)}}>
          {camera.keys.map((k,i)=><option key={i} value={i}>{Math.round(k.at*100)}%</option>)}
        </select></label>
        <Slider name="FOV" value={pose.fov} min={12} max={90} step={1} change={fov=>lens({keys:camera.keys.map(k=>k===pose?{...pose,fov}:k)})}/>
      </div>
    </details>
    <details><summary>Object keyframes</summary>
      <div className="film-fields">
        <label>Object key<select value={point} onChange={e=>{selectPoint(+e.target.value);seek(item.keys[+e.target.value].at)}}>
          {item.keys.map((k,i)=><option key={i} value={i}>{k.at===0?'Start':'End'}</option>)}
        </select></label>
        <Slider name="Scale" value={key.scale} min={.1} max={3}
          change={scale=>object({keys:item.keys.map(k=>k===key?{...key,scale}:k)})}/>
        {['X','Y','Z'].map((axis,i)=><Slider key={axis} name={'Turn '+axis} value={key.rotation[i]}
          min={-360} max={360} step={1} change={angle=>{
            const rotation:typeof key.rotation=[...key.rotation];rotation[i]=angle;
            object({keys:item.keys.map(k=>k===key?{...key,rotation}:k)});
          }}/>)}
        <Slider name="Height" value={key.position[1]} min={-1} max={10}
          change={y=>object({keys:item.keys.map(k=>k===key?{...key,position:[k.position[0],y,k.position[2]]}:k)})}/>
      </div>
    </details>
  </>;
}
