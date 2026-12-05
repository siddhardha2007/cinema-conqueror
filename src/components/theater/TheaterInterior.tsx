import React, { useEffect, useLayoutEffect, useMemo, useRef, Suspense } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Text } from '@react-three/drei';
import * as THREE from 'three';
import { AISLE_XS, HALL, ROW, SCREEN, SCREEN_CENTER_Y, hasWalkway, rowFloor, rowZ, type Vec3 } from './geometry';

function Label(props: React.ComponentProps<typeof Text>) {
  return <Suspense fallback={null}><Text {...props} /></Suspense>;
}

// --- PROCEDURAL TEXTURES ---
function useCanvasTexture(size: number, draw: (c: CanvasRenderingContext2D, s: number) => void, repeat: [number, number] = [1, 1]) {
  const tex = useMemo(() => {
    const el = document.createElement('canvas');
    el.width = el.height = size;
    draw(el.getContext('2d')!, size);
    const t = new THREE.CanvasTexture(el);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
    t.anisotropy = 8;
    return t;
    // textures are generated once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => () => tex.dispose(), [tex]);
  return tex;
}

/** Dark carpet with a small repeating orange spark. */
function drawCarpet(c: CanvasRenderingContext2D, s: number) {
  c.fillStyle = '#25242b'; c.fillRect(0, 0, s, s);
  for (let i = 0; i < 1800; i++) {
    c.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.2)';
    c.fillRect(Math.random() * s, Math.random() * s, 2, 2);
  }
  c.fillStyle = '#e8742c';
  for (const [x, y] of [[s * 0.25, s * 0.25], [s * 0.75, s * 0.75]]) {
    c.beginPath();
    c.moveTo(x, y - 11); c.lineTo(x + 5, y); c.lineTo(x, y + 11); c.lineTo(x - 5, y);
    c.closePath(); c.fill();
  }
}

/** Vertical fabric ribs for the acoustic walls. */
function drawFabric(c: CanvasRenderingContext2D, s: number) {
  c.fillStyle = '#2d2d31'; c.fillRect(0, 0, s, s);
  for (let x = 0; x < s; x += 4) {
    c.fillStyle = `rgba(255,255,255,${Math.random() * 0.07})`;
    c.fillRect(x, 0, 2, s);
  }
  c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(0, 0, 3, s);
}

/** Soft pool of light: used for wall washes and the beams under the downlights. */
function drawPool(c: CanvasRenderingContext2D, s: number) {
  const g = c.createRadialGradient(s / 2, 0, 0, s / 2, 0, s);
  g.addColorStop(0, 'rgba(255,238,210,0.75)');
  g.addColorStop(0.45, 'rgba(255,230,195,0.2)');
  g.addColorStop(1, 'rgba(255,220,180,0)');
  c.fillStyle = g; c.fillRect(0, 0, s, s);
}
function drawBeam(c: CanvasRenderingContext2D, s: number) {
  const g = c.createLinearGradient(0, 0, 0, s);
  g.addColorStop(0, 'rgba(255,240,215,0.5)');
  g.addColorStop(1, 'rgba(255,240,215,0)');
  c.fillStyle = g; c.fillRect(0, 0, s, s);
}

function Boxes({ items, size, children }: { items: Vec3[]; size: Vec3; children: React.ReactNode }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    items.forEach((p, i) => ref.current!.setMatrixAt(i, m.makeTranslation(...p)));
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [items]);
  return (
    <instancedMesh key={items.length} ref={ref} args={[undefined, undefined, items.length]}>
      <boxGeometry args={size} />
      {children}
    </instancedMesh>
  );
}

/** Hides a wall or ceiling when the camera is outside it. */
function Cutaway({ visibleWhen, children }: { visibleWhen: (p: THREE.Vector3) => boolean; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ camera }) => { if (ref.current) ref.current.visible = visibleWhen(camera.position); });
  return <group ref={ref}>{children}</group>;
}

const DEPTH = HALL.backZ - HALL.frontZ;
const MID_Z = (HALL.backZ + HALL.frontZ) / 2;
const LAMP_X = [-8.8, -4.2, 4.2, 8.8];
const LAMP_Z = [2.2, 7.5, 13, 18.5, 24, 28.5];

