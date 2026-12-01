# Game design

## Current numbers (event build, migrations 1010–1060)
The sections further down record how the design grew; where they disagree with this table, this table is current.

**Two operations, one map.** Operation Siruseri and Operation Coimbatore share the same layout (10 buildings, 82 places);
only the names differ. The finale room: Training Room 14 (Hexavarsity, level 3) · Tower D · Floor 5 (level 5, Coimbatore).
The finale building has a second, north door facing the plaza.

**60-minute match** (`_auto_preset('60')`), times from the host's Start:
| | |
|---|---|
| Boarding (pilot walks in) | 4 s (`boarding_seconds`, 2–5) |
| Flight (take-off clip, roles picked on board) | 40 s, then 6 s over the campus |
| Play starts · plane pass | 0:50 · 55 s, everyone still on board jumps at 80 % |
| Fall | 18 s: free fall to ~42 %, canopy, glide, flare |
| Phases 1–4 | 3, 11, 20, 29 min after play starts (guns from phase 1, duels from phase 2) |
| Zone rings | `zone_schedule` 12, 17, 24, 31 min after play starts, plus the phase targets (no long lull, no double shrink) |
| Finale | minute 36 after play starts; rounds A, B, C ×3, D, E; ~1,600 finale points |
| Results | lock → the projector shows champion and runner-up at once (no host action); unlocking pauses the autopilot until the host locks again |

**Ranking** (also shown on the results screens): total points → finale points → challenges solved → fights won → squad number.
Only the top 2 are named; every other squad sees its own numbers only.

**Weapons** (`_gun`; damage per hit, crits ×2 at 12 %, sniper 20 %):
| Gun | Damage | Range | Rate | Magazine | Reload | Starter ammo |
|---|---|---|---|---|---|---|
| Pistol | 3 | 0.055 | 650 ms | 12 | 1.6 s | unlimited |
| SMG | 3 | 0.040 | 350 ms | 30 | 2.0 s | 60 |
| Shotgun | 14 | 0.028 | 950 ms | 2 | 1.8 s | 10 |
| Assault rifle | 4 | 0.075 | 420 ms | 30 | 2.3 s | 30 |
| Sniper | 16 | 0.110 | 2.4 s | 5 | 2.6 s | 10 |

Several squad members firing in the same second each deal less (×1, 0.75, 0.6, 0.5); a squad busy with a challenge takes
half damage. A knockout pays **60** points (`kill_points`). Range is judged with 10 % slack. Zone damage: 2 HP every 2 s ×
the stage factor [1, 1, 2, 3, 5, 8].

**Loot.** The scattered amounts are 1.5× the earlier defaults (per 15 squads: 36 medkits, 18 shields, 3 snipers …), and every
outdoor place gets two crates beside it once per match. Crates and landings are never inside a prop (fountain, pond, solar
farm, parked cars).

**Movement.** Walls, doors, furniture, trees and parked cars are solid (`src/lib/collide.ts`); buildings are entered on foot
through their doors; buggies park at the entrance. Tap-to-run follows a route round the buildings (`_nav_path`), and its
travel time follows the route length (at most 3× the straight line).

**Squad marker.** Any squad member can drop a pin on the map (also in the plane); the whole squad sees it.

## Pillars
1. **Every player matters.** Major missions split indispensable facts across Scout, Decoder and Intel Officer; only the Captain can submit. Nobody can solve alone, nobody is a spectator.
2. **Nobody is eliminated.** 0 HP means Recovery (a short squad puzzle) and a respawn at 50 HP. The worst case is bounded by a timer.
3. **Nobody waits.** Arriving anywhere instantly starts a location mission; after a mission the Captain can search again or move. Battles pause mission clocks instead of wasting them.
4. **The campus closes in.** Five zone stages funnel every squad to Training Room 14 for a finale that all squads play at the same time.
5. **The campus fights back.** Floors and buildings seal one by one (Collapsing Campus): get out before the doors shut, or grab the vault inside first.

