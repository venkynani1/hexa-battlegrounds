# Operation Coimbatore — build notes, accuracy, performance, deployment

## What it is
A second map for Hexaware Battlegrounds. The host picks **Operation Siruseri** (the original Chennai campus) or
**Operation Coimbatore** when creating an event. Both run on the same engine, database and hosting; each event only
ever sees its own map (database views filtered by the event's `campus` setting).

| Part | Where |
|---|---|
| Geographic pipeline (OpenStreetMap + SRTM → game assets) | `geo/extract.py`, `geo/build.py` → `public/maps/coimbatore/` |
| Places, links, zone, landmarks | `content/coimbatore.mjs` |
| Challenge bank (68, all three roles) | `content/missions-coimbatore.mjs` |
| Database | `supabase/migrations/1000_campus.sql`, `1001_coimbatore_content.sql` (generated), `1002_coimbatore_demo.sql` |
| 3D city | `src/three/city.ts` (inside the existing `WorldScene`) |
| 2D maps | `src/components/CityLayers.tsx` (captain's map, minimap, fallback map) |
| 5th-floor finale arena | `src/components/ArenaFive.tsx` |
| Host map choice / preview | `src/pages/Host.tsx`, `/preview/coimbatore`, `/demo?map=coimbatore` |

## Geographic accuracy
**Verified from OpenStreetMap (ODbL):**
- the map centre (OSM way 171990123, "KGISL India Land", crossed by CHIL-SEZ Road: 11.10309 N, 76.98776 E)
- every mission node's coordinate (the OSM object id is listed next to each node in `content/coimbatore.mjs`)
- roads (86,309 ways, 1,577 tertiary and above drawn citywide), flyovers (`bridge=yes`), rail, rivers, 318 lakes and ponds,
  land use and 167,161 building footprints
- terrain: SRTM 1-arc-second elevation (136–2,056 m inside the square)

The landmark check: Saravanampatti, Keeranatham, India Land (CHIL SEZ), KGISL, TIDEL Park, Kalapatti, Ganapathy,
Peelamedu, Prozone Mall, Brookefields Mall, Fun Republic Mall, RS Puram, Gandhipuram, Coimbatore airport, Coimbatore
Junction, Ukkadam, Singanallur, Thudiyalur, Perur, Sulur, Kovilpalayam, Annur, Karamadai, Marudhamalai, Ukkadam,
Singanallur and Valankulam lakes all fall inside the 28 km square and are placed on their OSM coordinates.
Avinashi, Sathy, Mettupalayam and Trichy roads are drawn from OSM. Not found by name in OSM and therefore not placed:
"CHIL SEZ IT Park" as a separate site (it is the same CHIL-SEZ campus as India Land), Periyanaickenpalayam as a place node.

**Artistic approximations (not surveyed):**
- **Tower D's position** — OSM does not tag it; it is placed on a large unnamed footprint inside the campus polygon
  (OSM way 236700279). The tower model, the "SDB" forecourt nodes and the other landmark models are silhouettes, not
  surveys. No interiors, entrances or security arrangements are modelled.
- **Building heights** — 799 footprints have a height or level count in OSM; 166,188 use an estimate by building type
  and footprint size (house 7 m, apartments 18 m, office 24 m …, see `ESTIMATES` in `geo/build.py`). All heights are
  drawn ×2 (landmarks more) and hills ×1.2 so the city reads from a drone camera; plains below 520 m are drawn flat.
- **Valankulam Lake** is OSM's "Valaan Kulam" polygon beside Valankulam Bypass Road.
- **The 5th-floor arena** is fictional (panoramic skyline, squad panels) — not the real office.

## Gameplay scaling
Speeds, ranges and timings are the same normalised numbers as Siruseri, so 1 h / 1½ h / 2 h events pace the same.
The map is 56 km across, so travel is virtual and fast (crossing the map takes about as long as crossing the Siruseri
campus). Zone stages: 50 km (whole map) → 15 km → 7 km → 2.5 km → 1.1 km (India Land) → 340 m (Tower D), then the
finale in the 5th-floor arena. There are no walk-in buildings or lockdowns on the city map; everything else (roles,
private clues, captain-only actions, loot, guns, airdrops, alliances, recovery, the autopilot, help desk) is unchanged.

## Performance (measured in headless Chromium with software WebGL — not a real phone)
| View | Draw calls | Triangles (all passes) |
|---|---|---|
| Siruseri, follow camera | 234 | 360 k |
| Coimbatore, follow camera (balanced) | 152 | 386 k |
| Coimbatore, zoomed-out follow | 215 | 449 k |
| Coimbatore, projector wide shot | 210 | 653 k |

Measures taken: streamed 2 km building tiles (9 around the camera on low/balanced, 25 on high), far city as density
blocks that hide where detail is loaded, no shadow casting from city buildings/trees, coarser terrain on low quality,
instanced trees/tanks/lamps/traffic. Assets: 7.4 MB static, loaded lazily (base 0.8 MB, tiles ~7 KB each).
**Real-device frame rates have not been measured** — check one mid-range Android and one iPhone with Settings → Show
frame rate before the event; lower the quality preset if it drops below 30 FPS.

## Tests
`npm test` — 121 tests, including `tests/coimbatore.test.mjs`: each campus sees only its own places; a whole Coimbatore
match runs on the autopilot from boarding to results with no autopilot errors; squads, airdrops and loot only ever use
Coimbatore places; the zone ends on Tower D; Coimbatore challenges never appear at Siruseri; a Siruseri event in the
same database is untouched. Browser checks: preview page (3D and 2D), Coimbatore demo match on the projector
(gate → flight → drop → play → finale arena) and on a phone.

## Deployment and rollback
1. Run `hexa-final-update.sql` in the Neon SQL Editor (cobalt-prism, branch `main`). It is backward compatible: the
   live Siruseri site keeps working before and after.
2. When you approve, merge the `operation-coimbatore` branch into `main`; Vercel deploys both sites.
3. Roll back the site: redeploy the previous production deployment in Vercel (Instant Rollback).
   Roll back the database (rarely needed): `docs/coimbatore-rollback.sql`.

Licences and sources: `geo/ATTRIBUTION.md`. Map screens show "Map data © OpenStreetMap contributors".
