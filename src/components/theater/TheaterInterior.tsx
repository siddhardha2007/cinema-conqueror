import React, { useEffect, useLayoutEffect, useMemo, useRef, Suspense } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Text, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';

type Vec3 = [number, number, number];

export interface RoomDims {
  screenZ: number; screenY: number; screenWidth: number; screenHeight: number;
  rowDepth: number; rowRise: number;
}

const GOLD = '#c9a24a';
const WALL_X = 19;
const BACK_Z = 25;
const CEIL_Y = 14;

function Label(props: React.ComponentProps<typeof Text>) {
  return <Suspense fallback={null}><Text {...props} /></Suspense>;
}

// --- PROCEDURAL TEXTURES (generated once, no downloads) ---
function canvasTexture(size: number, draw: (c: CanvasRenderingContext2D, s: number) => void) {
  const el = document.createElement('canvas');
  el.width = el.height = size;
  draw(el.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function useCarpet(repeatX: number, repeatY: number) {
  const tex = useMemo(() => {
    const t = canvasTexture(256, (c, s) => {
      c.fillStyle = '#3a0f1c'; c.fillRect(0, 0, s, s);
      c.strokeStyle = 'rgba(201,162,74,0.35)'; c.lineWidth = 3;
      for (const [x, y] of [[0, 0], [s, 0], [0, s], [s, s], [s / 2, s / 2]]) {
        for (const r of [26, 54]) {
          c.beginPath();
          c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y);
          c.closePath(); c.stroke();
        }
      }
      for (let i = 0; i < 2500; i++) {
        c.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.18)';
        c.fillRect(Math.random() * s, Math.random() * s, 2, 2);
      }
    });
    t.repeat.set(repeatX, repeatY);
    return t;
  }, [repeatX, repeatY]);
  useEffect(() => () => tex.dispose(), [tex]);
  return tex;
}

/** Soft light spill painted on the wall, so sconces glow without extra real lights. */
function useGlow() {
  const tex = useMemo(() => canvasTexture(128, (c, s) => {
    const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,196,120,0.85)');
    g.addColorStop(0.4, 'rgba(255,160,80,0.25)');
    g.addColorStop(1, 'rgba(255,140,60,0)');
    c.fillStyle = g; c.fillRect(0, 0, s, s);
  }), []);
  useEffect(() => () => tex.dispose(), [tex]);
  return tex;
}

// --- INSTANCED BOXES (many repeated details, one draw call) ---
function Boxes({ items, size, children }: { items: Vec3[]; size: Vec3; children: React.ReactNode }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    items.forEach((p, i) => ref.current!.setMatrixAt(i, m.setPosition(...p)));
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

/** Hides a wall or ceiling when the camera is outside it, so Top and Side views stay clear. */
function Cutaway({ visibleWhen, children }: { visibleWhen: (p: THREE.Vector3) => boolean; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ camera }) => { if (ref.current) ref.current.visible = visibleWhen(camera.position); });
  return <group ref={ref}>{children}</group>;
}

// --- SIDE WALL (built facing +z, then rotated into place) ---
const PANEL_X = [-18, -9, 0, 9, 18];
const SCONCE_X = [-13.5, -4.5, 4.5, 13.5];

