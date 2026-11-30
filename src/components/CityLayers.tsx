// Operation Coimbatore on the 2D maps (captain's tactical map, minimap, 2D fallback): land use, lakes and rivers,
// highways and arterials, rail and the area names — from the same OpenStreetMap base as the 3D world.
import { memo, useEffect, useState } from 'react';

type Base = { roads: { c: number; p: number[][]; b?: number }[]; rail: { p: number[][] }[]; rivers: { p: number[][] }[];
  water: { p: number[][]; n?: string }[]; land: { k: string; p: number[][] }[] };
type Meta = { places: { name: string; kind: string; u: number; v: number }[]; attribution: string };

let basePromise: Promise<{ base: Base; meta: Meta; paths: Paths }> | null = null;
type Paths = { land: Record<string, string>; water: string; rivers: string; roads: string[]; flyovers: string; rail: string };

const pathOf = (p: number[][], close = false) => 'M' + p.map(([u, v]) => `${(u * 1000).toFixed(1)} ${(v * 1000).toFixed(1)}`).join('L') + (close ? 'Z' : '');

export function loadCityBase() {
  if (!basePromise) basePromise = Promise.all([fetch('/maps/coimbatore/base.json').then((r) => r.json()), fetch('/maps/coimbatore/meta.json').then((r) => r.json())])
    .then(([base, meta]: [Base, Meta]) => {
      const land: Record<string, string> = {};
      for (const l of base.land) land[l.k] = (land[l.k] || '') + pathOf(l.p, true);
      const roads = ['', '', '', '', ''];
      for (const r of base.roads) roads[r.c] += pathOf(r.p);
      return { base, meta, paths: { land, water: base.water.map((w) => pathOf(w.p, true)).join(''), rivers: base.rivers.map((r) => pathOf(r.p)).join(''),
        roads, flyovers: base.roads.filter((r) => r.b && r.c <= 3).map((r) => pathOf(r.p)).join(''), rail: base.rail.map((r) => pathOf(r.p)).join('') } };
    });
  return basePromise;
}

export function useCityBase(on: boolean) {
  const [d, setD] = useState<Awaited<ReturnType<typeof loadCityBase>> | null>(null);
  useEffect(() => { if (on) loadCityBase().then(setD).catch(() => {}); }, [on]);
  return d;
}

const LAND: Record<string, string> = { forest: '#2f5e2b', park: '#4f9a45', farm: '#86924c', grass: '#79a356', ind: '#9b958d', air: '#a9aaa4', res: '#c9b9a3', com: '#d4b59c', scrub: '#8a8a52', quarry: '#b7a58a' };

/**
 * SVG layers in a 0..1000 square (one map width = 1000). `k` is the current zoom (strokes stay readable),
 * `scale` maps the 1000-square into the caller's units (BigMap 1000 → 1; minimap 1 → 0.001).
 */
export const CityLayers = memo(function CityLayers({ k = 1, scale = 1, labels = true, detail = true }: { k?: number; scale?: number; labels?: boolean; detail?: boolean }) {
  const d = useCityBase(true);
  if (!d) return null;
  const { paths, meta } = d;
  const sw = (px: number) => px / Math.max(1, k) / scale;
  return (
    <g transform={scale !== 1 ? `scale(${scale})` : undefined} className="city-layers">
      <rect x={0} y={0} width={1000} height={1000} fill="#6f8f4a" />
      {Object.entries(paths.land).map(([kind, p]) => <path key={kind} d={p} fill={LAND[kind] || '#8a9a5a'} opacity={0.9} />)}
      <path d={paths.water} fill="#2f7fb6" stroke="#9fd3f3" strokeWidth={sw(0.8)} />
      <path d={paths.rivers} fill="none" stroke="#3a8cc4" strokeWidth={sw(1.6)} />
      <path d={paths.rail} fill="none" stroke="#4a3a33" strokeWidth={sw(1.4)} strokeDasharray={`${sw(4)} ${sw(3)}`} />
      {detail && k > 2.5 && <path d={paths.roads[4]} fill="none" stroke="#e9e2d0" strokeWidth={sw(1.1)} strokeLinejoin="round" />}
      <path d={paths.roads[3]} fill="none" stroke="#f1ead8" strokeWidth={sw(1.7)} strokeLinejoin="round" />
      <path d={paths.roads[2]} fill="none" stroke="#ffd98a" strokeWidth={sw(2.4)} strokeLinejoin="round" />
      <path d={paths.roads[1]} fill="none" stroke="#ffbe3d" strokeWidth={sw(3.2)} strokeLinejoin="round" />
      <path d={paths.flyovers} fill="none" stroke="#ff8a3d" strokeWidth={sw(1.2)} />
      {labels && meta.places.filter((p) => p.kind === 'town' || p.kind === 'suburb' || (k > 3 && p.kind !== 'village') || k > 6).map((p) => (
        <text key={`${p.name}${p.u}`} x={p.u * 1000} y={p.v * 1000} fontSize={sw(p.kind === 'town' ? 11 : 8.5)} fill="#fff" stroke="rgba(0,0,0,0.55)" strokeWidth={sw(2.2)}
          paintOrder="stroke" textAnchor="middle" fontWeight={700} style={{ pointerEvents: 'none' }}>{p.name}</text>
      ))}
    </g>
  );
});

export const OSM_CREDIT = 'Map data © OpenStreetMap contributors';