function SideWall({ side, fabric, pool }: { side: -1 | 1; fabric: THREE.Texture; pool: THREE.Texture }) {
  const x = side * HALL.halfWidth;
  return (
    <group>
      <mesh position={[x, HALL.ceiling / 2, MID_Z]} rotation={[0, -side * Math.PI / 2, 0]}>
        <planeGeometry args={[DEPTH, HALL.ceiling + 1]} />
        <meshStandardMaterial map={fabric} roughness={1} />
      </mesh>
      {LAMP_Z.map(z => (
        <mesh key={z} position={[x - side * 0.03, HALL.ceiling - 4, z]} rotation={[0, -side * Math.PI / 2, 0]}>
          <planeGeometry args={[4.4, 8]} />
          <meshBasicMaterial map={pool} transparent opacity={0.45} depthWrite={false} blending={THREE.AdditiveBlending} />
        </mesh>
      ))}
      {/* surround speakers, stepping up with the seating */}
      {[5, 9.5, 14, 18.5, 23].map((z, i) => (
        <group key={z} position={[x - side * 0.28, 6.4 + i * 0.75, z]} rotation={[0, 0, side * 0.12]}>
          <mesh><boxGeometry args={[0.5, 0.9, 0.62]} /><meshStandardMaterial color="#141416" roughness={0.55} /></mesh>
          <mesh position={[-side * 0.26, 0, 0]} rotation={[0, -side * Math.PI / 2, 0]}>
            <circleGeometry args={[0.2, 20]} /><meshStandardMaterial color="#2c2c31" roughness={0.4} metalness={0.5} />
          </mesh>
        </group>
      ))}
      {/* exit beside the front floor */}
      <group position={[x - side * 0.06, 0, 6]} rotation={[0, -side * Math.PI / 2, 0]}>
        <mesh position={[0, 1.2, 0]}><planeGeometry args={[1.8, 2.5]} /><meshStandardMaterial color="#0c0c0e" /></mesh>
        <mesh position={[0, 2.8, 0.02]}><planeGeometry args={[0.9, 0.34]} /><meshBasicMaterial color="#12a36d" toneMapped={false} /></mesh>
        <Label position={[0, 2.8, 0.04]} fontSize={0.22} color="#ffffff" anchorX="center" anchorY="middle">EXIT</Label>
      </group>
    </group>
  );
}

function Ceiling({ beam }: { beam: THREE.Texture }) {
  const panels = useMemo<Vec3[]>(() => [-6.5, 0, 6.5].flatMap(x => [5, 10.5, 16, 21.5].map((z): Vec3 => [x, HALL.ceiling - 0.03, z])), []);
  const lamps = useMemo<Vec3[]>(() => LAMP_X.flatMap(x => LAMP_Z.map((z): Vec3 => [x, HALL.ceiling - 0.06, z])), []);
  return (
    <group>
      <mesh position={[0, HALL.ceiling, MID_Z]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[HALL.halfWidth * 2, DEPTH]} />
        <meshStandardMaterial color="#232326" roughness={1} />
      </mesh>
      <Boxes items={panels} size={[1.6, 0.05, 1.2]}><meshStandardMaterial color="#141417" roughness={1} /></Boxes>
      <Boxes items={lamps} size={[0.17, 0.06, 0.17]}><meshBasicMaterial color="#fff3dd" toneMapped={false} /></Boxes>
      {lamps.map((p, i) => (
        <mesh key={i} position={[p[0], p[1] - 1.1, p[2]]}>
          <coneGeometry args={[0.62, 2.2, 20, 1, true]} />
          <meshBasicMaterial map={beam} transparent opacity={0.22} depthWrite={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} />
        </mesh>
      ))}
    </group>
  );
}

/** Stadium seating: a solid riser per row, cross aisles between classes, lit stairs in the aisles. */
function Stadium({ rows, carpet }: { rows: number; carpet: THREE.Texture }) {
  const { decks, halfSteps, strips, edges } = useMemo(() => {
    const decks: { start: number; end: number; top: number }[] = [];
    const halfSteps: Vec3[] = [];
    const strips: Vec3[] = [];
    const edges: Vec3[] = [];
    const front = (i: number) => rowZ(i) - 0.75;
    /** A step up of ROW.rise whose upper edge is at z. */
    const stair = (z: number, top: number) => AISLE_XS.forEach(x => {
      halfSteps.push([x, top - ROW.rise * 0.75, z - 0.2]);
      strips.push([x, top - ROW.rise / 2 + 0.012, z - 0.37], [x, top + 0.012, z + 0.04]);
    });

    for (let i = 0; i < rows; i++) {
      const walkwayNext = i + 1 < rows && hasWalkway(i + 1);
      const end = i === rows - 1 ? HALL.backZ : front(i + 1) - (walkwayNext ? ROW.walkway : 0);
      decks.push({ start: front(i), end, top: rowFloor(i) });
      if (hasWalkway(i) && i > 0) {
        const top = rowFloor(i - 1) + ROW.rise;
        decks.push({ start: front(i) - ROW.walkway, end: front(i), top });
        stair(front(i) - ROW.walkway, top);
        AISLE_XS.forEach(x => strips.push([x, rowFloor(i) + 0.012, front(i) + 0.04]));
        edges.push([0, top + 0.012, front(i) - ROW.walkway + 0.04]);
      } else if (i > 0) {
        stair(front(i), rowFloor(i));
      } else {
        AISLE_XS.forEach(x => strips.push([x, rowFloor(0) + 0.012, front(0) + 0.04]));
      }
    }
    return { decks, halfSteps, strips, edges };
  }, [rows]);

  const width = HALL.halfWidth * 2;
  return (
    <group>
      {decks.map(({ start, end, top }) => {
        const h = top + 0.3;
        return (
          <mesh key={start} position={[0, top - h / 2, (start + end) / 2]}>
            <boxGeometry args={[width, h, end - start]} />
            <meshStandardMaterial map={carpet} roughness={1} />
          </mesh>
        );
      })}
      {halfSteps.length > 0 && (
        <Boxes items={halfSteps} size={[1, ROW.rise / 2, 0.4]}><meshStandardMaterial color="#25242b" roughness={1} /></Boxes>
      )}
      <Boxes items={strips} size={[0.98, 0.022, 0.055]}><meshBasicMaterial color="#ffa726" toneMapped={false} /></Boxes>
      {edges.length > 0 && (
        <Boxes items={edges} size={[width - 1, 0.015, 0.03]}><meshBasicMaterial color="#8a5a1c" toneMapped={false} /></Boxes>
      )}
    </group>
  );
}

