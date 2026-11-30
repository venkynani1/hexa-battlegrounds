// Operation Coimbatore — campus edition. A Siruseri-style map of the 6 km square around India Land Tech Park
// (Saravanampatti, Coimbatore), generated from OpenStreetMap by geo/build_campus.py (content/cbe-layout.mjs).
// Same shape as content/campus.mjs + content/map.mjs: walk-in buildings with floors, roads, parking, features,
// places, links. Walk-in buildings are their real OSM footprints enlarged so rooms fit; Tower D's spot is approximate.
import L from './cbe-layout.mjs';

export const CAMPUS = 'coimbatore';
export const SIZE_KM = L.size_km;                 // 6 km across (Siruseri is drawn as 1.6 km)
export const FLOOR_H = 4.2;
export const BUILDINGS = L.BUILDINGS;             // id, name, x0, y0, x1, y1, floors, style
export const ROADS = L.ROADS;
export const LOTS = L.LOTS;
export const FEATURES = L.FEATURES;
export const PLACES = L.PLACES;
export const OCC = L.occ;          // base64 256×256 occupancy: scenery buildings and streets

export const building = (id) => {
  const b = BUILDINGS.find((x) => x[0] === id);
  if (!b) return null;
  const [bid, name, x0, y0, x1, y1, floors, style] = b;
  const w = x1 - x0; const d = y1 - y0; const corridor = y0 + d * 0.5;
  return { id: bid, name, x0, y0, x1, y1, w, d, floors, style, corridor,
    stairs: [x1 - w * 0.1, corridor], door: [x0 + w / 2, y1 + 0.004],
    // slot 0: the lobby / west room, slot 1: the main room in the middle of the floor
    slots: [[x0 + w * 0.15, corridor], [x0 + w * 0.5, corridor]] };
};

const r4 = (v) => Math.round(v * 10000) / 10000;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const km = (x, y) => [r4(0.5 + x / SIZE_KM), r4(0.5 + y / SIZE_KM)];   // km east / south of the map centre → 0..1

// Rooms: id, name, building, level, slot, kind, risk, reward, tags, drop, loot
const ROOMS = [
  ['cbt_d_lobby', 'Tower D Lobby', 'tower_d', 0, 0, 'building', 1, 'Mixed', ['office', 'glass'], true, ['pistol', 'medkit']],
  ['cbt_d1', 'Tower D · Level 1 Dev Floor', 'tower_d', 1, 1, 'room', 2, 'Weapons', ['office'], false, ['smg', 'medkit']],
  ['cbt_d2', 'Tower D · Level 2 QA Lab', 'tower_d', 2, 1, 'room', 2, 'Transmissions', ['testing', 'stg'], false, ['scanner', 'smg']],
  ['cbt_d3', 'Tower D · Level 3 Cloud Ops', 'tower_d', 3, 1, 'room', 2, 'Weapons', ['office', 'testing'], false, ['smg', 'shield']],
  ['cbt_d4', 'Tower D · Level 4 Training Rooms', 'tower_d', 4, 1, 'room', 2, 'Learning loot', ['learning'], false, ['shield', 'medkit']],
  ['cbt_d5', 'Tower D · 5th Floor — Hexaware Arena', 'tower_d', 5, 1, 'room', 3, 'The finale', ['finale', 'office'], false, ['shield']],
  ['cbt_d6', 'Tower D Rooftop', 'tower_d', 6, 1, 'room', 3, 'Rare loot', ['terrace', 'observation'], false, ['sniper', 'beacon']],
  ['cbt_s1_lobby', 'SDB 1 Lobby', 'sdb1', 0, 0, 'building', 1, 'Mixed', ['office'], true, ['pistol', 'medkit']],
  ['cbt_s1_2', 'SDB 1 · Level 2 Delivery Bay', 'sdb1', 2, 1, 'room', 2, 'Coins', ['office', 'hr'], false, ['medkit']],
  ['cbt_s1_4', 'SDB 1 · Level 4 War Room', 'sdb1', 4, 1, 'room', 3, 'Intel', ['boardroom', 'stg'], false, ['scanner', 'sniper']],
  ['cbt_s3_lobby', 'SDB 2 & 3 Lobby', 'sdb3', 0, 0, 'building', 1, 'Mixed', ['office'], true, ['pistol', 'medkit']],
  ['cbt_s3_1', 'SDB 2 & 3 · Level 1 Dev Bay', 'sdb3', 1, 1, 'room', 2, 'Weapons', ['office'], false, ['smg']],
  ['cbt_s3_3', 'SDB 2 & 3 · Level 3 Server Room', 'sdb3', 3, 1, 'room', 3, 'High-value loot', ['testing'], false, ['jammer', 'shield']],
  ['cbt_s3_4', 'SDB 2 & 3 · Level 4 Glass Lounge', 'sdb3', 4, 1, 'room', 2, 'Rare loot', ['glass', 'observation'], false, ['sniper', 'shield']],
  ['cbt_cafe', 'India Land Cafeteria', 'cafeteria', 0, 0, 'amenity', 1, 'Healing', ['food', 'healing', 'social'], true, ['medkit', 'medkit']],
  ['cbt_cafe_1', 'Cafeteria Upper Deck', 'cafeteria', 1, 1, 'room', 1, 'Intel market', ['social', 'coffee'], false, ['scanner', 'jammer']],
  ['cbt_bosch', 'Bosch Central Canteen', 'bosch_canteen', 0, 0, 'amenity', 1, 'Market', ['market', 'food'], true, ['medkit', 'shield']],
  ['cbt_bosch_1', 'Bosch Canteen Terrace', 'bosch_canteen', 1, 1, 'room', 2, 'Rare loot', ['terrace'], false, ['sniper']],
  ['cbt_kct_lobby', 'KCT Tech Park Lobby', 'kct_tp', 0, 0, 'building', 1, 'Learning loot', ['learning'], true, ['medkit', 'shield']],
  ['cbt_kct_2', 'KCT Tech Park · Level 2 Labs', 'kct_tp', 2, 1, 'room', 2, 'Weapons', ['learning', 'testing'], false, ['smg', 'medkit']],
  ['cbt_kct_3', 'KCT Tech Park · Level 3 Incubator', 'kct_tp', 3, 1, 'room', 2, 'Intel', ['boardroom'], false, ['scanner']],
];

