import React, { useCallback, useMemo, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useThree, useFrame } from '@react-three/fiber';
import { Html, Text, Line } from '@react-three/drei';
import type { ParsedCave, ViewerOptions, StationLabel, Segment, Scrap, SectionMask } from '@shared/types';
import { isHosted } from '@shared/utils/hosted';
import { isStationPoint } from '@shared/utils/stationInteraction';
import { legPalette, legShadingOf } from '@shared/utils/legShading';

// ─── Helpers ──────────────────────────────────────────────────────────────────
const CYL_UP = new THREE.Vector3(0, 1, 0);

// ─── Components ───────────────────────────────────────────────────────────────

export const Stations = React.memo(({ cave, options: o, hidden }: { cave: ParsedCave, options: ViewerOptions, hidden?: SectionMask | null }) => {
  const geos = useMemo(() => {
    const hosted = isHosted();
    let numPoly = 0, numSplay = 0;
    for (let i = 0; i < cave.stations.length; i++) {
      if (hidden?.stations[i]) continue;
      if (isStationPoint(cave.stationLabels?.[i], hosted)) numPoly++;
      else numSplay++;
    }

    const pP = new Float32Array(numPoly * 3);
    const pS = new Float32Array(numSplay * 3);
    let idxP = 0, idxS = 0;

    for (let i = 0; i < cave.stations.length; i++) {
      if (hidden?.stations[i]) continue;
      const s = cave.stations[i];
      if (isStationPoint(cave.stationLabels?.[i], hosted)) {
        pP[idxP++] = s.x; pP[idxP++] = s.z; pP[idxP++] = -s.y;
      } else {
        pS[idxS++] = s.x; pS[idxS++] = s.z; pS[idxS++] = -s.y;
      }
    }
    const gP = new THREE.BufferGeometry();
    gP.setAttribute('position', new THREE.BufferAttribute(pP, 3));
    const gS = new THREE.BufferGeometry();
    gS.setAttribute('position', new THREE.BufferAttribute(pS, 3));
    const fixedPositions = cave.stationLabels.filter((label, i) => label.isFixed && !hidden?.stations[i]).flatMap(label => [label.pos.x, label.pos.z, -label.pos.y])
    const fixedGeo = new THREE.BufferGeometry()
    fixedGeo.setAttribute('position', new THREE.Float32BufferAttribute(fixedPositions, 3))
    return { polyGeo: gP, splayGeo: gS, fixedGeo };
  }, [cave, hidden]);

  useEffect(() => {
    return () => {
      geos.polyGeo.dispose();
      geos.splayGeo.dispose();
      geos.fixedGeo.dispose();
    }
  }, [geos]);

  if (!o.showStations && !o.showSplay && !o.showFixedStations) return null;

  return (
    <group renderOrder={12}>
      {o.showFixedStations && <points geometry={geos.fixedGeo}>
        <pointsMaterial color="#fbbf24" size={9} sizeAttenuation={false} depthTest={true} />
      </points>}
      {o.showSplay && (
        <points geometry={geos.splayGeo}>
          <pointsMaterial color={o.colorStations} size={2} sizeAttenuation={false} depthTest={true} />
        </points>
      )}
      {o.showStations && (
        <points geometry={geos.polyGeo}>
          <pointsMaterial color={o.colorStations} size={5} sizeAttenuation={false} depthTest={true} />
        </points>
      )}
    </group>
  );
});

