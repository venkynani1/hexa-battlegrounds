# Operation Coimbatore — data sources and licences

| Data | Source | Licence | Used for |
|---|---|---|---|
| Roads, rail, buildings, water, land use, place names | © OpenStreetMap contributors — Tamil Nadu extract from download.openstreetmap.fr (downloaded 30 Nov 2026); landmark look-ups via the Overpass API mirror at maps.mail.ru | Open Database Licence (ODbL) 1.0 — https://www.openstreetmap.org/copyright | `public/maps/coimbatore/*` (derived database), `content/coimbatore.mjs` coordinates |
| Elevation | SRTM 1-arc-second (NASA / USGS) via the AWS Terrain Tiles open dataset (`elevation-tiles-prod/skadi`) | Public domain | `terrain.bin` |
| Visual references | Concept art supplied by the organiser; Google Maps used only as a visual reference by people, never scraped | — | Style only |

The game shows the credit "Map data © OpenStreetMap contributors" on every Coimbatore map screen.
Because `public/maps/coimbatore/` is a derived database, it stays under the ODbL: anyone may reuse it with the same credit.
No paid API, map tiles, satellite imagery or proprietary 3D models are used.

Rebuild: put `tamil_nadu.osm.pbf` and the four SRTM tiles (N10E076, N10E077, N11E076, N11E077) in `geo/raw/`, then
`python3 geo/extract.py && python3 geo/build.py && node scripts/build-coimbatore.mjs`.