// Open-ground places (km east / south of the centre, from OpenStreetMap): id, name, [x, y], kind, risk, reward, tags, drop, loot
const plaza = FEATURES.find((f) => f.kind === 'fountain');
const OUTDOOR = [
  ['cbt_start', 'Sathy Road Drop Point', [0.6, 3.35], 'start', 0, 'Shuttle boarding', ['start'], false, []],
  ['cbt_gate', 'CHIL SEZ Road Gate', [-1.2, -0.92], 'gate', 1, 'Access codes', ['gate', 'access'], false, ['medkit', 'pistol']],
  ['cbt_plaza', 'India Land Fountain Plaza', null, 'amenity', 3, 'Airdrops', ['airdrop', 'public'], true, ['beacon', 'sniper']],
  ['cbt_ginger', 'Ginger Café Junction', [0.24, -0.92], 'hub', 1, 'Coins', ['coffee', 'social'], true, ['medkit']],
  ['cbt_saibaba', 'Shirdi Sai Baba Temple', [0.04, -0.57], 'hub', 1, 'Healing', ['healing', 'public'], true, ['medkit']],
  ['cbt_keeranatham', 'Keeranatham', [0.08, -2.28], 'hub', 2, 'Supplies', ['public', 'market'], true, ['pistol', 'medkit']],
  ['cbt_idigarai', 'Idigarai', [-2.74, -2.79], 'gate', 3, 'Rare intel', ['gate', 'transmission'], true, ['sniper', 'jammer']],
  ['cbt_adithya', 'Adithya International School', [-2.58, -2.11], 'hub', 1, 'Learning loot', ['learning'], true, ['scanner']],
  ['cbt_srec', 'SREC Stadium', [-2.75, -0.96], 'sports', 2, 'Sports loot', ['sports'], true, ['sniper', 'pistol']],
  ['cbt_cps', 'Coimbatore Public School', [-2.52, 0.17], 'hub', 1, 'Learning loot', ['learning', 'public'], true, ['medkit']],
  ['cbt_sns', 'SNS Institutions', [-2.75, 1.05], 'hub', 2, 'Learning loot', ['learning', 'testing'], true, ['smg', 'scanner']],
  ['cbt_vedampatti', 'Chinna Vedampatti Lake', [-2.02, 2.43], 'amenity', 2, 'Healing', ['healing', 'observation'], true, ['medkit', 'beacon']],
  ['cbt_rose', 'Rose Blocks Tennis Court', [-1.5, 2.17], 'sports', 2, 'Sports loot', ['sports'], true, ['smg', 'medkit']],
  ['cbt_kaumaram', 'Kaumaram School', [-0.55, 2.95], 'hub', 1, 'Supplies', ['public'], true, ['pistol']],
  ['cbt_kct', 'Kumaraguru College Gate', [-0.62, 2.05], 'gate', 2, 'Access codes', ['gate', 'learning'], true, ['scanner', 'smg']],
  ['cbt_petrol', 'IOC Petrol Pump', [0.04, 1.45], 'amenity', 2, 'Supplies', ['public', 'market'], true, ['medkit', 'shield']],
  ['cbt_kgisl_it', 'KGISL Institute of Technology', [0.52, 0.95], 'hub', 2, 'Learning loot', ['learning', 'testing'], true, ['scanner', 'smg']],
  ['cbt_dell', 'DELL · KGISL Campus', [0.62, 1.2], 'hub', 2, 'Weapons', ['office', 'testing'], true, ['smg', 'shield']],
  ['cbt_sahara', 'Sahara City Homes', [0.99, 0.53], 'hub', 1, 'Supplies', ['public'], true, ['medkit']],
  ['cbt_saravanampatti', 'Saravanampatti Junction', [1.13, 1.68], 'hub', 3, 'Crowd intel', ['public', 'social', 'market'], true, ['smg', 'jammer']],
  ['cbt_perumal', 'Karivaradharaja Perumal Temple', [0.92, 2.12], 'hub', 1, 'Healing', ['healing', 'public'], true, ['medkit']],
  ['cbt_orchids', 'Orchids International School', [1.91, 2.79], 'hub', 1, 'Learning loot', ['learning'], true, ['scanner']],
  ['cbt_rj', 'RJ Matriculation School', [2.69, 2.6], 'hub', 1, 'Supplies', ['public'], true, ['pistol']],
  ['cbt_villangkurichi', 'Villangkurichi', [2.56, 1.95], 'gate', 3, 'Rare intel', ['gate', 'transmission'], true, ['beacon', 'sniper']],
  ['cbt_vimal', 'Vimal Jothi Hospital', [1.62, 0.48], 'amenity', 1, 'Healing', ['helpdesk', 'healing'], true, ['medkit', 'medkit']],
  ['cbt_karattumedu', 'Karattumedu Temple', [1.86, -0.04], 'hub', 1, 'Supplies', ['public'], true, ['shield']],
  ['cbt_agasthya', 'Agasthya Public School', [2.1, -0.6], 'hub', 1, 'Learning loot', ['learning'], true, ['scanner']],
  ['cbt_fourseasons', 'Sathy Road · Four Seasons', [2.38, -0.24], 'gate', 2, 'Access codes', ['gate', 'access', 'food'], true, ['medkit', 'smg']],
  // more ground to fight over (real OpenStreetMap names around the campus)
  ['cbt_keeranatham_rd', 'Keeranatham Road Junction', [1.27, -1.47], 'hub', 2, 'Supplies', ['public', 'market'], true, ['smg', 'medkit']],
  ['cbt_55ft', '55 Feet Road', [1.79, -2.18], 'gate', 3, 'Rare intel', ['gate', 'transmission'], true, ['sniper', 'shield']],
  ['cbt_athipalayam', 'Athipalayam Road Checkpoint', [-1.3, -2.0], 'gate', 2, 'Access codes', ['gate', 'access'], true, ['pistol', 'scanner']],
  ['cbt_idikaray_rd', 'Idikaray Road Bend', [-1.98, 0.0], 'hub', 2, 'Weapons', ['public'], true, ['smg', 'shield']],
  ['cbt_bpcl', 'Bharat Petroleum Pump', [-1.12, 1.13], 'amenity', 2, 'Supplies', ['public', 'market'], true, ['medkit', 'shield']],
  ['cbt_kvb', 'Karur Vysya Bank', [-0.78, 1.69], 'hub', 3, 'Coins', ['market', 'vault'], true, ['jammer', 'smg']],
  ['cbt_ganesh', 'Ganesh Temple', [-0.38, 1.42], 'hub', 1, 'Healing', ['healing', 'public'], true, ['medkit']],
  ['cbt_marutham', 'Marutham Nagar', [0.28, 2.08], 'hub', 1, 'Supplies', ['public'], true, ['pistol', 'medkit']],
  ['cbt_harini', 'Harini Shravan Hospital', [0.77, 2.56], 'amenity', 1, 'Healing', ['helpdesk', 'healing'], true, ['medkit', 'medkit']],
  ['cbt_aryaas', 'Hotel Aryaas', [0.96, 2.82], 'hub', 1, 'Coins', ['food', 'social'], true, ['shield']],
];

