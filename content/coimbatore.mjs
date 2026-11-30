// Operation Coimbatore — the second campus. A 56 km square around India Land Tech Park (Saravanampatti),
// built from OpenStreetMap (see geo/). Every mission node sits on a coordinate taken from OpenStreetMap
// (object id in the comment); `approx: true` marks the few placements that are artistic, not surveyed.
//
// Game coordinates are normalised 0..1 like Siruseri (x east, y south): u = 0.5 + east_m / 56000.
// Gameplay speeds, ranges and timings are the same normalised numbers as Siruseri, so events feel the same;
// on this map a squad crosses 56 km in the time it crosses the Siruseri campus (virtual travel).

export const CAMPUS = 'coimbatore';
export const SIZE_M = 56000;
export const CENTRE = { lat: 11.10309, lon: 76.98776 }; // OSM way 171990123 "KGISL India Land" (CHIL SEZ campus)
const M_LAT = 110574.0;
const M_LON = 111320.0 * Math.cos((CENTRE.lat * Math.PI) / 180);
export const toUV = (lat, lon) => [
  Math.round((0.5 + ((lon - CENTRE.lon) * M_LON) / SIZE_M) * 1e5) / 1e5,
  Math.round((0.5 - ((lat - CENTRE.lat) * M_LAT) / SIZE_M) * 1e5) / 1e5,
];
export const km = (a, b) => (Math.hypot(a[0] - b[0], a[1] - b[1]) * SIZE_M) / 1000;

// The final destination. Tower D is not tagged in OpenStreetMap: it is placed on an unnamed large footprint
// inside the campus polygon (OSM way 236700279) — an artistic approximation, not a survey.
export const TOWER_D = { lat: 11.10253, lon: 76.98787, approx: true };

// Zone radii (normalised): 50 km (whole map) → 15 km → 7 km → 2.5 km → 1.1 km (India Land) → 340 m (Tower D)
export const ZONE_RADII = [0.9, 0.27, 0.125, 0.045, 0.02, 0.006];

export const REGIONS = {
  north: 'Northern Frontier', west: 'Western Highlands', city: 'Central City',
  east: 'Eastern Corridor', south: 'Southern Waterfront', it: 'IT District',
};

