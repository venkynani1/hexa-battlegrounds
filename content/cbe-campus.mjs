// Operation Coimbatore — the SAME map as Operation Siruseri with Coimbatore names.
// Nothing here has a coordinate of its own: every building, road, parking yard, feature, place and link is
// derived from content/campus.mjs + content/map.mjs through the rename tables below (one row per Siruseri id).
// Only three things differ from Siruseri:
//   • ids carry the prefix `cbt_` (ids are primary keys shared by both campuses in the database);
//   • names (real Coimbatore localities, roads, rivers and landmarks used as plain names);
//   • the finale building is Tower D with 6 storeys (G + 5): the finale room is on Floor 5 (Siruseri: level 3 of 4).
import * as SIR from './campus.mjs';
import { LOCATIONS as SIR_LOCATIONS, EDGES as SIR_EDGES } from './map.mjs';

export const CAMPUS = 'coimbatore';
export const PREFIX = 'cbt_';
export const FLOOR_H = SIR.FLOOR_H;
export const ROADS = SIR.ROADS;
export const FEATURES = SIR.FEATURES;
export const cid = (id) => (id === null || id === undefined ? id : PREFIX + id);

// ── buildings: Siruseri id → [Coimbatore name, short map label, storeys (only where they differ)] ──
export const BUILDING_NAMES = {
  hexavarsity: ['Tower D', 'Tower D', 6],
  phase2:      ['Perur Tower', 'Perur'],
  rtb:         ['Kurichi Block', 'Kurichi Block'],
  eb1:         ['Tower A', 'Tower A'],
  eb2:         ['Tower B', 'Tower B'],
  eb3:         ['Tower C', 'Tower C'],
  foodcourt:   ['Kovai Food Court', 'Food Court'],
  datacenter:  ['Noyyal Data Center', 'Data Center'],
  gym:         ['Race Course Fitness Center', 'Fitness'],
  security:    ['Kovai Security HQ', 'Security'],
};

