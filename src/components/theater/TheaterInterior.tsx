import React, { useEffect, useLayoutEffect, useMemo, useRef, Suspense } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Text } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AISLE_XS, HALL, ROW, hasWalkway, rowFloor, rowZ, type Vec3 } from './geometry';
import { drawBeam, drawCarpet, drawFabric, drawPool, useCanvasTexture } from './textures';
import { ScreenWall, type ScreenInfo } from './ScreenWall';
import { Atmosphere } from './Atmosphere';

function Label(props: React.ComponentProps<typeof Text>) {
  return <Suspense fallback={null}><Text {...props} /></Suspense>;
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

/** Lights set into the wall that step up with the seating, like the stairs they sit beside. */
function WallLights({ side, rows, pool }: { side: -1 | 1; rows: number; pool: THREE.Texture }) {
  const x = side * HALL.halfWidth - side * 0.05;
  const strips = useMemo<Vec3[]>(() => Array.from({ length: rows }, (_, i): Vec3 => [x, rowFloor(i) + 0.95, rowZ(i)]), [rows, x]);
  const sconces = useMemo(() => Array.from({ length: Math.ceil(rows / 3) }, (_, k) => {
    const i = Math.min(rows - 1, 1 + k * 3);
    return { z: rowZ(i) + 0.3, y: rowFloor(i) + 2.9 };
  }), [rows]);
  return (
    <group>
      <Boxes items={strips} size={[0.04, 0.05, ROW.depth * 0.85]}><meshBasicMaterial color="#ffb04a" toneMapped={false} /></Boxes>
      {sconces.map(({ z, y }) => (
        <group key={z}>
          <mesh position={[x - side * 0.02, y, z]}><boxGeometry args={[0.08, 0.7, 0.2]} /><meshBasicMaterial color="#ffd9a0" toneMapped={false} /></mesh>
          <mesh position={[x - side * 0.04, y + 0.2, z]} rotation={[0, -side * Math.PI / 2, 0]}>
            <planeGeometry args={[3.2, 4.4]} />
            <meshBasicMaterial map={pool} transparent opacity={0.36} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function SideWall({ side, fabric, pool, rows }: { side: -1 | 1; fabric: THREE.Texture; pool: THREE.Texture; rows: number }) {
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
      {/* warm cove along the top of the wall */}
      <mesh position={[x - side * 0.2, HALL.ceiling - 0.28, MID_Z]}>
        <boxGeometry args={[0.1, 0.05, DEPTH - 1.5]} />
        <meshBasicMaterial color="#ffc680" toneMapped={false} />
      </mesh>
      <mesh position={[x - side * 0.06, HALL.ceiling - 1.7, MID_Z]} rotation={[0, -side * Math.PI / 2, Math.PI]}>
        <planeGeometry args={[DEPTH - 1.5, 3.2]} />
        <meshBasicMaterial map={pool} transparent opacity={0.38} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      <WallLights side={side} rows={rows} pool={pool} />
      {/* surround speakers, stepping up with the seating */}
      {[5, 9.5, 14, 18.5, 23].map((z, i) => (
        <group key={z} position={[x - side * 0.28, 6.4 + i * 0.75, z]} rotation={[0, 0, side * 0.12]}>
          <mesh><boxGeometry args={[0.5, 0.9, 0.62]} /><meshStandardMaterial color="#141416" roughness={0.45} metalness={0.2} /></mesh>
          <mesh position={[-side * 0.26, 0, 0]} rotation={[0, -side * Math.PI / 2, 0]}>
            <circleGeometry args={[0.2, 20]} /><meshStandardMaterial color="#2c2c31" roughness={0.35} metalness={0.6} />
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

/** The hall around the seats. `rows` is the number of seat rows. `lite` trims lights and particles for phones. */
export const TheaterInterior = React.memo(function TheaterInterior(
  { lightsOn, dimmed, rows, screen, lite = false }: { lightsOn: boolean; dimmed: boolean; rows: number; screen: ScreenInfo; lite?: boolean }
) {
  const scene = useThree(s => s.scene);
  const gl = useThree(s => s.gl);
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

  // A soft, built-in "room" for reflections, so leather, plastic and metal catch a little light.
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const env = pmrem.fromScene(room, 0.04).texture;
    const before = { environment: scene.environment, intensity: scene.environmentIntensity };
    scene.environment = env;
    scene.environmentIntensity = 0.22;
    return () => {
      scene.environment = before.environment;
      scene.environmentIntensity = before.intensity;
      env.dispose(); room.dispose(); pmrem.dispose();
    };
  }, [gl, scene]);

  // Lights fade down when you sit in a seat, like before a show.
  useFrame((_, delta) => {
    const a = lightsOn ? 2 : dimmed ? 0.5 : 1.3;
    const l = lightsOn ? 55 : dimmed ? 6 : 24;
    if (ambient.current) ambient.current.intensity = THREE.MathUtils.damp(ambient.current.intensity, a, 3, delta);
    lamps.current.forEach(p => { if (p) p.intensity = THREE.MathUtils.damp(p.intensity, l, 3, delta); });
  });

  const houseLights = lite ? [[-6, 9], [6, 9], [0, 22]] : [[-6, 7], [6, 7], [-6, 17], [6, 17], [-6, 25], [6, 25]];

  return (
    <group>
      <ambientLight ref={ambient} intensity={1.3} color="#f2ede6" />
      <hemisphereLight args={['#c4c8d6', '#2a2420', 0.7]} />
      {houseLights.map(([x, z], i) => (
        <pointLight key={i} ref={el => { lamps.current[i] = el; }} position={[x, HALL.ceiling - 1, z]} intensity={24} distance={22} color="#ffe6c4" />
      ))}

      <mesh position={[0, -0.31, MID_Z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[HALL.halfWidth * 2, DEPTH]} />
        <meshStandardMaterial map={floorCarpet} roughness={1} />
      </mesh>
      <Stadium rows={rows} carpet={riserCarpet} />

      <ScreenWall info={screen} lightsOn={lightsOn} dimmed={dimmed} lite={lite} />
      <Atmosphere lightsOn={lightsOn} dimmed={dimmed} lite={lite} tint="#cfdcff" />

      <Cutaway visibleWhen={p => p.x > -HALL.halfWidth}><SideWall side={-1} fabric={fabric} pool={pool} rows={rows} /></Cutaway>
      <Cutaway visibleWhen={p => p.x < HALL.halfWidth}><SideWall side={1} fabric={fabric} pool={pool} rows={rows} /></Cutaway>
      <Cutaway visibleWhen={p => p.y < HALL.ceiling}><Ceiling beam={beam} /></Cutaway>
      <Cutaway visibleWhen={p => p.z < HALL.backZ}>
        <mesh position={[0, HALL.ceiling / 2, HALL.backZ]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[HALL.halfWidth * 2, HALL.ceiling + 1]} />
          <meshStandardMaterial map={fabric} color="#cfcfd6" roughness={1} />
        </mesh>
        {/* projector booth: two dark windows either side of the one the beam comes from */}
        {[-2.6, 2.6].map(x => (
          <mesh key={x} position={[x, 11.4, HALL.backZ - 0.03]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[1.5, 0.7]} />
            <meshStandardMaterial color="#05070b" roughness={0.15} metalness={0.6} />
          </mesh>
        ))}
        <mesh position={[0, 11.4, HALL.backZ - 0.03]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[1.6, 0.6]} />
          <meshBasicMaterial color="#e8f0ff" toneMapped={false} />
        </mesh>
      </Cutaway>
    </group>
  );
});