// id, name, lat, lon, region, kind, risk, reward, tags, drop zone, loot, osm ref
const NODES = [
  // IT District — Saravanampatti / Keeranatham / India Land
  ['cb_tower_d', 'Tower D · India Land Tech Park', TOWER_D.lat, TOWER_D.lon, 'it', 'hub', 3, 'The finale', ['finale', 'office', 'glass'], false, ['shield'], 'w236700279 (approx)'],
  ['cb_iltp', 'India Land Tech Park Plaza', 11.10302, 76.9876, 'it', 'amenity', 2, 'Airdrops', ['office', 'public', 'airdrop'], false, ['medkit', 'shield'], 'w171990123'],
  ['cb_sdb1', 'SDB 1 Forecourt', 11.10223, 76.98571, 'it', 'building', 2, 'Weapons', ['office', 'learning'], false, ['smg', 'medkit'], 'w155614562'],
  ['cb_sdb2', 'SDB 2 Forecourt', 11.10494, 76.98476, 'it', 'building', 2, 'Intel', ['office', 'testing'], false, ['scanner', 'shield'], 'w335570066'],
  ['cb_sdb3', 'SDB 3 Forecourt', 11.10562, 76.98495, 'it', 'building', 2, 'Rare loot', ['office', 'glass'], false, ['sniper', 'shield'], 'w335570067'],
  ['cb_cafeteria', 'India Land Cafeteria Block', 11.1031, 76.98509, 'it', 'amenity', 1, 'Healing', ['food', 'coffee', 'social'], false, ['medkit'], 'w193099000'],
  ['cb_chil_road', 'CHIL SEZ Road Junction', 11.10178, 76.9825, 'it', 'gate', 2, 'Access codes', ['gate', 'access'], true, ['pistol', 'medkit'], 'w70214588'],
  ['cb_keeranatham', 'Keeranatham', 11.114151, 76.994265, 'it', 'hub', 1, 'Supplies', ['public', 'market'], true, ['medkit', 'pistol'], 'n1829464870'],
  ['cb_saravanampatti', 'Saravanampatti', 11.078332, 77.003821, 'it', 'hub', 2, 'Crowd intel', ['public', 'social', 'market'], true, ['smg', 'medkit'], 'n1450492159'],
  ['cb_kgisl_tech', 'KGISL Institute of Technology', 11.0849, 76.99818, 'it', 'building', 2, 'Learning loot', ['learning', 'testing'], true, ['scanner', 'smg'], 'w172004028'],
  ['cb_vedampatti', 'Chinna Vedampatti Lake', 11.07179, 76.97509, 'it', 'amenity', 1, 'Healing', ['observation', 'public'], true, ['medkit', 'beacon'], 'OSM water polygon'],
  ['cb_kalapatti', 'Kalapatti', 11.078768, 77.037042, 'it', 'hub', 2, 'Weapons', ['public', 'market'], true, ['smg', 'pistol'], 'n1482521365'],
  ['cb_kovilpalayam', 'Kovilpalayam', 11.137624, 77.036399, 'it', 'hub', 1, 'Supplies', ['public'], true, ['medkit', 'pistol'], 'n1444969254'],
  ['cb_prozone', 'Prozone Mall', 11.05574, 76.99344, 'it', 'amenity', 2, 'Coins', ['social', 'market', 'coffee'], true, ['medkit', 'beacon'], 'w134821406'],
  // Northern Frontier
  ['cb_thudiyalur', 'Thudiyalur', 11.080553, 76.94215, 'north', 'hub', 1, 'Supplies', ['public', 'market'], true, ['pistol', 'medkit'], 'n247429168'],
  ['cb_karamadai', 'Karamadai', 11.239318, 76.960077, 'north', 'hub', 1, 'Supplies', ['public'], true, ['pistol', 'shield'], 'n778230883'],
  ['cb_annur', 'Annur', 11.232971, 77.103523, 'north', 'hub', 1, 'Supplies', ['public'], true, ['pistol', 'medkit'], 'n778230836'],
  ['cb_mettupalayam', 'Mettupalayam Station', 11.305936, 76.935654, 'north', 'gate', 3, 'Rare intel', ['transmission', 'access'], true, ['sniper', 'beacon'], 'n249984401'],
  ['cb_kurumbapalayam', 'Kurumbapalayam', 11.11326, 77.028475, 'north', 'hub', 1, 'Supplies', ['public'], true, ['medkit'], 'n1444969255'],
  // Western Highlands
  ['cb_marudhamalai', 'Marudhamalai Foothills', 11.042849, 76.865105, 'west', 'sports', 3, 'Rare loot', ['observation', 'terrace'], true, ['sniper', 'beacon'], 'n13611074641'],
  ['cb_vadavalli', 'Vadavalli', 11.025339, 76.905125, 'west', 'hub', 1, 'Supplies', ['public', 'market'], true, ['pistol', 'medkit'], 'n3623167774'],
  ['cb_thondamuthur', 'Thondamuthur', 10.991547, 76.842867, 'west', 'hub', 2, 'Weapons', ['public'], true, ['smg', 'shield'], 'n11358843345'],
  ['cb_anaikatti', 'Anaikatti Ghat', 11.116125, 76.748041, 'west', 'gate', 3, 'Rare intel', ['transmission', 'observation'], true, ['sniper', 'jammer'], 'n245589432'],
  ['cb_perur', 'Perur Lake', 10.96989, 76.92703, 'west', 'amenity', 2, 'Healing', ['observation', 'public'], true, ['medkit', 'shield'], 'OSM water polygon'],
  // Central City
  ['cb_gandhipuram', 'Gandhipuram Flyover', 11.018271, 76.967774, 'city', 'hub', 3, 'Crowd intel', ['public', 'social', 'transmission'], true, ['smg', 'jammer'], 'n295998158'],
  ['cb_rspuram', 'RS Puram', 11.008018, 76.950166, 'city', 'hub', 2, 'Coins', ['market', 'social'], true, ['medkit', 'smg'], 'n330081172'],
  ['cb_brookefields', 'Brookefields Mall', 11.008874, 76.959396, 'city', 'amenity', 2, 'Coins', ['social', 'market', 'coffee'], true, ['medkit', 'beacon'], 'n5724054575'],
  ['cb_ganapathy', 'Ganapathy', 11.038325, 76.978072, 'city', 'hub', 1, 'Supplies', ['public', 'market'], true, ['pistol', 'medkit'], 'n802528038'],
  ['cb_peelamedu', 'Peelamedu', 11.027783, 76.998616, 'city', 'hub', 2, 'Learning loot', ['learning', 'public'], true, ['scanner', 'smg'], 'n368190944'],
  ['cb_saibaba', 'Saibaba Colony', 11.024334, 76.944788, 'city', 'hub', 1, 'Supplies', ['public'], true, ['medkit'], 'n4961511852'],
  ['cb_townhall', 'Town Hall', 10.996772, 76.955617, 'city', 'hub', 2, 'Intel', ['public', 'boardroom'], true, ['scanner', 'jammer'], 'n803691377'],
  // Southern Waterfront
  ['cb_ukkadam', 'Ukkadam Lake', 10.98254, 76.95418, 'south', 'amenity', 2, 'Airdrops', ['airdrop', 'public', 'observation'], true, ['beacon', 'sniper'], 'OSM water polygon'],
  ['cb_valankulam', 'Valankulam Lake', 10.99455, 76.97985, 'south', 'amenity', 2, 'Healing', ['public', 'observation'], true, ['medkit', 'shield'], 'OSM water polygon "Valaan Kulam"'],
  ['cb_junction', 'Coimbatore Junction', 10.99668, 76.96699, 'south', 'gate', 3, 'Transmissions', ['transmission', 'access', 'public'], true, ['jammer', 'smg'], 'r15903695 (exterior only)'],
  ['cb_kumaraswamy', 'Kumaraswamy Lake', 11.00359, 76.94394, 'south', 'amenity', 1, 'Healing', ['observation'], true, ['medkit'], 'OSM water polygon'],
  ['cb_podanur', 'Podanur', 10.958561, 76.988307, 'south', 'hub', 1, 'Supplies', ['public'], true, ['pistol', 'medkit'], 'n319536922'],
  ['cb_kovaipudur', 'Kovaipudur', 10.945415, 76.93926, 'south', 'hub', 1, 'Supplies', ['public'], true, ['pistol', 'shield'], 'n294521048'],
  ['cb_nehru_park', 'Nehru Park', 10.99755, 76.98562, 'south', 'sports', 1, 'Sports loot', ['sports', 'public'], true, ['smg', 'medkit'], 'OSM park polygon'],
  // Eastern Corridor
  ['cb_airport', 'Coimbatore International Airport', 11.0307, 77.03944, 'east', 'start', 0, 'Drop staging', ['start'], false, [], 'w28927870 (exterior only)'],
  ['cb_tidel', 'TIDEL Park Coimbatore', 11.03187, 77.01907, 'east', 'building', 2, 'Intel', ['office', 'testing', 'glass'], true, ['scanner', 'sniper'], 'w1125133455'],
  ['cb_codissia', 'CODISSIA Trade Fair Complex', 11.0426, 77.02664, 'east', 'amenity', 2, 'Airdrops', ['airdrop', 'public', 'market'], true, ['beacon', 'smg'], 'OSM landuse polygon'],
  ['cb_funmall', 'Fun Republic Mall', 11.02437, 77.01067, 'east', 'amenity', 2, 'Coins', ['social', 'market', 'coffee'], true, ['medkit', 'beacon'], 'w264275807'],
  ['cb_singanallur', 'Singanallur Lake', 10.99155, 77.02202, 'east', 'amenity', 2, 'Healing', ['observation', 'public'], true, ['medkit', 'shield'], 'OSM water polygon'],
  ['cb_ondipudur', 'Ondipudur', 11.003969, 77.049305, 'east', 'hub', 1, 'Supplies', ['public'], true, ['pistol'], 'n354833966'],
  ['cb_neelambur', 'Neelambur', 11.06443, 77.086131, 'east', 'hub', 2, 'Weapons', ['public', 'transmission'], true, ['smg', 'shield'], 'n11739594374'],
  ['cb_sulur', 'Sulur Lake', 11.02811, 77.11489, 'east', 'amenity', 2, 'Rare loot', ['observation', 'airdrop'], true, ['sniper', 'beacon'], 'OSM water polygon'],
];

