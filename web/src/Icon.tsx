const paths = {
  panel:'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM9 4v16',
  search:'M18 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 5 6',
  send:'M12 20V4m-7 7 7-7 7 7',
  plug:'m15 3-4 4m10 2-4 4m-7-7 8 8m-7-7-5 5a4.24 4.24 0 0 0 6 6l5-5M8 16l-5 5',
  chat:'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 3V6a2 2 0 0 1 2-2z',
  cube:'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5m-9 5v10',
  folder: 'M3 7V5a1 1 0 0 1 1-1h6l2 3h8a1 1 0 0 1 1 1v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18',
  down: 'm6 9 6 6 6-6', right: 'm9 6 6 6-6 6', arrow: 'M5 19 19 5M6 5h13v13',
  coin: 'M3 7a9 3.6 0 1 0 18 0 9 3.6 0 1 0-18 0v5a9 3.6 0 0 0 18 0V7M3 12v5a9 3.6 0 0 0 18 0v-5',
  gear: 'm10 2-.8 2.5-2.1 1L4.5 5 2.4 8.6 4.3 11v2l-1.9 2.4L4.5 19l2.6-.5 2.1 1L10 22h4l.8-2.5 2.1-1 2.6.5 2.1-3.6-1.9-2.4v-2l1.9-2.4L19.5 5l-2.6.5-2.1-1L14 2z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  activity: 'M2 12h5l3-9 4 18 3-9h5', export: 'M12 15V3m-5 5 5-5 5 5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5',
  download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5', plus:'M5 12h14M12 5v14', minus:'M5 12h14', close:'M5 5l14 14M5 19 19 5',
  spark: 'M10 4Q9 12 2 13q7 1 8 9 1-8 8-9-7-1-8-9zM19 2v6m-3-3h6',
  assets: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  preview:'M4 4h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V6q0-2 2-2M8 21h8M10 8l5 3-5 3z',
  sliders:'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M7 4h4v4H7zM13 10h4v4h-4zM7 16h4v4H7z',
  board:'M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2M8.5 4v16m7-16v16',
  timeline: 'M3 4h18M3 9h9v4H3zM9 16h12v4H9z',
  text: 'M4 7V4h16v3M12 4v16m-4 0h8', motion:'M2 12h3m-1-5h5m-5 10h5M8 12a7 7 0 1 0 14 0 7 7 0 0 0-14 0m7-4v4l3 2',
  palette:'M12 2a10 10 0 1 0 0 20c3 0 1-3 1-4q0-3 3-3h2c6 0 4-13-6-13zM6 13h.6M8 8h.6M13 6.5h.6M17 10h.6',
  mic:'M9 5a3 3 0 1 1 6 0v7a3 3 0 1 1-6 0zM5 10v2a7 7 0 1 0 14 0v-2M12 19v3',
  save:'M5 4q0-1 1-1h12q1 0 1 1v17l-7-5-7 5zM9 9h6m-3-3v6',
  play:'M6 3.5 20 12 6 20.5z', pause:'M6 4h4v16H6zM14 4h4v16h-4z',
  back:'M5 4v16M19 5 8 12l11 7z', forward:'M19 4v16M5 5l11 7-11 7z',
  full:'M3 9V4h6m6 0h6v5M3 15v5h6m6 0h6v-5', fit:'M4 4v16m16 0V4M8 8v8h8V8z',
  repeat:'M3 11V9a3 3 0 0 1 3-3h14m-4-4 4 4-4 4M21 13v2a3 3 0 0 1-3 3H4m4-4-4 4 4 4',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  video:'M3 5h12v14H3zM15 10l6-4v12l-6-4', check:'m4 12 5 5L20 6',
  trash:'M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15m-9 4v7m4-7v7',
  file:'M5 2h9l5 5v15H5zM14 2v6h5M9 12h6m-6 4h6', frame:'M3 5h18v14H3zM7 9h10v6H7z',
  copy:'M9 9h12v12H9zM5 15H3V3h12v2',
};

export type Glyph = keyof typeof paths;
export function Icon({name, size = 18}: {name: Glyph; size?: number}) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} fill={name === 'play' || name === 'pause' ? 'currentColor' : 'none'}/>
  </svg>;
}
