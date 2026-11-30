// /preview/:campus — the host explores a whole map before the event. Nothing here touches a live event:
// it only reads the public map data. 3D drone view (drag to turn, pinch/scroll to zoom, tap a place to fly there),
// the 2D tactical map, and the safe-zone stages drawn on both.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMapData } from '../lib/game';
import { opsOf } from '../lib/campus';
import { OSM_CREDIT } from '../components/CityLayers';
import type { WorldScene, WorldState } from '../three/world';

const World3D = lazy(() => import('../three/World3D'));
const BigMap = lazy(() => import('./BigMap'));
const SIR_RADII = [0.9, 0.5, 0.36, 0.24, 0.14, 0.035];

export default function Preview() {
  const { campus: c } = useParams();
  const campus = c === 'coimbatore' ? 'coimbatore' : 'siruseri';
  const O = opsOf(campus);
  const map = useMapData(0, campus);
  const [view, setView] = useState<'3d' | '2d'>('3d');
  const [stage, setStage] = useState(0);
  const [at, setAt] = useState<string | null>(null);
  const [zoom, setZoom] = useState(campus === 'coimbatore' ? 2.2 : 1.6);
  const scene = useRef<WorldScene | null>(null);
  const finalId = campus === 'coimbatore' ? 'cbt_d5' : 'tr14';
  const fin = map?.locations.find((l) => l.id === finalId);
  const radii = SIR_RADII; // the same circle sizes on both maps (normalised)
  // the stage circles as the game draws them (centred on the final destination for the preview)
  const circle = fin ? [fin.x, fin.y, radii[stage]] : null;
  // Coimbatore's finale is up on Tower D's 5th floor: open the drone over the fountain plaza in front of it
  const place = map?.locations.find((l) => l.id === (at || (campus === 'coimbatore' ? 'cbt_plaza' : finalId))) || fin;
  const state: WorldState = useMemo(() => ({
    squads: [],
    focus: place ? { x: place.x, y: place.y } : null,
    zone: circle ? { cur: circle, next: stage < 5 && fin ? [fin.x, fin.y, radii[stage + 1]] : null } : null,
    highlight: at,
  }), [place?.id, stage, map]);
  useEffect(() => { scene.current?.setZoom(zoom); }, [zoom]);
  if (!map) return <div className="world-loading">Loading {O.op}…</div>;
  const groups = campus === 'coimbatore'
    ? [...(map.buildings || []).map((b) => ({ name: b.name, items: map.locations.filter((l) => l.building === b.id && l.kind !== 'stairs').map((l) => ({ id: l.id, name: l.name })) })),
       { name: 'Around the campus', items: map.locations.filter((l) => !l.building && l.kind !== 'start').map((l) => ({ id: l.id, name: l.name })) }]
    : [{ name: 'Places', items: map.locations.filter((l) => l.kind !== 'start' && !(l.level || 0)).map((l) => ({ id: l.id, name: l.name })) }];
  return (
    <div className="preview">
      <header className="pv-bar">
        <div className="col" style={{ gap: 0 }}><b>{O.op} · map preview</b><small className="muted">Nothing here affects a live event.</small></div>
        <div className="row wrap" style={{ gap: 6 }}>
          <button className={`btn sm ${view === '3d' ? 'primary' : 'ghost'}`} onClick={() => setView('3d')}>3D drone</button>
          <button className={`btn sm ${view === '2d' ? 'primary' : 'ghost'}`} onClick={() => setView('2d')}>2D tactical map</button>
          <span className="pv-stage">Safe zone
            {radii.map((r, i) => <button key={i} className={`btn xs ${stage === i ? 'gold' : 'ghost'}`} onClick={() => setStage(i)} title={`${(r * (campus === 'coimbatore' ? 56 : 1.6)).toFixed(campus === 'coimbatore' ? 1 : 2)} km radius`}>{i + 1}</button>)}
          </span>
          {view === '3d' && <span className="pv-stage">Zoom <button className="btn xs ghost" onClick={() => setZoom((z) => Math.max(0.5, z / 1.5))}>＋</button><button className="btn xs ghost" onClick={() => setZoom((z) => Math.min(9, z * 1.5))}>－</button></span>}
        </div>
      </header>
      <div className="pv-body">
        <aside className="pv-list">
          {groups.map((g) => (
            <div key={g.name}><div className="panel-title" style={{ margin: '8px 0 4px' }}>{g.name}</div>
              {g.items.map((n) => <button key={n.id} className={`pv-item ${at === n.id ? 'on' : ''}`} onClick={() => { setAt(n.id); setView('3d'); }}>{n.id === finalId ? '🏁 ' : ''}{n.name}</button>)}
            </div>
          ))}
          {campus === 'coimbatore' && <p className="muted" style={{ fontSize: 11 }}>{OSM_CREDIT}. Tower D's position inside India Land Tech Park is approximate.</p>}
        </aside>
        <main className="pv-stagearea">
          <Suspense fallback={<div className="world-loading">Loading…</div>}>
            {view === '3d'
              ? <World3D map={map} state={state} mode="follow" zoom={zoom} sceneRef={scene} />
              : <BigMap map={map} me={place ? [place.x, place.y] : null} yaw={0} squads={[]} zone={{ cur: circle, next: null, stage }} red={null} drops={[]}
                  marker={null} setMarker={() => {}} onRun={() => {}} canRun={false} speed={1} onClose={() => setView('3d')} title={`${O.op} · tactical map`} />}
          </Suspense>
        </main>
      </div>
    </div>
  );
}