/** The hall around the seats. `rows` is the number of seat rows. */
export const TheaterInterior = React.memo(function TheaterInterior(
  { lightsOn, dimmed, rows }: { lightsOn: boolean; dimmed: boolean; rows: number }
) {
  const scene = useThree(s => s.scene);
  const ambient = useRef<THREE.AmbientLight>(null);
  const lamps = useRef<(THREE.PointLight | null)[]>([]);
  const floorCarpet = useCanvasTexture(128, drawCarpet, [34, 17]);
  const riserCarpet = useCanvasTexture(128, drawCarpet, [34, 2]);
  const fabric = useCanvasTexture(128, drawFabric, [20, 1]);
  const pool = useCanvasTexture(128, drawPool);
  const beam = useCanvasTexture(64, drawBeam);

  useEffect(() => {
    scene.fog = new THREE.FogExp2('#0b0b0d', 0.006);
    return () => { scene.fog = null; };
  }, [scene]);

  // Lights fade down when you sit in a seat, like before a show.
  useFrame((_, delta) => {
    const a = lightsOn ? 2 : dimmed ? 0.55 : 1.25;
    const l = lightsOn ? 55 : dimmed ? 7 : 24;
    if (ambient.current) ambient.current.intensity = THREE.MathUtils.damp(ambient.current.intensity, a, 3, delta);
    lamps.current.forEach(p => { if (p) p.intensity = THREE.MathUtils.damp(p.intensity, l, 3, delta); });
  });

  return (
    <group>
      <ambientLight ref={ambient} intensity={1.25} color="#f2ede6" />
      <hemisphereLight args={['#c4c8d6', '#2a2420', 0.7]} />
      {[[-6, 7], [6, 7], [-6, 17], [6, 17], [-6, 25], [6, 25]].map(([x, z], i) => (
        <pointLight key={i} ref={el => { lamps.current[i] = el; }} position={[x, HALL.ceiling - 1, z]} intensity={24} distance={22} color="#ffe6c4" />
      ))}
      {/* light thrown back into the room by the picture */}
      <pointLight position={[0, SCREEN_CENTER_Y, 4]} intensity={30} distance={26} color="#9db4ff" />

      <mesh position={[0, -0.31, MID_Z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[HALL.halfWidth * 2, DEPTH]} />
        <meshStandardMaterial map={floorCarpet} roughness={1} />
      </mesh>
      <Stadium rows={rows} carpet={riserCarpet} />

      {/* screen wall: matte black masking, no curtains */}
      <mesh position={[0, HALL.ceiling / 2, HALL.frontZ]}>
        <planeGeometry args={[HALL.halfWidth * 2, HALL.ceiling + 1]} />
        <meshStandardMaterial color="#09090b" roughness={1} />
      </mesh>
      <mesh position={[0, SCREEN_CENTER_Y, -0.12]}>
        <boxGeometry args={[SCREEN.width + 0.5, SCREEN.height + 0.4, 0.2]} />
        <meshBasicMaterial color="#020203" />
      </mesh>
      <mesh position={[0, SCREEN_CENTER_Y, 0]}>
        <planeGeometry args={[SCREEN.width, SCREEN.height]} />
        <meshBasicMaterial color="#b9bdc6" />
      </mesh>

      <Cutaway visibleWhen={p => p.x > -HALL.halfWidth}><SideWall side={-1} fabric={fabric} pool={pool} /></Cutaway>
      <Cutaway visibleWhen={p => p.x < HALL.halfWidth}><SideWall side={1} fabric={fabric} pool={pool} /></Cutaway>
      <Cutaway visibleWhen={p => p.y < HALL.ceiling}><Ceiling beam={beam} /></Cutaway>
      <Cutaway visibleWhen={p => p.z < HALL.backZ}>
        <mesh position={[0, HALL.ceiling / 2, HALL.backZ]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[HALL.halfWidth * 2, HALL.ceiling + 1]} />
          <meshStandardMaterial color="#1c1c20" roughness={1} />
        </mesh>
        <mesh position={[0, 11.4, HALL.backZ - 0.03]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[1.6, 0.6]} />
          <meshBasicMaterial color="#e8f0ff" toneMapped={false} />
        </mesh>
      </Cutaway>
    </group>
  );
});
