import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Vec3 } from './geometry';
import { drawBlob, drawHalo, useCanvasTexture } from './textures';

export interface SeatItem {
  id: string;
  position: Vec3;
  type: 'standard' | 'premium' | 'vip' | 'accessible';
  state: 'available' | 'selected' | 'booked' | 'highlighted';
}

const FABRIC = { standard: '#666972', premium: '#46609a', vip: '#7a529a', accessible: '#3a7a72' };
const TAG = { standard: '#c9cdd6', premium: '#5b9dff', vip: '#c98bff', accessible: '#3fe0cc' };
const STATE = { selected: '#12c08a', booked: '#5a2430', highlighted: '#f5a623' };

interface Part {
  key: string;
  geometry: THREE.BufferGeometry;
  offsets: Vec3[];
  paint: (s: SeatItem, hovered: boolean) => string;
  clickable?: boolean;
  glow?: boolean;
  /** Only these seats get this part (recliner footrests, for example). Never use on a clickable part. */
  only?: (s: SeatItem) => boolean;
  /** Surface finish. */
  rough?: number;
  metal?: number;
}

function fabric(s: SeatItem, hovered: boolean) {
  const base = s.state === 'available' ? FABRIC[s.type] : STATE[s.state];
  return hovered && s.state !== 'booked' ? '#a9b0bd' : base;
}

function makeParts(): Part[] {
  const box = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 2, r);
  return [
    { key: 'back', geometry: box(0.54, 0.62, 0.15, 0.06), offsets: [[0, 0.76, 0.27]], paint: fabric, clickable: true, rough: 0.8 },
    // plastic shell on the back of the seat: it is what you see from the row behind
    { key: 'shell', geometry: box(0.42, 0.46, 0.03, 0.02), offsets: [[0, 0.74, 0.36]], paint: s => (s.state === 'booked' ? '#2a1b1f' : '#1b1c21'), rough: 0.35 },
    { key: 'head', geometry: box(0.5, 0.17, 0.19, 0.07), offsets: [[0, 1.08, 0.29]], paint: fabric, clickable: true, rough: 0.8 },
    { key: 'cushion', geometry: box(0.5, 0.14, 0.48, 0.05), offsets: [[0, 0.45, 0]], paint: fabric, clickable: true, rough: 0.8 },
    { key: 'arms', geometry: box(0.09, 0.09, 0.5, 0.035), offsets: [[-0.31, 0.63, 0.05], [0.31, 0.63, 0.05]], paint: () => '#26272c', rough: 0.4, metal: 0.3 },
    // cup holder on each armrest
    { key: 'cup', geometry: new THREE.CylinderGeometry(0.05, 0.04, 0.05, 14), offsets: [[-0.31, 0.7, -0.08], [0.31, 0.7, -0.08]], paint: () => '#0c0c0e', rough: 0.3 },
    // recliners: a footrest and a side console
    { key: 'foot', geometry: box(0.44, 0.09, 0.34, 0.04), offsets: [[0, 0.27, -0.36]], paint: s => (s.state === 'booked' ? '#3d1a21' : '#2b2030'), only: s => s.type === 'vip', rough: 0.5 },
    { key: 'base', geometry: new THREE.BoxGeometry(0.46, 0.38, 0.34), offsets: [[0, 0.19, 0.1]], paint: () => '#17181c' },
    // small tag on the back of the headrest, so seat class reads from behind
    {
      key: 'tag', geometry: new THREE.BoxGeometry(0.16, 0.035, 0.012), offsets: [[0, 1.08, 0.39]], glow: true,
      paint: s => s.state === 'available' ? TAG[s.type] : s.state === 'booked' ? '#7a2b33' : '#ffffff',
    },
  ];
}