// ── places: Siruseri id → [Coimbatore name, short map label, storey (only where it differs)] ──
export const PLACE_NAMES = {
  // open ground
  sipcot:        ['Saravanampatti Entrance', 'Saravanampatti'],
  gate_1:        ['Sathy Road Gate', 'Sathy Rd Gate'],
  gate_2:        ['Kalapatti Checkpoint', 'Kalapatti Gate'],
  gate_3:        ['Keeranatham Gate (Sealed Mystery Zone)', 'Keeranatham Gate'],
  gate_4:        ['Thudiyalur Gate (Dark Signal Zone)', 'Thudiyalur Gate'],
  fountain:      ['India Land Fountain Plaza', 'Fountain'],
  central_steps: ['VOC Park Steps', 'VOC Steps'],
  amphitheatre:  ['Podanur Amphitheatre', 'Amphitheatre'],
  cricket:       ['Peelamedu Cricket Ground', 'Cricket'],
  shuttle_court: ['Singanallur Shuttle Court', 'Shuttle Ct'],
  pickleball:    ['Vadavalli Pickleball Court', 'Pickleball'],
  helipad:       ['Sulur Helipad', 'Helipad'],
  solar:         ['Palladam Solar Farm', 'Solar Farm'],
  water_tower:   ['Siruvani Water Tower', 'Water Tower'],
  park_sw:       ['Avinashi Road Parking Yard', 'Avinashi Parking'],
  park_se:       ['Trichy Road Parking Yard', 'Trichy Parking'],
  park_dc:       ['Noyyal Data Center Parking', 'DC Parking'],
  bus_bay:       ['Gandhipuram Bus Bay', 'Bus Bay'],
  lotus_pond:    ['Valankulam Lake', 'Valankulam'],
  // Tower D (Siruseri: Hexavarsity) — the finale room moves up to Floor 5
  hx_lobby:      ['Tower D Lobby', 'Tower D'],
  hx_costa:      ['Kovai Filter Coffee', 'Filter Coffee'],
  hx_help:       ['Tower D Help Center', 'Help Center'],
  hx_tr1:        ['Bhavani Training Rooms', 'Bhavani TR'],
  hx_tr5:        ['Amaravathi Training Rooms', 'Amaravathi TR'],
  hx_pantry1:    ['Floor 1 Pantry', 'F1 Pantry'],
  hx_tr_wing2:   ['Aliyar Training Rooms', 'Aliyar TR'],
  hx_library:    ['Kovai Learning Library', 'Library'],
  hx_pantry2:    ['Floor 2 Pantry', 'F2 Pantry'],
  tr14:          ['Tower D · Floor 5 — Hexaware Arena', 'Floor 5 Arena', 5],
  hx_tr_wing3:   ['Nilgiri Training Rooms', 'Nilgiri TR'],
  hx_odc:        ['Tower D · Floor 4 Delivery Center', 'Delivery Center', 4],
  // Perur Tower (Siruseri: Phase 2 Tower)
  p2_lobby:      ['Perur Tower Lobby', 'Perur'],
  p2_cafe:       ['Perur Café', 'Perur Café'],
  p2_f1:         ['Perur Floor 1 · Dev Bay', 'Dev Bay'],
  p2_tr1:        ['Perur Training Room A', 'Perur TR A'],
  p2_floors:     ['Perur Floor 2 · QA Lab', 'QA Lab'],
  p2_tr2:        ['Perur Training Room B', 'Perur TR B'],
  p2_f3:         ['Perur Floor 3 · Design Studio', 'Design Studio'],
  p2_server:     ['Perur Server Room', 'Server Room'],
  p2_upper:      ['Perur Floor 4 · Leadership Suite', 'Leadership'],
  p2_sky:        ['Nilgiri Sky Lounge', 'Sky Lounge'],
  // Kurichi Block (Siruseri: Ratan Tata Building)
  rt_lobby:      ['Kurichi Block Lobby', 'Kurichi Block'],
  rt_cec:        ['Podanur Boardroom', 'Boardroom'],
  rt_floors:     ['Kurichi Floor 1 · Delivery', 'Delivery'],
  rt_tr:         ['Kurichi Training Room', 'Kurichi TR'],
  rt_f2:         ['Kurichi Floor 2 · Finance', 'Finance'],
  rt_war:        ['Kovai War Room', 'War Room'],
  rt_f3:         ['Kurichi Floor 3 · Cloud Ops', 'Cloud Ops'],
  rt_glass:      ['Marudhamalai Glass Deck', 'Glass Deck'],
  rt_exec:       ['Kurichi Executive Floor', 'Executive'],
  // Towers A, B, C (Siruseri: EB1, EB2, EB3)
  eb1_lobby:     ['Tower A Lobby', 'Tower A'],
  eb1_cafe:      ['Tower A Café', 'Tower A Café'],
  eb1_floors:    ['Tower A Floor 1 · Delivery', 'Tower A F1'],
  eb1_tr:        ['Tower A Training Room', 'Tower A TR'],
  eb1_lab:       ['Tower A Innovation Lab', 'Innovation Lab'],
  eb1_terrace:   ['Tower A Terrace Garden', 'Tower A Terrace'],
  eb2_lobby:     ['Tower B Lobby', 'Tower B'],
  eb2_stg:       ['Tower B STG Zone', 'STG Zone'],
  eb2_tr:        ['Tower B Training Room', 'Tower B TR'],
  eb2_floors:    ['Tower B Floor 2 · Team Bays', 'Team Bays'],
  eb2_terrace:   ['Tower B Terrace Garden', 'Tower B Terrace'],
  eb3_lobby:     ['Tower C Lobby', 'Tower C'],
  eb3_hr:        ['Tower C HR Zone', 'HR Zone'],
  eb3_floors:    ['Tower C Floor 1 · Team Bays', 'Tower C F1'],
  eb3_tr:        ['Tower C Training Room', 'Tower C TR'],
  eb3_quiet:     ['Tower C Quiet Room', 'Quiet Room'],
  eb3_terrace:   ['Tower C Terrace Garden', 'Tower C Terrace'],
  // single-storey buildings
  hexadine:      ['Ukkadam Market', 'Ukkadam Market'],
  hexaraunt:     ['RS Puram Diner', 'RS Puram Diner'],
  hexacafe:      ['Saibaba Colony Café', 'Saibaba Colony Café'],
  dc_hall:       ['Noyyal Data Hall', 'Data Center'],
  dc_noc:        ['Kovai Network Operations Center', 'NOC'],
  gym_floor:     ['Race Course Gym Floor', 'Gym'],
  gym_yoga:      ['Velliangiri Yoga Studio', 'Yoga'],
  sec_hq:        ['Kovai Security Control Room', 'Security'],
};

