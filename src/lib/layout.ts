// The campus layout the screens draw. Operation Coimbatore is the Siruseri layout with Coimbatore names
// (content/cbe-campus.mjs derives everything from content/campus.mjs), so the geometry and the world size are
// the same for both; only ids (prefix cbt_) and names differ. Live bindings: call setLayout(campus) once the
// map is known and every importer sees the chosen layout.
import * as SIR from '../../content/campus.mjs';
import * as CBE from '../../content/cbe-campus.mjs';

type Lay = typeof SIR;
export let CAMPUS: 'siruseri' | 'coimbatore' = 'siruseri';
export let BUILDINGS: Lay['BUILDINGS'] = SIR.BUILDINGS;
export let building: Lay['building'] = SIR.building;
export const ROADS = SIR.ROADS;
export let LOTS: Lay['LOTS'] = SIR.LOTS;
export const FEATURES = SIR.FEATURES;
export const FLOOR_H = SIR.FLOOR_H;
/** world units across the map (both campuses) */
export const WORLD_S = 560;
/** metres across the map (both campuses are drawn as 1.6 km) */
export const METRES = 1600;
/** the finale room: Training Room 14 (Siruseri) or Tower D · Floor 5 (Coimbatore) */
export const FINAL_ID = () => (CAMPUS === 'coimbatore' ? CBE.FINAL_ID : 'tr14');
/** the building the finale room is in */
export const FINAL_BUILDING = () => (CAMPUS === 'coimbatore' ? CBE.FINAL_BUILDING : 'hexavarsity');
/** a place or building id as Siruseri knows it ("cbt_fountain" → "fountain"): for styling by role, never for display */
export const baseId = (id?: string | null) => (id && id.startsWith(CBE.PREFIX) ? id.slice(CBE.PREFIX.length) : id || '');
/** short map labels of the Coimbatore places and buildings, by id */
export const CBE_SHORT: Record<string, string> = CBE.SHORT;
export const CBE_BUILDING_SHORT: Record<string, string> = CBE.BUILDING_SHORT;

export function setLayout(c?: string | null) {
  const cbe = c === 'coimbatore';
  CAMPUS = cbe ? 'coimbatore' : 'siruseri';
  const L: any = cbe ? CBE : SIR;
  BUILDINGS = L.BUILDINGS; building = L.building; LOTS = L.LOTS;
}