function PartMesh({ part, seats: all, hoveredId }: { part: Part; seats: SeatItem[]; hoveredId: string | null }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const seats = useMemo(() => (part.only ? all.filter(part.only) : all), [all, part]);
  const per = part.offsets.length;
  const count = seats.length * per;

  useLayoutEffect(() => {
    const mesh = ref.current!;
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    seats.forEach((s, i) => part.offsets.forEach((o, k) => {
      const n = i * per + k;
      mesh.setMatrixAt(n, m.makeTranslation(s.position[0] + o[0], s.position[1] + o[1], s.position[2] + o[2]));
      mesh.setColorAt(n, c.set(part.paint(s, s.id === hoveredId)));
    }));
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [seats, hoveredId, part, per]);

  return (
    <instancedMesh key={count} ref={ref} name={part.key} args={[part.geometry, undefined, count]}
      userData={{ clickable: part.clickable }}>
      {part.glow ? <meshBasicMaterial toneMapped={false} /> : <meshStandardMaterial roughness={part.rough ?? 0.92} metalness={part.metal ?? 0} />}
    </instancedMesh>
  );
}

/** A soft dark patch under every seat, so they sit on the floor instead of floating above it. */
function SeatShadows({ seats }: { seats: SeatItem[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const blob = useCanvasTexture(64, drawBlob, [1, 1], false);
  const geometry = useMemo(() => new THREE.PlaneGeometry(0.95, 1.05).rotateX(-Math.PI / 2), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    seats.forEach((s, i) => ref.current!.setMatrixAt(i, m.makeTranslation(s.position[0], s.position[1] + 0.015, s.position[2] + 0.1)));
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [seats]);
  return (
    <instancedMesh key={seats.length} ref={ref} args={[geometry, undefined, seats.length]} raycast={() => null} renderOrder={1}>
      <meshBasicMaterial map={blob} transparent opacity={0.65} depthWrite={false} toneMapped={false} />
    </instancedMesh>
  );
}

/** A glow on the floor under the seats you picked (green) and the suggested best seats (amber). */
function SeatHalos({ seats }: { seats: SeatItem[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const glow = useCanvasTexture(64, drawHalo, [1, 1], false);
  const geometry = useMemo(() => new THREE.PlaneGeometry(1.5, 1.6).rotateX(-Math.PI / 2), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const lit = useMemo(() => seats.filter(s => s.state === 'selected' || s.state === 'highlighted'), [seats]);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const m = new THREE.Matrix4(), c = new THREE.Color();
    lit.forEach((s, i) => {
      ref.current!.setMatrixAt(i, m.makeTranslation(s.position[0], s.position[1] + 0.025, s.position[2] + 0.05));
      ref.current!.setColorAt(i, c.set(s.state === 'selected' ? '#18e0a0' : '#ffb13b'));
    });
    ref.current.instanceMatrix.needsUpdate = true;
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [lit]);
  if (lit.length === 0) return null;
  return (
    <instancedMesh key={lit.length} ref={ref} args={[geometry, undefined, lit.length]} raycast={() => null} renderOrder={2}>
      <meshBasicMaterial map={glow} transparent opacity={0.75} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
    </instancedMesh>
  );
}

/** Every seat in the hall, drawn with a handful of instanced meshes instead of thousands of objects. */
export function Seats({ seats, hoveredId, onHover, onPick }: {
  seats: SeatItem[]; hoveredId: string | null;
  onHover: (id: string | null) => void; onPick: (id: string) => void;
}) {
  const parts = useMemo(makeParts, []);
  useEffect(() => () => { parts.forEach(p => p.geometry.dispose()); document.body.style.cursor = 'auto'; }, [parts]);

  const seatAt = (e: ThreeEvent<PointerEvent | MouseEvent>) =>
    e.object.userData.clickable && e.instanceId !== undefined ? seats[e.instanceId] : undefined;

  return (
    <group
      onClick={e => {
        const s = seatAt(e);
        if (!s) return;
        e.stopPropagation();
        if (e.delta <= ((e.nativeEvent as PointerEvent).pointerType === 'touch' ? 12 : 4)) onPick(s.id); // larger movement means it was a drag
      }}
      onPointerMove={e => {
        const s = seatAt(e);
        if (!s) return;
        e.stopPropagation();
        document.body.style.cursor = s.state === 'booked' ? 'not-allowed' : 'pointer';
        if (s.id !== hoveredId) onHover(s.id);
      }}
      onPointerOut={() => { document.body.style.cursor = 'auto'; onHover(null); }}
    >
      <SeatShadows seats={seats} />
      <SeatHalos seats={seats} />
      {parts.map(p => <PartMesh key={p.key} part={p} seats={seats} hoveredId={hoveredId} />)}
    </group>
  );
}