const tower = toUV(TOWER_D.lat, TOWER_D.lon);
const collapseAt = (uv) => {
  const d = Math.hypot(uv[0] - tower[0], uv[1] - tower[1]);
  return d > ZONE_RADII[1] ? 1 : d > ZONE_RADII[2] ? 2 : d > ZONE_RADII[3] ? 3 : d > ZONE_RADII[4] ? 4 : 5;
};

// id, name, building, floor, x, y, kind, collapse, risk, reward, tags, drop, loot, level  (same shape as content/map.mjs)
export const LOCATIONS = NODES.map(([id, name, lat, lon, region, kind, risk, reward, tags, drop, loot]) => {
  const uv = toUV(lat, lon);
  return [id, name, null, null, uv[0], uv[1], kind, id === 'cb_tower_d' ? 99 : kind === 'start' ? 0 : collapseAt(uv), risk, reward,
    [...tags, 'coimbatore', `region_${region}`], drop, loot, 0];
});
export const NODE_INFO = NODES.map(([id, name, lat, lon, region, , , , , , , osm]) => ({ id, name, lat, lon, region, osm, uv: toUV(lat, lon) }));

// Roads between nodes: each node links to its 3 nearest neighbours (travel seconds like Siruseri: distance / 0.016)
export const EDGES = (() => {
  const out = new Map();
  const ground = LOCATIONS.filter((l) => l[6] !== 'start');
  const d = (a, b) => Math.hypot(a[4] - b[4], a[5] - b[5]);
  const add = (a, b) => {
    const k = a[0] < b[0] ? `${a[0]}|${b[0]}` : `${b[0]}|${a[0]}`;
    if (!out.has(k)) out.set(k, [a[0] < b[0] ? a[0] : b[0], a[0] < b[0] ? b[0] : a[0], Math.max(4, Math.round(d(a, b) / 0.016))]);
  };
  for (const l of ground) ground.filter((o) => o !== l).sort((p, q) => d(l, p) - d(l, q)).slice(0, 3).forEach((o) => add(l, o));
  const air = LOCATIONS.find((l) => l[0] === 'cb_airport');
  add(air, LOCATIONS.find((l) => l[0] === 'cb_codissia'));
  return [...out.values()];
})();