export const StationLabels = React.memo(({ cave, showNames, showAltitudes, options: o, hidden }: { cave: ParsedCave; showNames: boolean; showAltitudes: boolean, options: ViewerOptions, hidden?: SectionMask | null }) => {
  if (!showNames && !showAltitudes) return null;
  if (!cave.stationLabels?.length) return null;
  // A hosted viewer names only the points it takes for stations.
  const hosted = isHosted();
  const shown = hidden || hosted
    ? cave.stationLabels.filter((label: StationLabel, i: number) => !hidden?.stations[i] && (!hosted || isStationPoint(label, true)))
    : cave.stationLabels;
  const maxLabels = shown.length > 500 ? 50 : 100;
  const labels = shown.length > maxLabels
    ? shown.filter((_: any, i: number) => i % Math.ceil(shown.length / maxLabels) === 0)
    : shown;
  const scale = o.stationLabelScale ?? 1;

  const baseAlt = cave.stationLabels?.[0]?.altitude ?? (cave.stations?.[0] ? (cave.stations[0].z + (cave.centerOffset?.z || 0)) : 0);
  const isRel = o.altitudeMode === 'relative';
    
  return (
    <>
      {labels.map((sl: StationLabel, i: number) => {
        const displayAlt = isRel ? (sl.altitude - baseAlt) : sl.altitude;
        const sign = (isRel && displayAlt > 0) ? '+' : '';
        return (
          <Html key={i} position={[sl.pos.x, sl.pos.z + 0.8, -sl.pos.y]}
            style={{ pointerEvents: 'none', whiteSpace: 'nowrap' }} occlude={false}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', userSelect: 'none' }}>
              {showNames && sl.name !== '' && (
                <span style={{ fontSize: `${9 * scale}px`, fontFamily: '"LochViewer Inter", monospace', color: o.colorStationNames, fontWeight: 600, textShadow: '0 0 3px #000,0 0 6px #000', lineHeight: 1.2 }}>
                  {o.stationLabelMode === 'gps' && !__LV_LIBRARY__ && !isHosted()
                    ? sl.gps ? `${sl.gps.lat.toFixed(6)}, ${sl.gps.lon.toFixed(6)}` : '—'
                    : o.stationLabelMode === 'short' ? sl.name.split('@')[0].split('.').pop()
                      : o.stationLabelMode === 'full' ? sl.qualifiedName || sl.fullLabel || sl.name : sl.name}
                </span>
              )}
              {showAltitudes && sl.name !== '' && (
                <span style={{ fontSize: `${8 * scale}px`, fontFamily: '"LochViewer Inter", monospace', color: o.colorStationAlt, textShadow: '0 0 3px #000,0 0 5px #000', lineHeight: 1.2 }}>
                  {sign}{displayAlt.toFixed(1)} m{isRel ? ' (rel)' : ''}
                </span>
              )}
            </div>
          </Html>
        );
      })}
    </>
  );
});

