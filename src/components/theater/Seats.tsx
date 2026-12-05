import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Vec3 } from './geometry';

export interface SeatItem {
  id: string;
  position: Vec3;
  type: 'standard' | 'premium' | 'vip' | 'accessible';
  state: 'available' | 'selected' | 'booked' | 'highlighted';
}

const FABRIC = { standard: '#5a5c63', premium: '#40567f', vip: '#684a80', accessible: '#356c66' };
const TAG = { standard: '#c9cdd6', premium: '#5b9dff', vip: '#c98bff', accessible: '#3fe0cc' };
const STATE = { selected: '#12c08a', booked: '#4c1f25', highlighted: '#f5a623' };

interface Part {
  key: string;
  geometry: THREE.BufferGeometry;
  offsets: Vec3[];
  paint: (s: SeatItem, hovered: boolean) => string;
  clickable?: boolean;
  glow?: boolean;
}

function fabric(s: SeatItem, hovered: boolean) {
  const base = s.state === 'available' ? FABRIC[s.type] : STATE[s.state];
  return hovered && s.state !== 'booked' ? '#a9b0bd' : base;
}

function makeParts(): Part[] {
  const box = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 2, r);
  return [
    { key: 'back', geometry: box(0.54, 0.62, 0.15, 0.06), offsets: [[0, 0.76, 0.27]], paint: fabric, clickable: true },
    { key: 'head', geometry: box(0.5, 0.17, 0.19, 0.07), offsets: [[0, 1.08, 0.29]], paint: fabric, clickable: true },
    { key: 'cushion', geometry: box(0.5, 0.14, 0.48, 0.05), offsets: [[0, 0.45, 0]], paint: fabric, clickable: true },
    { key: 'arms', geometry: box(0.09, 0.09, 0.5, 0.035), offsets: [[-0.31, 0.63, 0.05], [0.31, 0.63, 0.05]], paint: () => '#26272c' },
    { key: 'base', geometry: new THREE.BoxGeometry(0.46, 0.38, 0.34), offsets: [[0, 0.19, 0.1]], paint: () => '#17181c' },
    // small tag on the back of the headrest, so seat class reads from behind
    {
      key: 'tag', geometry: new THREE.BoxGeometry(0.16, 0.035, 0.012), offsets: [[0, 1.08, 0.39]], glow: true,
      paint: s => s.state === 'available' ? TAG[s.type] : s.state === 'booked' ? '#7a2b33' : '#ffffff',
    },
  ];
}

function PartMesh({ part, seats, hoveredId }: { part: Part; seats: SeatItem[]; hoveredId: string | null }) {
  const ref = useRef<THREE.InstancedMesh>(null);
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
      {part.glow ? <meshBasicMaterial toneMapped={false} /> : <meshStandardMaterial roughness={0.92} />}
    </instancedMesh>
  );
}

/** Every seat in the hall, drawn with six instanced meshes instead of thousands of objects. */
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
      {parts.map(p => <PartMesh key={p.key} part={p} seats={seats} hoveredId={hoveredId} />)}
    </group>
  );
}