## Roles
| Role | Receives | Can act |
|---|---|---|
| ★ Captain | objective, timer, attempts, answer boxes, hints | submit, move, search, attack, claim airdrops, buy/use items, chat with other captains, alliances, bargains |
| ◉ Scout | visual evidence: grids, sequences, intercepted signals, slips, keypads | talk to the captain |
| ⌬ Decoder | the rules: cipher manuals, conversions, legends, price boards | talk to the captain |
| ◈ Intel Officer | constraints: which line is real, read order, house rules, codeword backups | talk to the captain |

Roles are claimed at Gate 1 (first tap wins, enforced by the database), then auto-filled.

## Open world and movement
Each squad has a position on the campus (0–1 coordinates). The captain steers with a floating joystick (server-capped at `move_speed` = 2.5 % of the campus per second, ~40 s to cross) or taps a location ring to auto-run there (time = distance ÷ speed; the first drop from Gate 1 is an 8 s parachute to anywhere). Locations are areas of radius `loc_radius` (3.5 %): inside one the squad can search, shop and crack airdrops; leaving it ends the search without penalty. Duels need the squads within `engage_range` (6 %). Teammates see the squad move live.

## Core loop (per squad, runs in parallel for every squad)
Run or auto-run to a location → arrive (encounter check, mission starts) → each teammate reads their clue → squad talks → captain submits (3 attempts) → reward (points, coins, location loot) or failure (−10 HP) → search again (2 missions per visit) or move. Leaving a location forfeits its mission without penalty.

## Help: free hints and answer reveals (migration 0300)
- **💡 Hint** is free and no longer reduces the reward. For word puzzles it also lists the first letters of every answer.
- **👁 Reveal** (captain only, tap twice to confirm) fills one answer box and immediately deducts points: `reveal_pct` (50 %) of the mission's points, split across its boxes, so revealing everything still leaves half the reward. Allowed in missions, relays (not the partner's codeword) and recovery; never in duels, airdrop races or finale rounds. Teammates never receive answers.
- Word puzzles print the answer length and first letter under each clue, riddles are everyday objects, and mini sudokus give at least 8 of the 16 numbers.

## Challenge library (191 reviewed templates, generated from fixed seeds)