export const CaveLegs = React.memo(({ cave, showSplay, options: o, clippingPlanes, isMoving, isLargeModel, hidden }: { cave: ParsedCave; showSplay: boolean; options: ViewerOptions, clippingPlanes?: THREE.Plane[], isMoving?: boolean, isLargeModel?: boolean, hidden?: SectionMask | null }) => {
  // The colours are worked out over every passage leg, so hiding a survey leaves the others' alone.
  const allCaveLegs = useMemo(() => cave.segments.filter((s: Segment) => s.type === 'cave'), [cave]);
  const shading = legShadingOf(o);
  const palette = useMemo(() => legPalette(cave, allCaveLegs, shading), [cave, allCaveLegs, shading]);
  const shown = useCallback((s: Segment, i: number) => !hidden?.segments[i], [hidden]);
  const caveLegs = useMemo(() => {
    const out: { seg: Segment; leg: number }[] = [];
    let leg = 0;
    cave.segments.forEach((s: Segment, i: number) => {
      if (s.type !== 'cave') return;
      if (shown(s, i)) out.push({ seg: s, leg });
      leg++;
    });
    return out;
  }, [cave, shown]);
  const splayLegs = useMemo(() => cave.segments.filter((s: Segment, i: number) => s.type === 'splay' && shown(s, i)), [cave, shown]);
  const surfaceLegs = useMemo(() => cave.segments.filter((s: Segment, i: number) => s.type === 'surface' && shown(s, i)), [cave, shown]);

  const points = useMemo(() => {
    const pts: number[] = [];
    const colors: number[] = [];

    caveLegs.forEach(({ seg, leg }) => {
      pts.push(seg.from.x, seg.from.z, -seg.from.y);
      pts.push(seg.to.x, seg.to.z, -seg.to.y);
      
      if (palette) {
        const c1 = palette.colorAt(leg, 0);
        const c2 = palette.colorAt(leg, 1);
        colors.push(c1.r, c1.g, c1.b, c2.r, c2.g, c2.b);
      }
    });
    
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    if (palette) {
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    }
    return geo;
  }, [caveLegs, palette]);

  const lineGeometry = (legs: Segment[]) => {
    const pts: number[] = [];
    legs.forEach(seg => {
      pts.push(seg.from.x, seg.from.z, -seg.from.y);
      pts.push(seg.to.x, seg.to.z, -seg.to.y);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return geo;
  };
  const splayPoints = useMemo(() => lineGeometry(splayLegs), [splayLegs]);
  const surfacePoints = useMemo(() => lineGeometry(surfaceLegs), [surfaceLegs]);

  useEffect(() => {
    return () => {
      points.dispose();
    };
  }, [points]);

  useEffect(() => {
    return () => {
      splayPoints.dispose();
    };
  }, [splayPoints]);

  useEffect(() => () => { surfacePoints.dispose(); }, [surfacePoints]);

  return (
    <group renderOrder={10}>
      {o.showCenterline !== false && <lineSegments geometry={points}>
        {/* A material is built for drawing with or without colours per point: switching between
            the two takes a new one. */}
        <lineBasicMaterial 
          key={palette ? 'shaded' : 'flat'}
          color={palette ? o.colorTraverse : (o.colorTraverseTube ?? o.colorTraverse)} 
          vertexColors={palette !== null} 
          clippingPlanes={clippingPlanes}
          transparent={false}
          depthTest={true}
        />
      </lineSegments>}
      {showSplay && splayLegs.length > 0 && (!isMoving || !isLargeModel) && (
        <lineSegments geometry={splayPoints}>
          <lineBasicMaterial color={o.colorSplay} transparent opacity={0.45} depthTest={true} />
        </lineSegments>
      )}
      {o.showSurfaceLegs && surfaceLegs.length > 0 && (
        <lineSegments geometry={surfacePoints}>
          <lineBasicMaterial color={o.colorTerrainWire} transparent opacity={0.8} depthTest={true} clippingPlanes={clippingPlanes} />
        </lineSegments>
      )}
    </group>
  );
});

/** `pointer` is what the click was made with: 'mouse', 'touch' or 'pen'. */
export type EntranceClick = (station: number, label: string, pointer: string) => void

export const EntranceMarkers = React.memo(({ cave, options: o, hidden, onEntranceClick }: { cave: ParsedCave, options: ViewerOptions, hidden?: SectionMask | null, onEntranceClick?: EntranceClick }) => {
  const pointer = useRef('mouse');
  if (!o.showEntrances) return null;
  // A viewer driven by a host marks only the entrances the file flags; the application by itself
  // also takes a station for one by its name.
  const entrances = cave.stationLabels
    .map((label: StationLabel, index: number) => ({ ent: label, index }))
    .filter(({ ent, index }) => (o.entrancesFromFile ? ent.fileEntrance : ent.isEntrance) && !hidden?.stations[index]);
  
  return (
    <group>
      {entrances.map(({ ent, index }, i) => (
        <group key={i} position={[ent.pos.x, ent.pos.z, -ent.pos.y]}>
          <Html center occlude={false}>
            <div
              className={onEntranceClick ? 'lv-entrance-marker' : undefined}
              onPointerDown={onEntranceClick ? event => { pointer.current = event.pointerType || 'mouse' } : undefined}
              onClick={onEntranceClick ? event => { event.stopPropagation(); onEntranceClick(index, ent.name, pointer.current) } : undefined}
              style={{
              background: '#ef4444',
              color: 'white',
              padding: '2px 6px',
              borderRadius: '10px',
              fontSize: '10px',
              fontWeight: 'bold',
              whiteSpace: 'nowrap',
              border: '2px solid white',
              boxShadow: '0 2px 4px rgba(0,0,0,0.3)'
            }}>
              {ent.name}
            </div>
          </Html>
        </group>
      ))}
    </group>
  );
});

export const Character3D = React.memo(({ pos, pose, clippingPlanes }: { pos: [number, number, number], pose: 'standing' | 'crawling', clippingPlanes?: THREE.Plane[] }) => {
  const isStanding = pose === 'standing'
  
  return (
    <group position={pos}>
      {/* Svetlo jaskyniara - aby bol viditeľný v tme */}
      <pointLight position={isStanding ? [0, 1.6, 0.2] : [0, 0.4, 0.4]} intensity={0.6} distance={10} color="#fffec8" />
      
      {/* Telo / Kombinéza */}
      <mesh position={isStanding ? [0, 1.2, 0] : [0, 0.15, -0.4]}>
        <boxGeometry args={isStanding ? [0.38, 0.6, 0.2] : [0.35, 0.3, 1.1]} />
        <meshStandardMaterial color="#ef4444" emissive="#220000" clippingPlanes={clippingPlanes} />
      </mesh>
      
      {/* Nohy */}
      {isStanding && (
        <mesh position={[0, 0.45, 0]}>
          <boxGeometry args={[0.3, 0.9, 0.18]} />
          <meshStandardMaterial color="#ef4444" emissive="#220000" clippingPlanes={clippingPlanes} />
        </mesh>
      )}

      {/* Hlava / Prilba */}
      <mesh position={isStanding ? [0, 1.6, 0] : [0, 0.35, 0.1]}>
        <sphereGeometry args={[0.12, 16, 12]} />
        <meshStandardMaterial color="#fbbf24" clippingPlanes={clippingPlanes} />
      </mesh>

      {/* Čelovka (Glow) */}
      <mesh position={isStanding ? [0, 1.65, 0.12] : [0, 0.4, 0.22]}>
        <boxGeometry args={[0.08, 0.05, 0.05]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
    </group>
  );
});

export const ManualConnection = React.memo(({ p1, p2 }: { p1: {x:number, y:number, z:number}, p2: {x:number, y:number, z:number} }) => {
  if (!p1 || !p2 || isNaN(p1.x) || isNaN(p1.y) || isNaN(p1.z) || isNaN(p2.x) || isNaN(p2.y) || isNaN(p2.z)) {
    return null;
  }

  const points = useMemo(() => [
    new THREE.Vector3(p1.x, p1.z, -p1.y),
    new THREE.Vector3(p2.x, p2.z, -p2.y)
  ], [p1, p2]);
  
  const dist = points[0].distanceTo(points[1]);
  const mid = points[0].clone().add(points[1]).multiplyScalar(0.5);

  return (
    <group>
      <Line points={points} color="#f87171" lineWidth={3} />
      <Html position={[mid.x, mid.y + 0.5, mid.z]}>
        <div style={{ background: 'rgba(0,0,0,0.7)', color: 'white', padding: '2px 6px', borderRadius: '4px', fontSize: '12px' }}>
          {dist.toFixed(2)} m
        </div>
      </Html>
    </group>
  );
});

// Presses pass through the ring to the drawing surface beneath, where stations are picked: the
// ring sits exactly over the station it marks. `Html`'s own `pointerEvents` option reaches only an
// element drawn with `transform`, so it is set on the element's style instead.
const MARK_STYLE: React.CSSProperties = { pointerEvents: 'none' };

/** The one station a host marked: a ring drawn over it, above everything else. */
export const StationMark = React.memo(({ cave, station }: { cave: ParsedCave; station: number }) => {
  const label = cave.stationLabels[station];
  if (!label) return null;
  return (
    <Html position={[label.pos.x, label.pos.z, -label.pos.y]} center occlude={false} zIndexRange={[60, 50]}
      style={MARK_STYLE}>
      <div className="lv-station-mark" aria-hidden="true" />
    </Html>
  );
});