function SideWall({ side, glow }: { side: -1 | 1; glow: THREE.Texture }) {
  const slats = useMemo<Vec3[]>(
    () => SCONCE_X.concat([-22.5, 22.5]).flatMap(cx =>
      Array.from({ length: 7 }, (_, i): Vec3 => [cx + (i - 3) * 0.42, 0, 0.12])),
    []
  );
  return (
    <group position={[side * WALL_X, 7, 2]} rotation={[0, -side * Math.PI / 2, 0]}>
      <mesh receiveShadow>
        <planeGeometry args={[52, CEIL_Y + 2]} />
        <meshStandardMaterial color="#2b121c" roughness={0.95} />
      </mesh>
      <Boxes items={slats} size={[0.22, 14, 0.22]}>
        <meshStandardMaterial color="#6b4227" roughness={0.55} />
      </Boxes>
      {PANEL_X.map(x => (
        <group key={x} position={[x, 0.6, 0]}>
          <RoundedBox args={[5, 9.4, 0.08]} radius={0.03} position={[0, 0, 0.03]}>
            <meshStandardMaterial color={GOLD} metalness={0.7} roughness={0.35} />
          </RoundedBox>
          <RoundedBox args={[4.75, 9.15, 0.24]} radius={0.1} position={[0, 0, 0.06]}>
            <meshStandardMaterial color="#571a2b" roughness={1} />
          </RoundedBox>
        </group>
      ))}
      {SCONCE_X.map(x => (
        <group key={x} position={[x, 0.2, 0.36]}>
          <mesh>
            <planeGeometry args={[4.2, 8]} />
            <meshBasicMaterial map={glow} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
          </mesh>
          <mesh position={[0, 0, 0.12]}>
            <cylinderGeometry args={[0.2, 0.2, 0.9, 16]} />
            <meshBasicMaterial color="#ffe2b0" toneMapped={false} />
          </mesh>
          {[-0.52, 0.52].map(y => (
            <mesh key={y} position={[0, y, 0.12]}>
              <cylinderGeometry args={[0.26, 0.26, 0.14, 16]} />
              <meshStandardMaterial color={GOLD} metalness={0.8} roughness={0.3} />
            </mesh>
          ))}
        </group>
      ))}
      {/* wainscot, rails and cornice */}
      {([[-5.7, 2.6, '#221015'], [-4.35, 0.12, GOLD], [6.2, 0.14, GOLD], [6.75, 0.5, '#3a2216']] as const).map(([y, h, color]) => (
        <mesh key={y} position={[0, y, 0.28]}>
          <boxGeometry args={[52, h, 0.14]} />
          <meshStandardMaterial color={color} roughness={0.4} metalness={color === GOLD ? 0.75 : 0.2} />
        </mesh>
      ))}
    </group>
  );
}

// --- CEILING WITH WARM COVE LIGHTING ---
const BEAM_Z = [-10, -3, 4, 11, 18];
const CEILING_LIGHT_POS: Vec3[] = [
  [-10, 13.4, 0.5], [10, 13.4, 0.5], [-10, 13.4, 7.5], [10, 13.4, 7.5], [-10, 13.4, 14.5], [10, 13.4, 14.5],
];

function Ceiling() {
  const stars = useMemo<Vec3[]>(
    () => Array.from({ length: 140 }, () => [(Math.random() - 0.5) * 30, 13.92, Math.random() * 36 - 12]),
    []
  );
  return (
    <group>
      <mesh position={[0, CEIL_Y, 5]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[40, 44]} />
        <meshStandardMaterial color="#120d1c" roughness={0.95} />
      </mesh>
      {BEAM_Z.map(z => (
        <group key={z} position={[0, 13.75, z]}>
          <mesh><boxGeometry args={[38, 0.45, 0.7]} /><meshStandardMaterial color="#3a2216" roughness={0.6} /></mesh>
          {[-0.42, 0.42].map(dz => (
            <mesh key={dz} position={[0, 0.05, dz]}>
              <boxGeometry args={[34, 0.06, 0.09]} /><meshBasicMaterial color="#ffb765" toneMapped={false} />
            </mesh>
          ))}
        </group>
      ))}
      {[-16, 16].map(x => (
        <mesh key={x} position={[x, 13.6, 5]}>
          <boxGeometry args={[0.18, 0.12, 40]} /><meshBasicMaterial color="#ffb765" toneMapped={false} />
        </mesh>
      ))}
      <Boxes items={stars} size={[0.05, 0.05, 0.05]}><meshBasicMaterial color="#cfd8ff" /></Boxes>
    </group>
  );
}

// --- CURTAINS: real pleats instead of flat strips ---
function pleated(width: number, height: number, folds: number, depth: number, scallops = 0) {
  const g = new THREE.PlaneGeometry(width, height, folds * 12, 8);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / width + 0.5;
    const v = p.getY(i) / height + 0.5; // 0 bottom, 1 top
    p.setZ(i, Math.sin(u * folds * Math.PI * 2) * depth);
    if (scallops) p.setY(i, p.getY(i) - Math.abs(Math.sin(u * scallops * Math.PI)) * (1 - v) * 0.8);
  }
  g.computeVertexNormals();
  return g;
}

function Velvet() {
  return <meshStandardMaterial color="#8f1527" roughness={0.85} side={THREE.DoubleSide} />;
}