const BLDG = (id) => building(id);
const TR = (() => { const r = ROOMS.find((x) => x[0] === 'cbt_d5'); return BLDG(r[2]).slots[r[4]]; })();
// zone collapse: far from the 5th-floor arena collapses first (same rings as Siruseri)
const collapseAt = (x, y) => { const d = dist([x, y], TR); return d > 0.5 ? 1 : d > 0.36 ? 2 : d > 0.24 ? 3 : d > 0.14 ? 4 : 5; };

// id, name, building, floor, x, y, kind, collapse, risk, reward, tags, drop, loot, level
export const LOCATIONS = [];
for (const [id, name, xy, kind, risk, reward, tags, drop, loot] of OUTDOOR) {
  const [x, y] = xy ? km(...xy) : [r4(plaza.x), r4(plaza.y + 0.006)];
  LOCATIONS.push([id, name, null, null, x, y, kind, kind === 'start' ? 0 : collapseAt(x, y), risk, reward, [...tags, 'coimbatore'], drop, loot, 0]);
}
for (const lot of LOTS) {
  const x = r4((lot.x0 + lot.x1) / 2); const y = r4((lot.y0 + lot.y1) / 2);
  if (LOCATIONS.some((l) => dist([l[4], l[5]], [x, y]) < 0.02)) continue;
  LOCATIONS.push([`cbt_${lot.id}`, lot.name || 'Parking Yard', null, null, x, y, 'parking', collapseAt(x, y), 1, 'Supplies', ['parking', 'access', 'coimbatore'], true, ['extract', 'medkit'], 0]);
}
for (const [id, name, bid, level, slot, kind, risk, reward, tags, drop, loot] of ROOMS) {
  const [x, y] = BLDG(bid).slots[slot];
  LOCATIONS.push([id, name, bid, level === 0 ? 'G' : String(level), r4(x), r4(y), kind, id === 'cbt_d5' ? 99 : collapseAt(x, y), risk, reward, [...tags, bid, 'coimbatore'], drop && level === 0, loot, level]);
}
for (const [bid, name, , , , , floors] of BUILDINGS) {
  if (floors < 2) continue;
  const b = BLDG(bid);
  LOCATIONS.push([`cbt_${bid}_stairs`, `${name} Stairwell`, bid, 'G', r4(b.stairs[0]), r4(b.stairs[1]), 'stairs', collapseAt(...b.stairs), 1, 'Stairs to every floor', ['stairs', bid, 'coimbatore'], false, [], 0]);
}
// outdoor places never sit inside a walk-in building; places on one floor keep 2 × loc_radius (0.006) apart
for (const l of LOCATIONS) if (!l[2]) for (const [bid, , x0, y0, x1, y1] of BUILDINGS)
  if (l[4] > x0 - 0.004 && l[4] < x1 + 0.004 && l[5] > y0 - 0.004 && l[5] < y1 + 0.004) l[5] = r4(y1 + 0.012);
