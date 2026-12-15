import {useEffect, useRef, useState} from 'react';
import {Icon} from './Icon.tsx';
import type {Project} from '../../shared/projects.ts';
import {pad, time} from './studio.ts';
import type {Sequence} from './studio.ts';

type Props = {
  cut: Sequence; frame: number; active: number; stills: string[]; seek: (frame: number) => void;
};

export function Storyboard({cut, active, stills, seek, project}: Props & {project?:Project}) {
  const cards = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = cards.current!;
    const card = list.children[active] as HTMLElement;
    const reveal = () => {
      if (card.offsetLeft < list.scrollLeft || card.offsetLeft + card.offsetWidth > list.scrollLeft + list.clientWidth) {
        list.scrollLeft = card.offsetLeft;
      }
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(list);
    observer.observe(card);
    return () => observer.disconnect();
  }, [active]);
  return <section className="story" aria-label="Scene storyboard">
    <h2><Icon name="board"/>Storyboard <span className="count">{cut.scenes.length}</span></h2>
    <div className={project?.creative ? 'cards beats' : 'cards'} ref={cards}>
      {cut.scenes.map(({name, start, length, art, direction}, i) =>
        <button key={start} aria-pressed={i === active} onClick={() => seek(art ? start + Math.floor(length / 2) : start)} className="card">
          <span className="still">{stills[i] ? <img alt="" src={stills[i]}/> : <Icon name="frame"/>}</span>
          <span className="card-info">
            <small>SCENE {pad(i+1)}</small>
            <strong>{name}</strong>
            <span><Icon name="clock" size={13}/>{Number((length / cut.fps).toFixed(2))}s
              {art && <><i/> {art.style}</>}
              {direction && <><i/><span className={'decision '+(project?.scenes[i].spec.review?.status ?? 'pending')}>
                {project?.scenes[i].spec.review?.status ?? 'pending'}</span></>}</span>
          </span>
        </button>)}
    </div>
  </section>;
}

export function Timeline({cut, active, frame, stills, seek}: Props) {
  const [zoom, setZoom] = useState(1);
  const scroll = useRef<HTMLDivElement>(null);
  const at = (index: number) => index / cut.frames * 100 + '%';
  const duration = cut.frames / cut.fps;
  const step = [1, 2, 5, 10, 15, 30, 60, 120].find(n => duration / n <= 10 * zoom) ?? 120;
  const ticks = Array.from({length: Math.ceil(duration / step)}, (_, i) => i * step);
  const demo = !!cut.scenes[0].art;
  const planned = !!cut.scenes[0].direction;
  useEffect(() => {
    const viewport = scroll.current!;
    const x = frame / cut.frames * viewport.scrollWidth;
    if (x < viewport.scrollLeft || x > viewport.scrollLeft + viewport.clientWidth - 1) {
      viewport.scrollLeft = x - viewport.clientWidth / 2;
    }
  }, [frame, zoom, cut.frames]);
  return <section className="timeline" aria-label="Production timeline">
    <div className="row">
      <h2><Icon name="timeline"/>Timeline <output>{time(frame, cut.fps)}</output></h2>
      <div className="zoom">
        <button aria-label="Zoom out" onClick={() => setZoom(Math.max(1, zoom - .5))} disabled={zoom === 1}><Icon name="minus" size={15}/></button>
        <input aria-label="Timeline zoom" type="range" value={zoom} min={1} max={4} step={.5} onChange={e => setZoom(+e.target.value)}/>
        <button aria-label="Zoom in" onClick={() => setZoom(Math.min(4, zoom + .5))} disabled={zoom === 4}><Icon name="plus" size={15}/></button>
        <button title="Fit timeline" aria-label="Fit timeline" onClick={() => setZoom(1)}><Icon name="fit"/></button>
      </div>
    </div>
    <div className="tracks">
      <div className="labels">
        <span><Icon name="video" size={16}/>{demo ? 'Video' : 'Scenes'}</span>
        {demo && <span><Icon name="text" size={16}/>Titles</span>}
        {planned && <span><Icon name="mic" size={16}/>Sound</span>}
      </div>
      <div className="scroll" ref={scroll}>
        <div className="lanes" style={{width: zoom * 100 + '%'}}>
          <div className="ruler" style={{backgroundSize: step / duration * 100 + '% 5px'}}>
            {ticks.map(t => <span key={t} style={{left: at(t * cut.fps)}}>{pad(Math.floor(t / 60))}:{pad(t % 60)}</span>)}
          </div>
          <div className="clips">
            {cut.scenes.map(({start, length, name, art, direction}, i) =>
              <div className={'clip ' + (art?.style ?? 'empty') + (i === active ? ' current' : '')}
                key={start} style={{width: at(length), ...direction && {'--tone': 'color-mix(in srgb, ' + direction.palette[0] + ' 65%, white)'}}}>
                <div>{stills[i] && <img src={stills[i]} alt=""/>}<b>{pad(i + 1)}</b><span>{name}</span></div>
                {art && <div className="title-clip"><Icon name="text" size={13}/><span>{art.title}</span></div>}
                {direction && <div className="title-clip"><Icon name="mic" size={13}/><span>{direction.audio}</span></div>}
              </div>)}
          </div>
          <div className="playhead" style={{left: at(frame)}}/>
          <input className="scrub" type="range" aria-label="Seek frame" min="0" max={cut.frames - 1} step="1"
            value={Math.min(frame, cut.frames - 1)} aria-valuetext={time(frame, cut.fps)}
            onChange={e => seek(+e.target.value)}/>
        </div>
      </div>
    </div>
  </section>;
}
