// The campus layout the screens draw: Siruseri (content/campus.mjs) or the Coimbatore campus edition
// (content/cbe-campus.mjs, generated from OpenStreetMap). Live bindings: call setLayout(campus) once the
// map is known and every importer sees the chosen layout.
import * as SIR from '../../content/campus.mjs';
import * as CBE from '../../content/cbe-campus.mjs';

type Lay = typeof SIR;
export let CAMPUS: 'siruseri' | 'coimbatore' = 'siruseri';
export let BUILDINGS: Lay['BUILDINGS'] = SIR.BUILDINGS;
export let building: Lay['building'] = SIR.building;
export let ROADS: Lay['ROADS'] = SIR.ROADS;
export let LOTS: Lay['LOTS'] = SIR.LOTS as any;
export let FEATURES: Lay['FEATURES'] = SIR.FEATURES as any;
export let PLACES: { name: string; x: number; y: number; kind: string }[] = [];
export let OCC: string | null = null;
export const FLOOR_H = SIR.FLOOR_H;
/** world units across the map: 560 for Siruseri's 1.6 km, 2100 for Coimbatore's 6 km (same metres per unit) */
export let WORLD_S = 560;
/** metres across the map */
export let METRES = 1600;
export const FINAL_ID = () => (CAMPUS === 'coimbatore' ? 'cbt_d5' : 'tr14');

export function setLayout(c?: string | null) {
  const cbe = c === 'coimbatore';
  CAMPUS = cbe ? 'coimbatore' : 'siruseri';
  const L: any = cbe ? CBE : SIR;
  BUILDINGS = L.BUILDINGS; building = L.building; ROADS = L.ROADS; LOTS = L.LOTS; FEATURES = L.FEATURES;
  PLACES = cbe ? (CBE as any).PLACES : []; OCC = cbe ? (CBE as any).OCC : null;
  WORLD_S = cbe ? 2100 : 560; METRES = cbe ? 6000 : 1600;
}
