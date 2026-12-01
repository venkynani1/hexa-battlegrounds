// Operation Coimbatore challenge bank. Every challenge needs all three phones (Scout, Decoder, Intel see different
// parts; the Captain submits). Answers are computed from the places of the Coimbatore map (content/cbe-campus.mjs —
// the Siruseri layout with Coimbatore names) or from code that is executed here, and the few general-knowledge facts
// used are long-established public facts (listed in FACTS).
// Tagged `coimbatore`: these never appear at Siruseri events. Run directly to print and self-check every answer.
import { LOCATIONS, FORBIDDEN } from './cbe-campus.mjs';

const METRES = 1600; // the map is drawn as a 1.6 km campus
// open-ground places of the map: id (without the cbt_ prefix), name, uv = [x east, y south] in 0..1
const NODE_INFO = LOCATIONS.filter((l) => !l[2] && l[6] !== 'start')
  .map((l) => ({ id: l[0].replace(/^cbt_/, ''), name: l[1].replace(/\s*\(.*\)$/, ''), uv: [l[4], l[5]] }));
const metres = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) * METRES;

const norm = (s) => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = (r, a) => a[Math.floor(r() * a.length)];
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
const shuffle = (r, a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

const T = [];
const META = { mission: { time: 210, attempts: 3 }, recovery: { time: 120, attempts: 5 }, airdrop: { time: 150, attempts: 3 }, battle: { time: 90, attempts: 3 } };
function add(t) {
  const tpl = { category: 'coimbatore', difficulty: 1, coins: 30, points: null, relay: false, hint: '', status: 'published',
    time_limit: META[t.kind].time, attempts: META[t.kind].attempts, ...t, tags: [...new Set([...(t.tags || []), 'coimbatore', 'any'])] };
  tpl.parts = tpl.parts.map((p) => ({ label: p.label, accept: [...new Set(p.accept.map(norm))] }));
  for (const role of ['scout', 'decoder', 'intel']) if (!tpl.clues[role]?.body) throw new Error(`${tpl.id} missing ${role}`);
  for (const p of tpl.parts) if (!p.accept.length || p.accept.some((a) => !a)) throw new Error(`${tpl.id} empty answer`);
  // no single clue may contain an answer outright
  for (const p of tpl.parts) for (const role of ['scout', 'decoder', 'intel'])
    if (p.accept[0].length >= 4 && norm(tpl.clues[role].body).includes(p.accept[0]) && !t.answerVisibleOk) throw new Error(`${tpl.id}: ${role} clue shows the answer ${p.accept[0]}`);
  if (T.find((x) => x.id === tpl.id)) throw new Error(`duplicate ${tpl.id}`);
  if (FORBIDDEN.test(JSON.stringify(tpl))) throw new Error(`${tpl.id} uses Siruseri vocabulary`);
  T.push(tpl);
}

const node = (id) => { const n = NODE_INFO.find((x) => x.id === id); if (!n) throw new Error(id); return n; };
// bearing from a to b on the map (north = up = smaller v)
function bearing(a, b) {
  const dx = b.uv[0] - a.uv[0]; const dy = a.uv[1] - b.uv[1];
  const deg = (Math.atan2(dx, dy) * 180) / Math.PI;
  return (deg + 360) % 360;
}
const COMPASS8 = ['NORTH', 'NORTHEAST', 'EAST', 'SOUTHEAST', 'SOUTH', 'SOUTHWEST', 'WEST', 'NORTHWEST'];
const compass8 = (deg) => COMPASS8[Math.round(deg / 45) % 8];
const SHORT8 = { NORTH: 'N', NORTHEAST: 'NE', EAST: 'E', SOUTHEAST: 'SE', SOUTH: 'S', SOUTHWEST: 'SW', WEST: 'W', NORTHWEST: 'NW' };

// ───────── 1 · Drone Bearing — which way to fly (computed from the map's coordinates) ─────────
// every pair is within 8° of a compass point, so the answer is never a coin toss
const BEARING_PAIRS = [
  ['fountain', 'gate_3'], ['central_steps', 'helipad'], ['gate_2', 'gate_3'], ['gate_3', 'water_tower'],
  ['gate_4', 'solar'], ['helipad', 'lotus_pond'], ['park_sw', 'shuttle_court'], ['solar', 'water_tower'],
  ['cricket', 'fountain'], ['shuttle_court', 'park_se'],
];
function droneBearing(i, kind) {
  const [a, b] = BEARING_PAIRS[i].map(node);
  const dir = compass8(bearing(a, b));
  if (Math.abs(bearing(a, b) - Math.round(bearing(a, b) / 45) * 45) > 8) throw new Error(`bearing ${a.id} → ${b.id} is ambiguous`);
  const r = rng(61000 + i * 17);
  const decoys = shuffle(r, NODE_INFO.filter((n) => n.id !== a.id && n.id !== b.id)).slice(0, 3);
  const listed = shuffle(r, [b, ...decoys]);
  add({
    id: `cbe-${kind}-bearing-${i}`, family: 'cbe_bearing', kind, tags: ['observation', 'transmission', 'public'],
    title: 'Drone Bearing', difficulty: 2, category: 'coimbatore',
    objective: 'Your drone must fly straight to the target. Work out the compass direction from your position to it.',
    clues: {
      scout: { title: 'Where you are', body: `Your squad is hovering over ${a.name}.` , big: true },
      decoder: { title: 'Grid positions (metres east, metres south of the map centre)', body: [a, ...listed].map((n) => `${n.name.padEnd(30)} ${Math.round((n.uv[0] - 0.5) * METRES)} E · ${Math.round((n.uv[1] - 0.5) * METRES)} S`).join('\n') + '\n\nNorth is up. Answer with one of the 8 compass directions (N, NE, E, SE, S, SW, W, NW).', mono: true },
      intel: { title: 'Target', body: `HQ says: the supply cache is at ${b.name}.` },
    },
    parts: [{ label: 'Direction', accept: [dir, SHORT8[dir]] }],
    hint: 'Compare the two positions: more east or west? more south or north?',
    explanation: `${a.name} → ${b.name}: ${Math.round(bearing(a, b))}° = ${dir}`,
    answerVisibleOk: true,
  });
}

// ───────── 2 · Convoy Distance — sum the legs (straight-line metres between places on the map) ─────────
const ROUTES = [
  ['gate_1', 'fountain', 'gate_3'], ['gate_4', 'water_tower', 'cricket'], ['helipad', 'solar', 'gate_2'],
  ['park_sw', 'central_steps', 'amphitheatre'], ['lotus_pond', 'bus_bay', 'park_se'], ['cricket', 'fountain', 'shuttle_court'],
  ['gate_2', 'pickleball', 'park_sw'], ['gate_3', 'amphitheatre', 'park_dc'],
];
function convoy(i, kind) {
  const [a, b, c] = ROUTES[i].map(node);
  const d1 = Math.round(metres(a.uv, b.uv)); const d2 = Math.round(metres(b.uv, c.uv));
  const speed = pick(rng(62000 + i), [4, 5, 8]); const secs = Math.ceil((d1 + d2) / speed);
  add({
    id: `cbe-${kind}-convoy-${i}`, family: 'cbe_convoy', kind, tags: ['public', 'market', 'transmission'],
    title: 'Convoy Route', difficulty: 2, category: 'maths',
    objective: 'A supply buggy runs a two-leg route across the Coimbatore campus. How long does the trip take, in whole seconds?',
    clues: {
      scout: { title: 'Leg 1 (straight line)', body: `${a.name} → ${b.name}: ${d1} m` },
      decoder: { title: 'Leg 2 (straight line)', body: `${b.name} → ${c.name}: ${d2} m` },
      intel: { title: 'Buggy speed', body: `The buggy averages ${speed} metres per second. Round the total time UP to whole seconds.` },
    },
    parts: [{ label: 'Seconds', accept: [String(secs)] }],
    hint: 'Add both legs, divide by the speed, round up.',
    explanation: `${d1} + ${d2} = ${d1 + d2} m at ${speed} m/s = ${secs} s`,
  });
}

// ───────── 3 · Landmark Cipher — Caesar-shifted Coimbatore place names ─────────
const CIPHER_WORDS = ['GANDHIPURAM', 'UKKADAM', 'PEELAMEDU', 'SARAVANAMPATTI', 'MARUDHAMALAI', 'SINGANALLUR', 'THUDIYALUR', 'KALAPATTI', 'KEERANATHAM', 'GANAPATHY', 'VADAVALLI', 'PODANUR'];
const caesar = (w, k) => w.replace(/[A-Z]/g, (ch) => String.fromCharCode(((ch.charCodeAt(0) - 65 + k + 26) % 26) + 65));
function cipher(i, kind) {
  const r = rng(63000 + i * 13);
  const word = CIPHER_WORDS[i]; const k = int(r, 3, 9);
  add({
    id: `cbe-${kind}-cipher-${i}`, family: 'cbe_cipher', kind, tags: ['access', 'transmission', 'office'],
    title: 'Intercepted Place Name', difficulty: 1, category: 'logic',
    objective: 'A rival squad radioed where they are heading — in code. Decode the Coimbatore place name.',
    clues: {
      scout: { title: 'Intercepted text', body: caesar(word, k), big: true, mono: true },
      decoder: { title: 'Cipher rule', body: `Every letter was moved FORWARD in the alphabet by the shift number (after Z comes A again). Move each letter BACK to decode.` },
      intel: { title: 'Shift number', body: `Tonight's shift is ${k}.` },
    },
    parts: [{ label: 'Place', accept: [word] }],
    hint: 'Shift each letter back by the number Intel has.',
    explanation: `${caesar(word, k)} shifted back by ${k} = ${word}`,
  });
}

// ───────── 4 · Code Output — tiny programs, answers produced by running them here ─────────
const CODE = [
  { lang: 'Python', code: 'city = "COIMBATORE"\nprint(len(city) * {N})', run: (n) => 'COIMBATORE'.length * n },
  { lang: 'Python', code: 'name = "KOVAI"\nprint(name[::-1])', run: () => 'KOVAI'.split('').reverse().join('') },
  { lang: 'JavaScript', code: 'const code = "CBE";\nconsole.log(code.charCodeAt(0) + {N});', run: (n) => 'CBE'.charCodeAt(0) + n },
  { lang: 'Python', code: 'floors = [1, 2, 3, 4, 5]\nprint(sum(floors[{N}:]))', run: (n) => [1, 2, 3, 4, 5].slice(n).reduce((a, b) => a + b, 0) },
  { lang: 'JavaScript', code: 'const t = "TOWER D";\nconsole.log(t.split(" ")[1].repeat({N}));', run: (n) => 'D'.repeat(n) },
  { lang: 'Python', code: 'pin = 641035\nprint(pin % {N})', run: (n) => 641035 % n },
  { lang: 'Java', code: 'String s = "SARAVANAMPATTI";\nSystem.out.println(s.indexOf("PATTI") + {N});', run: (n) => 'SARAVANAMPATTI'.indexOf('PATTI') + n },
  { lang: 'Python', code: 'zones = [30, 15, 7, 2]\nprint(zones[0] // zones[{N}])', run: (n) => Math.floor(30 / [30, 15, 7, 2][n]) },
  { lang: 'JavaScript', code: 'let x = 0;\nfor (const c of "HEXAWARE") if ("AEIOU".includes(c)) x += {N};\nconsole.log(x);', run: (n) => 'HEXAWARE'.split('').filter((c) => 'AEIOU'.includes(c)).length * n },
  { lang: 'Python', code: 'squads = 35\nprint(squads * 4 - {N})', run: (n) => 35 * 4 - n },
];
function codeOut(i, kind) {
  const r = rng(64000 + i * 7);
  const c = CODE[i]; const n = c.code.includes('[{N}') || c.code.includes('[{N}:') ? int(r, 1, 3) : c.code.includes('% {N}') ? pick(r, [7, 9, 11, 13]) : int(r, 2, 6);
  const ans = String(c.run(n));
  const [first, ...rest] = c.code.replace(/\{N\}/g, '■').split('\n');
  add({
    id: `cbe-${kind}-code-${i}`, family: 'cbe_code', kind, tags: ['testing', 'learning', 'office'],
    title: `Code Output · ${c.lang}`, difficulty: 2, category: 'coding',
    objective: 'The terminal at this node prints the unlock code. Put the program together and work out what it prints.',
    clues: {
      scout: { title: 'Terminal screen (top)', body: first, mono: true },
      decoder: { title: 'Terminal screen (rest)', body: rest.join('\n'), mono: true },
      intel: { title: 'Smudged value', body: `The ■ on the screen is ${n}. Language: ${c.lang}.` },
    },
    parts: [{ label: 'Output', accept: [ans] }],
    hint: 'Join the two halves, replace ■ and run it in your head.',
    explanation: `${c.code.replace(/\{N\}/g, String(n)).replace(/\n/g, ' ⏎ ')} → ${ans}`,
    answerVisibleOk: true,
  });
}

// ───────── 5 · Kovai Triad — three facts, one per phone, combined into a code ─────────
// FACTS (public, long-established): IATA code of Coimbatore airport CJB · railway station code CBE ·
// Coimbatore is called the "Manchester of South India" · Marudhamalai temple is dedicated to Lord Murugan ·
// the Nilgiri Mountain Railway starts at Mettupalayam · the Noyyal river flows through Coimbatore ·
// the Adiyogi statue at the Velliangiri foothills is 112 feet tall · Saravanampatti's PIN code is 641035 ·
// G. D. Naidu, the inventor, was from Coimbatore · "Kovai" is the Tamil short name of the city ·
// Coimbatore district borders Kerala · PSG College of Technology is in Peelamedu · Siruvani is known for its drinking water.
const TRIADS = [
  [['Airport code of Coimbatore (3 letters)', 'CJB'], ['Railway station code of Coimbatore Junction (3 letters)', 'CBE'], ['Tamil short name of Coimbatore', 'KOVAI']],
  [['Coimbatore is the "Manchester of South ____"', 'INDIA'], ['Marudhamalai temple is dedicated to Lord ____', 'MURUGAN'], ['The river that flows through Coimbatore', 'NOYYAL']],
  [['Height of the Adiyogi statue, in feet', '112'], ['Last three digits of Saravanampatti\'s PIN code (6410__ _)', '035'], ['How many towers before D: A, B, C → count them', '3']],
  [['The mountain railway to Ooty starts at this town', 'METTUPALAYAM'], ['Inventor G. D. ____ was from Coimbatore', 'NAIDU'], ['Coimbatore\'s airport code', 'CJB']],
  [['Number of letters in COIMBATORE', '10'], ['Floor of the Hexaware office in Tower D', '5'], ['Number of safe-zone stages before the Floor 5 finale', '5']],
  [['Coimbatore district borders which state to the west?', 'KERALA'], ['PSG College of Technology is in which Coimbatore area? (P________)', 'PEELAMEDU'], ['Siruvani is famous for its drinking ____', 'WATER']],
];
function triad(i, kind) {
  const [s, d, n] = TRIADS[i];
  add({
    id: `cbe-${kind}-triad-${i}`, family: 'cbe_triad', kind, tags: ['public', 'social', 'learning'],
    title: 'Kovai Triad', difficulty: 1, category: 'general knowledge', relay: false,
    objective: 'Each phone holds one Coimbatore question. Answer all three — the captain enters them in order.',
    clues: {
      scout: { title: 'Question 1', body: s[0] + '\n\nTell your captain. It is part 1.' },
      decoder: { title: 'Question 2', body: d[0] + '\n\nTell your captain. It is part 2.' },
      intel: { title: 'Question 3', body: n[0] + '\n\nTell your captain. It is part 3.' },
    },
    parts: [{ label: 'Part 1 (Scout)', accept: [s[1]] }, { label: 'Part 2 (Decoder)', accept: [d[1]] }, { label: 'Part 3 (Intel)', accept: [n[1]] }],
    hint: 'Each phone has a different question. Talk!',
    explanation: `${s[1]} · ${d[1]} · ${n[1]}`,
  });
}

// ───────── 6 · Kovai Cricket — scoreboard at a Coimbatore ground (computed) ─────────
function cricket(i, kind) {
  const r = rng(65000 + i * 19);
  const BALL = ['•', '1', '2', '3', '4', '6', 'W', 'Wd'];
  const val = { '•': 0, 1: 1, 2: 2, 3: 3, 4: 4, 6: 6, W: 0, Wd: 1 };
  const overs = Array.from({ length: 3 }, () => Array.from({ length: 6 }, () => pick(r, BALL)));
  const which = int(r, 0, 2); const target = int(r, 4, 9) * 10;
  const runs = overs.reduce((t, o) => t + o.reduce((s, b) => s + val[b], 0), 0);
  const wickets = overs.flat().filter((b) => b === 'W').length;
  const need = Math.max(0, target - runs);
  add({
    id: `cbe-${kind}-cricket-${i}`, family: 'cbe_cricket', kind, tags: ['sports', 'public'],
    title: 'Kovai Kings Chase', difficulty: 2, category: 'cricket',
    objective: 'The Kovai Kings are chasing. After these three overs, how many runs do they still need, and how many wickets have fallen?',
    clues: {
      scout: { title: 'Scoreboard overs 1–2', body: overs.slice(0, 2).map((o, k) => `Over ${k + 1}: ${o.join(' ')}`).join('\n'), mono: true },
      decoder: { title: 'Over 3 + legend', body: `Over 3: ${overs[2].join(' ')}\n\n• dot (0) · numbers = runs · W wicket (0 runs) · Wd wide = 1 run`, mono: true },
      intel: { title: 'Target', body: `Target to win: ${target} runs.${which ? '' : ''}` },
    },
    parts: [{ label: 'Runs still needed', accept: [String(need)] }, { label: 'Wickets fallen', accept: [String(wickets)] }],
    hint: 'Add every ball across all three overs, then subtract from the target.',
    explanation: `${runs} scored → need ${need}; ${wickets} wickets`,
  });
}

// ───────── 7 · Tower D Booking — corporate scheduling on Floor 5 ─────────
function booking(i, kind) {
  const r = rng(66000 + i * 23);
  const rooms = ['Noyyal', 'Siruvani', 'Nilgiri', 'Kovai'];
  const slots = ['10:00', '11:00', '12:00', '14:00', '15:00'];
  const busy = Object.fromEntries(rooms.map((m) => [m, shuffle(r, slots).slice(0, int(r, 2, 3))]));
  const need = int(r, 6, 14); const cap = Object.fromEntries(rooms.map((m) => [m, pick(r, [6, 8, 10, 12, 16])]));
  const notBefore = pick(r, ['10:00', '11:00', '12:00']);
  let best = null;
  for (const s of slots) { if (s < notBefore) continue; for (const m of rooms) if (cap[m] >= need && !busy[m].includes(s)) { best = `${m} ${s}`; break; } if (best) break; }
  if (!best) { cap[rooms[0]] = 16; busy[rooms[0]] = busy[rooms[0]].filter((s) => s !== '15:00'); best = `${rooms[0]} 15:00`; for (const s of slots) { if (s < notBefore) continue; let f = null; for (const m of rooms) if (cap[m] >= need && !busy[m].includes(s)) { f = `${m} ${s}`; break; } if (f) { best = f; break; } } }
  const [room, time] = best.split(' ');
  add({
    id: `cbe-${kind}-booking-${i}`, family: 'cbe_booking', kind, tags: ['office', 'boardroom'],
    title: 'Tower D · Floor 5 Booking', difficulty: 2, category: 'corporate',
    objective: 'Book the earliest meeting room on Floor 5 of Tower D that fits the whole team. Rooms are checked in the order listed.',
    clues: {
      scout: { title: 'Room calendar (busy slots)', body: rooms.map((m) => `${m.padEnd(9)} busy ${busy[m].sort().join(', ')}`).join('\n'), mono: true },
      decoder: { title: 'Room sizes', body: rooms.map((m) => `${m.padEnd(9)} seats ${cap[m]}`).join('\n') + `\n\nSlots: ${slots.join(', ')}`, mono: true },
      intel: { title: 'The request', body: `${need} people. Not before ${notBefore}. Earliest slot wins; if two rooms fit, take the one listed first.` },
    },
    parts: [{ label: 'Room', accept: [room] }, { label: 'Time (HH:MM)', accept: [time, time.replace(':', '')] }],
    hint: 'Go slot by slot from the earliest allowed time; in each slot check rooms in order.',
    explanation: `${room} at ${time}`,
    answerVisibleOk: true,
  });
}

// ───────── 8 · Lake Signal — airdrop crate code (computed) ─────────
const LAKES = ['Ukkadam Lake', 'Valankulam Lake', 'Singanallur Lake', 'Kumaraswamy Lake', 'Perur Lake', 'Sulur Lake', 'Vedampatti Lake'];
function lakeSignal(i, kind) {
  const r = rng(67000 + i * 11);
  const lake = { name: LAKES[i % LAKES.length] };
  const colours = ['RED', 'BLUE', 'GREEN', 'YELLOW', 'WHITE'];
  const key = Object.fromEntries(shuffle(r, [1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, 5).map((d, k) => [colours[k], d]));
  const strip = Array.from({ length: 6 }, () => pick(r, colours));
  const odd = pick(r, [true, false]);
  const used = strip.filter((_, k) => (odd ? k % 2 === 0 : k % 2 === 1));
  const code = used.map((c) => key[c]).join('');
  add({
    id: `cbe-${kind}-lake-${i}`, family: 'cbe_lake', kind, tags: ['airdrop', 'observation'],
    title: `${lake.name} Beacon`, difficulty: 2, category: 'logic',
    objective: `A supply crate splashed down by ${lake.name}. Its beacon lights spell the lock code.`,
    clues: {
      scout: { title: 'Beacon lights (left → right)', body: strip.map((c, k) => `${k + 1}. ${c}`).join('\n'), mono: true },
      decoder: { title: 'Colour → digit', body: colours.map((c) => `${c.padEnd(7)} ${key[c]}`).join('\n'), mono: true },
      intel: { title: 'Which lights count', body: odd ? 'Only the ODD-numbered lights (1, 3, 5).' : 'Only the EVEN-numbered lights (2, 4, 6).' },
    },
    parts: [{ label: 'Crate code', accept: [code] }],
    hint: 'Pick the lights Intel names, then turn each colour into its digit.',
    explanation: `${used.join(' ')} → ${code}`,
  });
}

export function buildMissionsCbe() {
  T.length = 0;
  for (let i = 0; i < BEARING_PAIRS.length; i++) droneBearing(i, 'mission');
  for (let i = 0; i < ROUTES.length; i++) convoy(i, 'mission');
  for (let i = 0; i < CIPHER_WORDS.length; i++) cipher(i, i < 9 ? 'mission' : 'recovery');
  for (let i = 0; i < CODE.length; i++) codeOut(i, 'mission');
  for (let i = 0; i < TRIADS.length; i++) triad(i, 'mission');
  for (let i = 0; i < 6; i++) cricket(i, i < 4 ? 'mission' : 'battle');
  for (let i = 0; i < 6; i++) booking(i, 'mission');
  for (let i = 0; i < 10; i++) lakeSignal(i, i < 6 ? 'mission' : 'airdrop');
  return T;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const all = buildMissionsCbe();
  console.log(all.length, 'templates', all.reduce((m, t) => ({ ...m, [`${t.kind}:${t.family}`]: (m[`${t.kind}:${t.family}`] || 0) + 1 }), {}));
  for (const t of all) console.log(`${t.id.padEnd(28)} → ${t.parts.map((p) => p.accept[0]).join(' / ').padEnd(22)} · ${t.explanation}`);
}
export { norm };
