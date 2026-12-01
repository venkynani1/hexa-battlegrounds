// The two operations: names, route and finale labels the screens use. Nothing shown at a Coimbatore event
// may name a Chennai or Siruseri place: every screen takes its place words from here (or from the map data).
import { WORDS, wordRx } from '../../content/cbe-campus.mjs';

export type CampusId = 'siruseri' | 'coimbatore';
type Ops = {
  op: string; place: string; short: string; code: string; city: string; cruise: string; approach: string; champions: string;
  /** the finale room / its building */ final: string; finalShort: string; finalBuilding: string;
  /** where the flight starts */ airport: string; airportCode: string; airportCity: string; climb: string; route: string;
  /** where squads gather before the drop / walk in */ start: string; gate: string;
  /** shop names (supply market / intel market) */ market: string; cafe: string;
};
export const OPS: Record<CampusId, Ops> = {
  siruseri: { op: 'Operation Siruseri', place: 'Hexaware Siruseri', short: 'Siruseri', code: 'HEX', city: 'Chennai', cruise: 'Cruising along OMR', approach: 'Approaching Hexaware Siruseri', champions: 'Champions of Operation Siruseri!',
    final: 'Training Room 14', finalShort: 'TR14', finalBuilding: 'Hexavarsity',
    airport: 'Chennai International Airport', airportCode: 'MAA', airportCity: 'Chennai', climb: 'Climbing out of Chennai', route: 'OMR · IT corridor',
    start: 'SIPCOT', gate: 'Gate 1', market: 'Hexadine supply market', cafe: 'Hexacafe intel market' },
  coimbatore: { op: 'Operation Coimbatore', place: 'India Land Tech Park · Tower D', short: 'Coimbatore', code: 'ILT', city: 'Coimbatore', cruise: 'Cruising over Avinashi Road', approach: 'Approaching India Land Tech Park · Saravanampatti', champions: 'Champions of Operation Coimbatore!',
    final: 'Tower D · Floor 5', finalShort: 'Floor 5', finalBuilding: 'Tower D',
    airport: 'Coimbatore International Airport', airportCode: 'CJB', airportCity: 'Coimbatore', climb: 'Climbing out of Peelamedu', route: 'Avinashi Road · Sathy Road',
    start: 'Saravanampatti', gate: 'Sathy Road Gate', market: 'Ukkadam supply market', cafe: 'Saibaba Colony intel market' },
};
export const opsOf = (c?: string | null) => OPS[(c === 'coimbatore' ? 'coimbatore' : 'siruseri') as CampusId];
/** a distance in normalised map units as people read it: "350 m" (both maps are drawn as 1.6 km) */
export function fmtDist(d: number, _campus?: string | null) {
  const m = d * 1600;
  return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`;
}

// Siruseri words in shared client texts → Coimbatore words (the same table the database uses, longest first)
let rx: [RegExp, string][] | null = null;
/** the text as a player of this campus should read it (Siruseri: unchanged) */
export function cw(text: string, campus?: string | null): string {
  if (campus !== 'coimbatore' || !text) return text;
  if (!rx) rx = (WORDS as [string, string][]).map(([from, to]) => [new RegExp(`(^|[^A-Za-z0-9])${wordRx(from)}(?![A-Za-z0-9])`, 'g'), to]);
  let out = text;
  for (const [r, to] of rx) out = out.replace(r, (_m, pre) => pre + to);
  return out;
}