/** Everything around the picture. Positions are relative to the centre of the screen. */
export function Proscenium({ screenWidth: w, screenHeight: h }: Pick<RoomDims, 'screenWidth' | 'screenHeight'>) {
  const drape = useMemo(() => pleated(4.8, h + 4, 7, 0.28), [h]);
  const valance = useMemo(() => pleated(w + 12, 1.8, 36, 0.16, 9), [w]);
  useEffect(() => () => { drape.dispose(); valance.dispose(); }, [drape, valance]);

  return (
    <group>
      <mesh position={[0, 0, -1.2]}>
        <boxGeometry args={[42, 20, 0.5]} />
        <meshStandardMaterial color="#170a10" roughness={0.95} />
      </mesh>
      {/* gold frame */}
      {[-1, 1].map(s => (
        <React.Fragment key={s}>
          <mesh position={[s * (w / 2 + 0.55), 0, 0]}>
            <boxGeometry args={[0.35, h + 1.45, 0.4]} /><meshStandardMaterial color={GOLD} metalness={0.8} roughness={0.3} />
          </mesh>
          <mesh position={[0, s * (h / 2 + 0.55), 0]}>
            <boxGeometry args={[w + 1.45, 0.35, 0.4]} /><meshStandardMaterial color={GOLD} metalness={0.8} roughness={0.3} />
          </mesh>
          <mesh geometry={drape} position={[s * (w / 2 + 3.2), 0, 0.5]}><Velvet /></mesh>
          {/* tie-back */}
          <mesh position={[s * (w / 2 + 3.2), -2, 0.85]}>
            <boxGeometry args={[4.9, 0.22, 0.12]} /><meshStandardMaterial color={GOLD} metalness={0.8} roughness={0.35} />
          </mesh>
        </React.Fragment>
      ))}
      <mesh geometry={valance} position={[0, h / 2 + 1.75, 1]}><Velvet /></mesh>
      <mesh position={[0, h / 2 + 2.75, 1]}>
        <boxGeometry args={[w + 12.4, 0.3, 0.7]} /><meshStandardMaterial color={GOLD} metalness={0.8} roughness={0.3} />
      </mesh>
    </group>
  );
}