Pack 2 (migrations 0210+): **Picture Riddles** (🪜 + 👨 = STEPFATHER; one emoji pair per teammate), **Riddle Room** (one riddle per teammate), **Emoji Cinema** (films in emoji, Hollywood and Indian; also a pistol duel), **Tech Quick-Fire** (one-word tech questions; also the SMG duel), **Mini Sudoku Vault** (4×4: Scout holds rows 1–2, Decoder rows 3–4, Intel the code cells; also sniper duels and airdrop locks), **Fruit Slash** (Scout plays a slicing mini-game that reveals each fruit's digit, Intel knows the fruit order, Decoder the transform; also airdrop locks).

Pack 1:
| Family | Scout | Decoder | Intel | Where |
|---|---|---|---|---|
| Signal Intercept (Caesar) | 3 intercepted lines | how the cipher works | real frequency + key | gates, transmissions, boardroom |
| Badge Reader (5-bit binary) | light rows with tags | binary → letter rule | tag read order | Hexavarsity, Phase 2, STG |
| Coordinate Drop | letter grid | coordinate list | (column, row) convention | terraces, glass zone, fountain, airdrops, final code |
| Barista Rush / Mess Hall | order slips | price board | which table + house rule | Costa, Hexadine, Hexaraunt |
| Tech Triad | question 1 | question 2 | question 3 | STG, help desk, offices |
| Triple Rebus | rebus 1 | rebus 2 | rebus 3 | anywhere (e.g. FA/TH/ER = STEPFATHER) |
| Corporate Scramble | anagram 1 | anagram 2 | anagram 3 | HR, boardroom, offices |
| Worn Keypad | worn keys | typing habit | wiring fault | gates, parking |
| Scoreboard Decode | ball-by-ball board | league scoring | which overs | sports courts |
| Pattern Lock | three sequences | conversion | which is genuine | learning, glass |
| Flash Memory | 7 objects, visible 20 s | object→letter key | positions that matter | Costa, food, learning |
| Bug Hunt / Boardroom Mole / Room Booking | code / seating / calendar | test log / rules / constraints | spec / question / policy | STG, CEC Boardroom, EB3 HR |
| Intelligence Exchange (relay) | tech question | tech question | tech question **+ backup codeword after 90 s** | Hexacafe, Fountain, markets |

Answers are computed by the generator, not hand-typed, and normalised (case, spaces, punctuation ignored). Each squad gets a deterministic variant (event seed + squad + counter), preferring templates tagged for the current location and never repeating one for the same squad. Audio challenges are deliberately excluded (noisy room); every challenge is text/visual and works with screen readers.

## Resources (never mixed)
| Resource | Purpose | Earned | Spent / lost |
|---|---|---|---|
| **Battle Points** | ranking only | missions 100 / hard 150, battle win 125, airdrop 75, codeword assist 25, zone escape 40, finale rounds up to 200–300 | recovery −40 |
| **Coins** | buy items, hints, alliances | missions 25, airdrops 40–100, bargains | hints 15, items 25–60, alliance 10 |
| **HP** (max 100) | survival state | med kit +30, respawn 50 | failed mission −10, battle 20–40, zone 15 (once per stage) |
| **Trust** | social access | alliances +10, cooperation +5, sharing codewords +10 | betrayal −20, bargains −5/−10; below 0 = no new alliances |

## Items
| Item | Effect | Price |
|---|---|---|
| Pistol | standard duel, 90 s, 25 dmg, never used up (every squad starts with one) | — |
| SMG | fast 3-digit keypad duel, 50 s, 20 dmg, one use | 40 |
| Sniper | hard logic duel, 120 s, 40 dmg, one use | 60 |
| Shield | absorbs the next 30 damage (max 60) | 35 |
| Med Kit | +30 HP (every squad starts with one) | 30 |
| Intel Scanner | see every squad, even jammed, for 60 s | 30 |
| Signal Jammer | hidden from the public map and feed for 120 s | 30 |
| Airdrop Beacon | next airdrop win pays double coins | 25 |
| Emergency Extract | instant move to the nearest safe location | 40 |

Markets: Hexadine sells everything; Hexacafe sells intel items. Locations drop their own loot on mission success.

## Encounters and battles
Two squads idle at the same location see **ENEMY SQUAD DETECTED** with Engage / Ally / Message. Engaging spends a weapon and starts the same puzzle for both squads with role-split clues; the first correct captain wins (125 points, 20 coins), the loser takes the weapon's damage (shield first). Timeout = draw, no damage.
Anti-griefing: one battle per squad at a time; attacker cooldown 90 s; both squads protected 120 s afterwards and after any respawn; no attacks on travelling or recovering squads or during finale rounds; mission clocks pause during battles.

## Airdrops
Tiers: common (40 coins + med kit), rare (60 + shield), legendary (100 + sniper + shield), mystery (20–120 + random gear), intel (30 + 120 s scan), cursed (double points but −20 HP). Host-triggered or automatic (`airdrop_interval`). Squads at the location race the same grid lock; the first correct answer wins atomically, everyone else gets 15 coins and is released.

## Cross-team intelligence (anti-deadlock)
Relay missions need a **codeword held by another squad's captain**, plus the squad's own three-part code. Primary path: captain chat (the holder sees "Squad 7 needs FALCON — Send"). Sharing pays the helper 25 points and 10 trust. Fallback: after 90 s the requesting squad's Intel Officer receives the codeword automatically and the mission pays half. No squad can ever be blocked by another squad's silence; the outcome is logged.

## Alliances
Alliances need both captains, cost 10 coins each, last 10 minutes, give +10 trust and permanent mutual map visibility. Attacking an ally is allowed but is a **betrayal**: alliance broken, −20 trust, announced on the projector.

## v6 · Battle royale rules (migration 0700)
- **Start (v7):** airport check-in (map number + squad PIN) → boarding pass → take-off and flight, during which the squad **picks its own roles** (first tap wins; unclaimed roles are handed out when the plane is over Hexaware) → the plane crosses the campus → the captain presses **JUMP** whenever they like (one tap, like Free Fire) → **free fall** (body flat, fast, about 45 % of the 18 s) → the **parachute opens by itself** → the captain steers the whole fall with the joystick (`glide_speed`, 1.8 % of the campus per second) → touchdown on foot (landing on a roof puts you at that building's door). Squads that never jump are pushed out when the plane reaches 80 % of its run.
- **Buggy:** collected from the squad's numbered bay in the nearest parking yard; parks automatically at a building's wall; on foot 6, buggy 16 (‰ of the campus per second). Buildings are entered through the front door; rooms through their corridor door (client walls).
- **Open floors (v7).** Every storey is one open hall — tiled slab, pillars, a glass rail all round, a few waist-high cover walls, no ceilings, rooms or doors — seen in third person from behind the captain. Challenges sit in **boxes** (gold for TR14) whose lid opens as you walk up; **OPEN BOX** starts the challenge.
- **Run (v7).** On foot the captain toggles **RUN / WALK** (running = `foot_speed` 1.3 % of the campus per second, walking 60 % of it; the server caps at the running speed).
- **Gunfights:** `squad_fire` per player — range, fire rate and magazine per weapon, hit chance falls with distance and against moving targets, 12–30% headshots for double damage, cover behind buildings, spawn protection, allies cannot be shot. Knock-out = Recovery (unchanged) + `kill_points`/`kill_coins` and up to a third of the victim's coins.
- **Zone:** `zone_shrink` seconds of smooth closing after each warning; damage `zone_tick_damage × (1, 1, 2, 3, 5, 8)` every `zone_tick_seconds`.
- **Challenge pack 4** (225): Bomb Defusal, Signal Lights, Pattern Lock, Code Breaker, Balance Scales, Keyboard Cipher, World Clock, Escape Route — 626 challenges in total. Recovery puzzles grew from 17 to 41 because knock-outs are now common.

## Campus v4 (migration 0500): a vast campus with floors
- **Scale.** A 1.6 km campus (3× the old one): a street grid with sidewalks and lamps, two big parking yards full of cars (one with solar carports), the central fountain plaza with benches and a working fountain, a cricket ground, courts, an amphitheatre, a helipad, a solar farm, a water tower, a lotus pond, a bus bay and palms along the plaza. 82 places in 10 buildings plus open ground.
- **Buildings and floors.** Hexavarsity (4 floors), Phase 2 Tower (5), Ratan Tata Building (5), EB1/EB2/EB3 (4 each), Fitness Center (2), and single-storey Food Court, Data Center and Security HQ. Training rooms are spread over different floors; **Training Room 14 is on Hexavarsity's top floor**. Every room has walls and a sliding door that opens as your squad drives up.
- **Lifts (v7).** Each multi-storey building has a glass lift in its core (green pad, 🛗 LIFT). The captain walks onto it and taps a floor number in the lift panel (`captain_lift`); the lift passes every floor in between, so a sealed floor stops the ride. Tap-to-move stays on your floor (`TAKE_THE_STAIRS` otherwise).
- **Squads are buggies.** One compact buggy per squad, painted in the squad's colour with its number on the roof — 15 squads stay readable on one screen.
- **Smooth movement.** The captain's phone sends position + velocity straight to its teammates over a Realtime broadcast channel; teammates dead-reckon between messages, so the squad glides with no visible lag. Rivals move with velocity from a light positions feed every ~2 s. The server still caps speed and decides positions.
- **Loot on the ground.** `pickup_medkit` (16) med kits, `pickup_shield` (8) shield packs (+20 shield) and `pickup_coins` (12) coin stacks (+15) lie around each map, inside buildings too; drive over them to pick them up. Loot tops up every `pickup_respawn` (75) s. A squad carries at most 5 med kits.
- **Failing hurts.** A wrong answer costs `dmg_wrong` (5) HP; an unsolved or expired challenge `dmg_fail` (20); a crate or vault that is not cracked `dmg_airdrop_fail` (10).

## Collapsing Campus (replaces Squad 00)
From Phase 1, an alarm sounds every `lock_interval` seconds (150; Quick 55, Standard 100, Full 210): the next building — farthest from Training Room 14 first, tall buildings losing their top floor(s) before the whole building — flashes red, sirens sound on phones inside, and a countdown of `lock_warning` seconds (45) starts. **A vault opens inside the doomed area** (double airdrop points, 120 coins, sniper, shield, 2 med kits) — the best loot on campus, if you dare. When the countdown ends the doors shut: squads still inside lose `lock_damage` (30) HP and are thrown out through the front door; the area's loot and crates are gone, its rooms close, and a sealed building becomes a solid steel block. Two more vaults sit on upper floors from the start. **Hexavarsity never seals.** In finale stage D every other building seals at once — the **Final Lockdown** — and the projector shows the recap (areas sealed, squads caught, vaults cracked, loot collected, duels).

## Match phases and zone
The match runs through six named phases. The current phase, its rules and the time to the next one are shown on every phone and on the projector; the server enforces the rules.

| Phase | Theme | What changes | Zone stage it contracts to |
|---|---|---|---|
| 0 Deployment | Arrival and reconnaissance | Starts when role claims close. Intro (standard-difficulty) missions. **Duels locked.** | 0 — whole campus |
| 1 Exploration | Explore and collect | Standard missions, first airdrops. Duels still locked. | 0 |
| 2 First Contact | Competition begins | **Puzzle duels unlock** (setting `duel_phase`). First contraction announced. | 1 |
| 3 Conflict & Intelligence | Risk versus reward | Mission picker prefers hard missions (150 points). Two contractions. | 3 |
| 4 Final Convergence | High-stakes comeback | Only Hexavarsity stays safe; last chance for points before the finale. | 4 |
| 5 Training Room 14 | Final showdown | Started by *Begin finale*, or on the timetable in an automatic match; synchronized rounds A–F. | 5 |

Phases advance automatically on the `phase_schedule` (minutes after play starts) when `auto_pacing` = 1, or manually with *Next phase*. Whenever the zone is below the current phase's target, the server announces the next contraction `zone_warning` seconds ahead (white **next circle** on every map and minimap, with a countdown), then shrinks it. *Cancel zone* holds contraction until the host acts again.

**The safe zone is a circle** (stages 0–5, radii 0.9 → 0.5 → 0.36 → 0.24 → 0.14 → 0.035 of the campus). Circle centres are seeded per event (the same on every map), each circle lies inside the previous one and always contains Training Room 14; stage 5 is TR14 itself. Squads outside lose `zone_tick_damage` (4) HP every `zone_tick_seconds` (6), shield first, and are never teleported; an arrow points them to safety. Reaching the next circle by auto-run before it closes earns 40 points. Airdrops land inside the next circle; Emergency Extract jumps to the nearest location inside it.

**Red zones**: the host (or `red_interval` minutes from Phase 2) marks a red circle (`red_radius` 8 %) inside the safe zone, never on TR14. Every phone gets a `red_warning` (20 s) countdown; squads still inside when it lands lose `red_damage` (30) HP. One red zone per map at a time; pause/resume shifts its timer.

### Pacing presets
| Preset | Phases 1–4 start (min) | Zone warning | Shuttle | Mission timers | Typical length |
|---|---|---|---|---|---|
| Quick demo | 1, 3, 5, 7 | 30 s | 12 s | 70 % | 8–12 min |
| Rehearsal | 2, 7, 13, 19 | 45 s | 20 s | 85 % | 20–30 min |
| Full event | 3, 20, 40, 58 | 90 s | 30 s | 100 % | 60–90 min |

## Automatic match (migration 0400)
One *Start match* (Quick ≈ 15 min, Standard ≈ 35 min, Full ≈ 75 min) runs the whole match like a battle-royale server: boarding countdown, bus, role claim, Phases 0–4 on a timetable, the zone, airdrops and red zones, lockdown alarms from Phase 1, then the finale rounds (each ends early once every squad has finished), results, winner and grand champion. Since v4 the autopilot also runs the Collapsing Campus alarms and loot top-ups, and stage D is the Final Lockdown. Phones and the projector show what comes next and when. The host keeps Pause, every manual button, and *Manual control*.

## Finale (all squads simultaneously)
| Stage | Round | Max points |
|---|---|---|
| A Entry Lock | hard Signal Intercept | 200 |
| B Intelligence Exchange | relay round; squads paired cyclically, Intel backup after 90 s | 200 |
| C Simultaneous Battle | 1–3 rounds (orders, sequences, binary) | 300 each |
| D Final Lockdown | every building except Hexavarsity seals; recap of the collapse | — |
| E The Final Code | 8-letter grid code | 300 |
| F Champion | lock → reveal | — |

Round score = max × (0.5 + 0.5 × time remaining ÷ round length), so early solvers gain, but anyone who solves earns at least half. With ~3,800 possible finale points spread over 5–6 rounds versus typical 800–1,500 earned in play, comebacks are real without making earlier play meaningless.
**Ranking:** total points → finale points → missions completed → battle wins. A tie after all four is flagged on the host console and projector for a tiebreaker round. Never random.

## 120-minute run-sheet (per map; parallel maps run the same sheet)
| Time | Phase | Host action |
|---|---|---|
| −20 → 0 | Registration | Players join with squad number + PIN; projector shows join QR and readiness |
| 0:00 | Boarding & shuttle | Open boarding → DRIVE (10 s ride) |
| 0:02 | Gate 1 | Role claim (15 s) + reveal |
| 0:03 | Free play | Squads drop and run missions |
| 0:15 | Story | Transmission "SIGNAL ACQUIRED", first rare airdrop at the Fountain |
| 0:20 | Zone 1 | Warn 60 s → collapse |
| 0:30 | Story | Bargain "Fast cash" |
| 0:40 | Zone 2 | + legendary airdrop |
| 0:50 | Story | Transmission "I SEE YOU", bargain "The shortcut" |
| 0:55 | Zone 3 | Central campus only |
| 1:05 | Zone 4 | Hexavarsity only; transmission "LAST CALL" |
| 1:15 | Finale | Begin finale → A (3 min) → B (4 min) → C ×2 (2.5 min each) |
| 1:35 | Stage D | Final lockdown (~1 min) |
| 1:38 | Stage E | Final code (4 min) |
| 1:45 | Stage F | Lock results → reveal winner per map → grand champion |
| 1:50 | Close | Export event summary |

`zone_auto = 1` with `zone_schedule = 20,40,55,70,85` automates the zone timeline. All values are starting points — tune them after the rehearsal in Host → Settings.

## Arrival experience
- **Bus lobby:** from the moment a player joins, the phone shows a **3D shuttle bus** with the squad's avatars seated inside (name tags, role colours once claimed, a ring under "you", a hooded driver…), the departure board (bus `HBX-nn`, destination, squad codename, map, status), a seat list, readiness bar and host announcements on a ticker.
- **Shuttle:** doors close (about 3 s countdown), then the same 3D bus drives down the road with the squad seated inside until the Gate 1 arch arrives, while phones rotate through the four role briefings. The projector shows the whole convoy. Duration is a setting (Short 12 s / Cinematic 30 s). All motion is computed from server departure and arrival times, so a refresh resumes at the same moment and no phone arrives early.
