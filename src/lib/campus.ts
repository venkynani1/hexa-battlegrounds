// The two operations: names, route and finale labels the screens use.
export type CampusId = 'siruseri' | 'coimbatore';
export const OPS: Record<CampusId, { op: string; place: string; short: string; code: string; city: string; cruise: string; approach: string; final: string; champions: string }> = {
  siruseri: { op: 'Operation Siruseri', place: 'Hexaware Siruseri', short: 'Siruseri', code: 'HEX', city: 'Chennai', cruise: 'Cruising along OMR', approach: 'Approaching Hexaware Siruseri', final: 'Training Room 14', champions: 'Champions of Operation Siruseri!' },
  coimbatore: { op: 'Operation Coimbatore', place: 'India Land Tech Park · Tower D', short: 'Coimbatore', code: 'CJB', city: 'Coimbatore', cruise: 'Cruising west over Salem and Erode', approach: 'Approaching Coimbatore · Saravanampatti', final: 'Tower D · 5th floor', champions: 'Champions of Operation Coimbatore!' },
};
export const opsOf = (c?: string | null) => OPS[(c === 'coimbatore' ? 'coimbatore' : 'siruseri') as CampusId];