for (const a of LOCATIONS) for (const b of LOCATIONS) {
  if (a === b || a[13] !== b[13] || (a[2] || '') !== (b[2] || '') || a[6] === 'start') continue;
  if (dist([a[4], a[5]], [b[4], b[5]]) < 0.0115) throw new Error(`${a[0]} overlaps ${b[0]}`);
}

export const EDGES = (() => {
  const out = new Map();
  const add = (a, b) => {
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (out.has(k)) return;
    const A = LOCATIONS.find((l) => l[0] === a); const B = LOCATIONS.find((l) => l[0] === b);
    out.set(k, [a < b ? a : b, a < b ? b : a, Math.max(4, Math.round(dist([A[4], A[5]], [B[4], B[5]]) / 0.016))]);
  };
  const ground = LOCATIONS.filter((l) => l[13] === 0 && l[6] !== 'start');
  for (const l of ground) ground.filter((o) => o !== l).sort((p, q) => dist([l[4], l[5]], [p[4], p[5]]) - dist([l[4], l[5]], [q[4], q[5]])).slice(0, 3).forEach((o) => add(l[0], o[0]));
  for (const l of LOCATIONS.filter((x) => x[13] > 0)) {
    LOCATIONS.filter((o) => o !== l && o[2] === l[2] && o[13] === l[13]).forEach((o) => add(l[0], o[0]));
    const below = LOCATIONS.filter((o) => o[2] === l[2] && o[13] < l[13]).sort((p, q) => q[13] - p[13]);
    if (below.length) add(l[0], below[0][0]);
    const st = LOCATIONS.find((o) => o[0] === `cbt_${l[2]}_stairs`);
    if (st && l[13] === 1) add(l[0], st[0]);
  }
  add('cbt_start', 'cbt_gate');
  return [...out.values()];
})();

export const ID_MAP = { tr14: 'cbt_d5', gate_1: 'cbt_gate', hx_lobby: 'cbt_d_lobby', hexavarsity: 'tower_d', sipcot: 'cbt_start' };
// Coimbatore events: the map is 3.75× wider than Siruseri's, so squads move a little slower and arrive closer
export const SETTINGS = { move_speed: 12, foot_speed: 8, glide_speed: 12, loc_radius: 6, red_radius: 40 };