// Siruseri words that may appear in shared texts (stories, feed lines, challenge flavour) → Coimbatore words.
// The database applies these for Coimbatore events (campus_words, _cw()); longer phrases are replaced first.
// Every Siruseri place and building name above is added automatically (see WORDS).
export const EXTRA_WORDS = [
  ['Operation Siruseri', 'Operation Coimbatore'],
  ['Hexaware Siruseri', 'India Land Tech Park'],
  ['Siruseri', 'Coimbatore'],
  ['SIRUSERI', 'COIMBATORE'],
  ['SIPCOT IT Park', 'India Land Tech Park'],
  ['SIPCOT', 'Saravanampatti'],
  ['Old Mahabalipuram Road', 'Sathy Road'],
  ['OMR', 'Sathy Road'],
  ['Chennai International Airport', 'Coimbatore International Airport'],
  ['Chennai', 'Coimbatore'],
  ['CHENNAI', 'COIMBATORE'],
  ['Training Room 14', 'Tower D · Floor 5'],
  ['Room 14', 'Floor 5'],
  ['TR-14', 'Floor 5'],
  ['TR 14', 'Floor 5'],
  ['TR14', 'Floor 5'],
  ['HEXAVARSITY', 'TOWER D'],
  ['Hexavarsity', 'Tower D'],
  ['Ratan Tata', 'Kurichi Block'],
  ['RTB', 'Kurichi'],
  ['Phase 2 Tower', 'Perur Tower'],
  ['P2', 'Perur'],
  ['Hexadine', 'Ukkadam Market'],
  ['Hexaraunt', 'RS Puram Diner'],
  ['Hexacafe', 'Saibaba Colony Café'],
  ['Costa Coffee', 'Kovai Filter Coffee'],
  ['Costa', 'Kovai Filter Coffee'],
  ['EB1', 'Tower A'], ['EB2', 'Tower B'], ['EB3', 'Tower C'],
  ['EB 1', 'Tower A'], ['EB 2', 'Tower B'], ['EB 3', 'Tower C'],
  ['Gate 1', 'Sathy Road Gate'], ['Gate 2', 'Kalapatti Checkpoint'], ['Gate 3', 'Keeranatham Gate'], ['Gate 4', 'Thudiyalur Gate'],
];
// No Coimbatore name, and no text shown at a Coimbatore event, may match this (tests + the database use it).
// Postgres flavour: \m \M are word boundaries, matching is case-insensitive.
export const FORBIDDEN_SQL = '(siruseri|sipcot|\\mOMR\\M|mahabalipuram|chennai|hexavarsity|training room 14|\\mroom 14\\M|\\mTR[ -]?14\\M|ratan tata|\\mRTB\\M|\\mEB ?[123]\\M|phase 2 (tower|lobby|caf)|\\mP2\\M|hexadine|hexaraunt|hexacafe|\\mcosta\\M)';
export const FORBIDDEN = /(siruseri|sipcot|\bOMR\b|mahabalipuram|chennai|hexavarsity|training room 14|\broom 14\b|\bTR[ -]?14\b|ratan tata|\bRTB\b|\bEB ?[123]\b|phase 2 (tower|lobby|caf)|\bP2\b|hexadine|hexaraunt|hexacafe|\bcosta\b)/i;

// ── derived layout ────────────────────────────────────────────────────────
// id, name, x0, y0, x1, y1, floors, style
export const BUILDINGS = SIR.BUILDINGS.map(([id, , x0, y0, x1, y1, floors, style]) => {
  const n = BUILDING_NAMES[id];
  if (!n) throw new Error(`cbe-campus: no Coimbatore name for building ${id}`);
  return [cid(id), n[0], x0, y0, x1, y1, n[2] || floors, style];
});
export const LOTS = SIR.LOTS.map((l) => ({ ...l, id: cid(l.id) }));

export const building = (id) => {
  const b = BUILDINGS.find((x) => x[0] === id);
  if (!b) return null;
  const s = SIR.building(id.slice(PREFIX.length));   // geometry (stairs, door, room slots) is Siruseri's
  return { ...s, id: b[0], name: b[1], floors: b[6] };
};

// id, name, building, floor, x, y, kind, collapse, risk, reward, tags, drop, loot, level
export const LOCATIONS = SIR_LOCATIONS.map(([id, sirName, bid, floor, x, y, kind, collapse, risk, reward, tags, drop, loot, level]) => {
  const stairs = kind === 'stairs' && bid && id === `${bid}_stairs`;
  const n = stairs ? [`${BUILDING_NAMES[bid][0]} Stairwell`] : PLACE_NAMES[id];
  if (!n) throw new Error(`cbe-campus: no Coimbatore name for place ${id} (${sirName})`);
  const lv = n[2] ?? level;
  return [cid(id), n[0], cid(bid), bid ? (lv === 0 ? 'G' : String(lv)) : floor, x, y, kind, collapse, risk, reward, [...tags, 'coimbatore'], drop, loot, lv];
});
for (const k of Object.keys(PLACE_NAMES)) if (!SIR_LOCATIONS.some((l) => l[0] === k)) throw new Error(`cbe-campus: ${k} is not a Siruseri place`);
for (const k of Object.keys(BUILDING_NAMES)) if (!SIR.BUILDINGS.some((b) => b[0] === k)) throw new Error(`cbe-campus: ${k} is not a Siruseri building`);
for (const l of LOCATIONS) if (l[2] && l[13] >= building(l[2]).floors) throw new Error(`cbe-campus: ${l[0]} is above the roof`);
for (const [, name] of [...BUILDINGS, ...LOCATIONS]) if (FORBIDDEN.test(name)) throw new Error(`cbe-campus: "${name}" uses Siruseri vocabulary`);
{ const seen = new Set(); for (const [, name] of LOCATIONS) { if (seen.has(name)) throw new Error(`cbe-campus: duplicate name ${name}`); seen.add(name); } }

