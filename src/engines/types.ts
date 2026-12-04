export type Point = { x: number; y: number };
export type Instrument = 'Kick' | 'Snare' | 'Closed hat' | 'Open hat' | 'High tom' | 'Mid tom' | 'Floor tom' | 'Crash' | 'Ride';
export type Pad = { id: string; instrument: Instrument; x: number; y: number; rx: number; ry: number; rotation: number; volume: number };
export type ColourProfile = { hue: number; saturation: number; value: number; size: number };
export type Observation = Point & { confidence: number; size: number };
export const INSTRUMENTS: Instrument[] = ['Kick','Snare','Closed hat','Open hat','High tom','Mid tom','Floor tom','Crash','Ride'];
export const COLORS: Record<Instrument,string> = { Kick:'#f1a15e', Snare:'#d5e995', 'Closed hat':'#d7dc9b', 'Open hat':'#c0d377', 'High tom':'#dfb28b', 'Mid tom':'#dca478', 'Floor tom':'#bd8c6f', Crash:'#e3c78f', Ride:'#d7cba4' };
export const DEFAULT_PADS: Pad[] = [
  {id:'crash',instrument:'Crash',x:.16,y:.22,rx:.12,ry:.105,rotation:0,volume:1},
  {id:'hat',instrument:'Closed hat',x:.12,y:.52,rx:.095,ry:.105,rotation:0,volume:1},
  {id:'snare',instrument:'Snare',x:.32,y:.72,rx:.13,ry:.14,rotation:0,volume:1},
  {id:'high',instrument:'High tom',x:.39,y:.34,rx:.115,ry:.12,rotation:0,volume:1},
  {id:'mid',instrument:'Mid tom',x:.61,y:.34,rx:.115,ry:.12,rotation:0,volume:1},
  {id:'floor',instrument:'Floor tom',x:.76,y:.7,rx:.14,ry:.15,rotation:0,volume:1},
  {id:'ride',instrument:'Ride',x:.84,y:.22,rx:.12,ry:.105,rotation:0,volume:1},
  {id:'kick',instrument:'Kick',x:.52,y:.82,rx:.09,ry:.09,rotation:0,volume:1},
];
export const cloneDefaults = () => DEFAULT_PADS.map(p => ({...p}));