// --- THE ROOM ---
export const TheaterInterior = React.memo(function TheaterInterior(
  { lightsOn, rowCount, movieTitle, screenZ, screenY, screenWidth, rowDepth, rowRise }:
  RoomDims & { lightsOn: boolean; rowCount: number; movieTitle: string }
) {
  const scene = useThree(s => s.scene);
  const ceilingLights = useRef<(THREE.PointLight | null)[]>([]);
  const glow = useGlow();
  const floorCarpet = useCarpet(20, 24);
  const stepCarpet = useCarpet(14, 1);

  useEffect(() => {
    scene.fog = new THREE.FogExp2('#0d0710', 0.006);
    return () => { scene.fog = null; };
  }, [scene]);

  useFrame((_, delta) => {
    const target = lightsOn ? 70 : 14;
    for (const l of ceilingLights.current) {
      if (l && Math.abs(l.intensity - target) > 0.01) l.intensity = THREE.MathUtils.damp(l.intensity, target, 4, delta);
    }
  });

  const steps = useMemo(
    () => Array.from({ length: Math.max(rowCount, 1) }, (_, i) => ({ i, z: i * rowDepth + 1, y: i * rowRise })),
    [rowCount, rowDepth, rowRise]
  );
  const aisleLights = useMemo<Vec3[]>(
    () => steps.flatMap(s => [-0.62, 0.62].flatMap(x =>
      [-0.55, 0.15, 0.85].map((dz): Vec3 => [x, s.y + 0.265, s.z + dz]))),
    [steps]
  );
  const footlights = useMemo<Vec3[]>(() => Array.from({ length: 25 }, (_, i) => [(i - 12) * 1.1, 0.72, screenZ + 3.05]), [screenZ]);

  return (
    <group>
      <mesh position={[0, -0.26, 2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[50, 60]} />
        <meshStandardMaterial map={floorCarpet} roughness={1} />
      </mesh>

      {steps.map(s => (
        <group key={s.i}>
          <mesh position={[0, s.y, s.z]} receiveShadow>
            <boxGeometry args={[34, 0.5, rowDepth]} />
            <meshStandardMaterial map={stepCarpet} roughness={1} />
          </mesh>
          {/* brass nosing with a warm strip, on the screen-facing edge */}
          <mesh position={[0, s.y + 0.25, s.z - rowDepth / 2 + 0.03]}>
            <boxGeometry args={[34, 0.05, 0.07]} />
            <meshStandardMaterial color={GOLD} metalness={0.8} roughness={0.35} emissive="#7a4a12" emissiveIntensity={0.5} />
          </mesh>
        </group>
      ))}
      <Boxes items={aisleLights} size={[0.09, 0.03, 0.16]}><meshBasicMaterial color="#ffc56b" toneMapped={false} /></Boxes>

      {/* stage under the screen */}
      <mesh position={[0, 0.2, screenZ + 1.6]}>
        <boxGeometry args={[34, 0.95, 3]} />
        <meshStandardMaterial color="#2a160d" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.68, screenZ + 3.1]}>
        <boxGeometry args={[34, 0.07, 0.08]} />
        <meshStandardMaterial color={GOLD} metalness={0.8} roughness={0.3} />
      </mesh>
      <Boxes items={footlights} size={[0.22, 0.07, 0.1]}><meshBasicMaterial color="#ffd08a" toneMapped={false} /></Boxes>
      <Label position={[0, 0.25, screenZ + 3.12]} fontSize={0.32} color="#e8c97a" anchorX="center" anchorY="middle"
        letterSpacing={0.12} maxWidth={screenWidth}>
        {`NOW SHOWING  ·  ${movieTitle.toUpperCase()}`}
      </Label>

      <Cutaway visibleWhen={p => p.x > -WALL_X}><SideWall side={-1} glow={glow} /></Cutaway>
      <Cutaway visibleWhen={p => p.x < WALL_X}><SideWall side={1} glow={glow} /></Cutaway>

      <Cutaway visibleWhen={p => p.z < BACK_Z}>
        <mesh position={[0, 7, BACK_Z]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[40, 16]} />
          <meshStandardMaterial color="#2b121c" roughness={0.95} />
        </mesh>
      </Cutaway>

      <Cutaway visibleWhen={p => p.y < CEIL_Y}><Ceiling /></Cutaway>

      {/* exit signs */}
      {[-1, 1].map(s => (
        <group key={s} position={[s * 18.4, 2.4 + (rowCount - 1) * rowRise, 21]} rotation={[0, -s * Math.PI / 2, 0]}>
          <RoundedBox args={[1.8, 0.6, 0.1]} radius={0.04}>
            <meshStandardMaterial color="#059669" emissive="#059669" emissiveIntensity={1.4} />
          </RoundedBox>
          <Label position={[0, 0, 0.07]} fontSize={0.28} color="#fff" anchorX="center" anchorY="middle">EXIT</Label>
        </group>
      ))}

      {/* speakers beside the curtains */}
      {[-1, 1].flatMap(s => [screenY - 2.5, screenY + 2].map(y => (
        <group key={`${s}${y}`} position={[s * 18.2, y, screenZ + 2.5]} rotation={[0, -s * 0.5, 0]}>
          <RoundedBox args={[1, 2.2, 0.9]} radius={0.1}><meshStandardMaterial color="#121016" roughness={0.6} /></RoundedBox>
          {[-0.5, 0.45].map(dy => (
            <mesh key={dy} position={[0, dy, 0.47]}>
              <circleGeometry args={[0.32, 24]} /><meshStandardMaterial color="#2a2830" metalness={0.5} roughness={0.4} />
            </mesh>
          ))}
        </group>
      )))}

      {CEILING_LIGHT_POS.map((p, i) => (
        <pointLight key={i} position={[p[0], p[1] - 0.6, p[2]]} ref={el => { ceilingLights.current[i] = el; }}
          intensity={14} distance={24} color="#ffd4a0" />
      ))}

      {/* projector booth and beam source */}
      <Cutaway visibleWhen={p => p.y < CEIL_Y && p.z < BACK_Z}>
        <group position={[0, 12, 23]}>
          <mesh><boxGeometry args={[4.5, 3, 4]} /><meshStandardMaterial color="#1d1118" roughness={0.7} /></mesh>
          <mesh position={[0, -0.2, -2.05]}>
            <circleGeometry args={[0.22, 24]} /><meshBasicMaterial color="#dce8ff" toneMapped={false} />
          </mesh>
        </group>
      </Cutaway>
      <spotLight position={[0, 11.8, 21]} angle={0.25} penumbra={0.4} intensity={3} distance={45} color="#d4ddff" castShadow />
    </group>
  );
});