export const EDGES = SIR_EDGES.map(([a, b, s]) => { const A = cid(a); const B = cid(b); return A < B ? [A, B, s] : [B, A, s]; });

// The special ids the game rules use (campus_ids / _campus_id in the database)
export const ID_MAP = { tr14: cid('tr14'), gate_1: cid('gate_1'), hx_lobby: cid('hx_lobby'), hexavarsity: cid('hexavarsity'), sipcot: cid('sipcot') };
export const FINAL_ID = ID_MAP.tr14;
export const FINAL_BUILDING = ID_MAP.hexavarsity;

// short labels for the 2D maps, by Coimbatore id
export const SHORT = Object.fromEntries(Object.entries(PLACE_NAMES).map(([id, n]) => [cid(id), n[1]]));
export const BUILDING_SHORT = Object.fromEntries(Object.entries(BUILDING_NAMES).map(([id, n]) => [cid(id), n[1]]));

// Siruseri name → Coimbatore name, longest first (campus_words in the database)
export const WORDS = (() => {
  const out = new Map();
  for (const [from, to] of EXTRA_WORDS) out.set(from, to);
  const strip = (s) => s.replace(/\s*\(.*\)$/, '').replace(/ — .*$/, '');
  for (const l of SIR_LOCATIONS) { const n = PLACE_NAMES[l[0]]; if (n && !out.has(strip(l[1])) && strip(l[1]) !== strip(n[0])) out.set(strip(l[1]), strip(n[0])); }
  for (const b of SIR.BUILDINGS) { const n = BUILDING_NAMES[b[0]]; if (!out.has(b[1]) && b[1] !== n[0]) out.set(b[1], n[0]); }
  // generic words on their own are left alone (a "Data Center" or a "War Room" can be anywhere)
  for (const g of ['Data Center', 'Food Court', 'Fitness Center', 'Help Center', 'War Room', 'Yoga Studio', 'ODC', 'Helipad', 'Solar Farm', 'Water Tower', 'Cricket Ground', 'Shuttle Court', 'Pickleball Court', 'Security HQ', 'Executive Floor', 'Sky Lounge', 'Learning Library', 'Security Control Room', 'Network Operations Center', 'Data Center Hall', 'Data Center Parking', 'F1 Pantry', 'F2 Pantry']) out.delete(g);
  // longest first; of two spellings of one word the mixed-case one first (it is the one used for other capitals)
  const caps = (w) => (w === w.toUpperCase() ? 1 : 0);
  return [...out.entries()].sort((a, b) => b[0].length - a[0].length || caps(a[0]) - caps(b[0]) || (a[0] < b[0] ? -1 : 1));
})();

// One pattern for "this text names a Siruseri place": the forbidden vocabulary anywhere, or any Siruseri name as a whole word.
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\\-]/g, '\\$&');
const CORE = ['siruseri', 'sipcot', 'mahabalipuram', 'chennai', 'hexavarsity', 'ratan tata', 'hexadine', 'hexaraunt', 'hexacafe'];
/** Postgres (ARE, use with ~*) */
export const SIRUSERI_RX_SQL = `(${CORE.join('|')}|(?<![[:alnum:]])(${WORDS.map((w) => esc(w[0])).join('|')})(?![[:alnum:]]))`;
/** JavaScript */
export const SIRUSERI_RX = new RegExp(`(${CORE.join('|')}|(?:^|[^A-Za-z0-9])(${WORDS.map((w) => esc(w[0])).join('|')})(?![A-Za-z0-9]))`, 'i');
/** answers are stored without spaces or punctuation ("RATANTATA"): the same names squeezed, 5+ characters */
export const SIRUSERI_SQUEEZED = [...new Set([...CORE, ...WORDS.map((w) => w[0])].map((w) => w.toUpperCase().replace(/[^A-Z0-9]/g, '')).filter((w) => w.length >= 5))];
export const wordRx = esc;