// Game roles of the special Siruseri ids on this campus (see _campus_id in migration 1000)
export const ID_MAP = { tr14: 'cb_tower_d', gate_1: 'cb_airport', hx_lobby: 'cb_iltp', hexavarsity: 'cb_tower_d_bldg', sipcot: 'cb_airport' };

// Landmarks the 3D world draws as recognisable silhouettes (exterior only)
export const LANDMARKS = [
  { id: 'iltp', kind: 'itpark', name: 'India Land Tech Park', lat: 11.10302, lon: 76.9876 },
  { id: 'tower_d', kind: 'tower_d', name: 'Tower D', lat: TOWER_D.lat, lon: TOWER_D.lon, approx: true },
  { id: 'airport', kind: 'airport', name: 'Coimbatore International Airport', lat: 11.0307, lon: 77.03944 },
  { id: 'junction', kind: 'station', name: 'Coimbatore Junction', lat: 10.99668, lon: 76.96699 },
  { id: 'brookefields', kind: 'mall', name: 'Brookefields Mall', lat: 11.008874, lon: 76.959396 },
  { id: 'prozone', kind: 'mall', name: 'Prozone Mall', lat: 11.05574, lon: 76.99344 },
  { id: 'funmall', kind: 'mall', name: 'Fun Republic Mall', lat: 11.02437, lon: 77.01067 },
  { id: 'tidel', kind: 'itpark', name: 'TIDEL Park', lat: 11.03187, lon: 77.01907 },
  { id: 'codissia', kind: 'expo', name: 'CODISSIA', lat: 11.0426, lon: 77.02664 },
  { id: 'marudhamalai', kind: 'temple', name: 'Marudhamalai Temple', lat: 11.04619, lon: 76.85258 },
  { id: 'gandhipuram', kind: 'flyover', name: 'Gandhipuram Flyover', lat: 11.018271, lon: 76.967774 },
].map((l) => ({ ...l, uv: toUV(l.lat, l.lon) }));
