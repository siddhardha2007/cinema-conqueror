import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { HALL, SCREEN, SCREEN_CENTER_Y } from './geometry';
import { drawHalo, drawShaft, useCanvasTexture } from './textures';

/** Where the projector's light leaves the booth (a window in the back wall, high up). */
const BOOTH = { y: 11.4, z: HALL.backZ - 0.2, w: 0.5, h: 0.3 };

/** Corners of the beam: the booth window at one end, the screen at the other. */
function beamCorners() {
  const b: THREE.Vector3[] = [
    new THREE.Vector3(-BOOTH.w / 2, BOOTH.y - BOOTH.h / 2, BOOTH.z),
    new THREE.Vector3(BOOTH.w / 2, BOOTH.y - BOOTH.h / 2, BOOTH.z),
    new THREE.Vector3(BOOTH.w / 2, BOOTH.y + BOOTH.h / 2, BOOTH.z),
    new THREE.Vector3(-BOOTH.w / 2, BOOTH.y + BOOTH.h / 2, BOOTH.z),
  ];
  const bottom = SCREEN_CENTER_Y - SCREEN.height / 2, top = SCREEN_CENTER_Y + SCREEN.height / 2;
  const s: THREE.Vector3[] = [
    new THREE.Vector3(-SCREEN.width / 2, bottom, 0.02),
    new THREE.Vector3(SCREEN.width / 2, bottom, 0.02),
    new THREE.Vector3(SCREEN.width / 2, top, 0.02),
    new THREE.Vector3(-SCREEN.width / 2, top, 0.02),
  ];
  return { b, s };
}

function buildBeam() {
  const { b, s } = beamCorners();
  const pos: number[] = [], uv: number[] = [];
  const push = (p: THREE.Vector3, u: number, v: number) => { pos.push(p.x, p.y, p.z); uv.push(u, v); };
  for (let k = 0; k < 4; k++) {
    const n = (k + 1) % 4;
    push(b[k], 0, 0); push(b[n], 1, 0); push(s[k], 0, 1);
    push(b[n], 1, 0); push(s[n], 1, 1); push(s[k], 0, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** A point inside the beam: s runs from the booth (0) to the screen (1); u, v pick a spot across it (-1..1). */
function beamPoint(out: THREE.Vector3, s: number, u: number, v: number) {
  const bottom = SCREEN_CENTER_Y - SCREEN.height / 2;
  const x = THREE.MathUtils.lerp(u * BOOTH.w / 2, u * SCREEN.width / 2, s);
  const y = THREE.MathUtils.lerp(BOOTH.y + v * BOOTH.h / 2, bottom + (v + 1) / 2 * SCREEN.height, s);
  const z = THREE.MathUtils.lerp(BOOTH.z, 0.02, s);
  return out.set(x, y, z);
}

/**
 * Projector light through haze: a soft beam from the booth to the screen and dust turning slowly in it.
 * Faint with the house lights up, clearest in the dark.
 */
export function Atmosphere({ lightsOn, dimmed, lite, tint }: { lightsOn: boolean; dimmed: boolean; lite: boolean; tint: string }) {
  const beam = useMemo(buildBeam, []);
  useEffect(() => () => beam.dispose(), [beam]);
  const shaft = useCanvasTexture([32, 128], drawShaft, [1, 1], false);
  const dot = useCanvasTexture(32, drawHalo, [1, 1], false);

  const count = lite ? 70 : 220;
  const seeds = useMemo(() => Array.from({ length: count }, () => ({
    s: 0.06 + Math.random() * 0.84,
    u: Math.random() * 2 - 1,
    v: Math.random() * 2 - 1,
    speed: 0.004 + Math.random() * 0.01,
    phase: Math.random() * Math.PI * 2,
  })), [count]);
  const dust = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
    return g;
  }, [count]);
  useEffect(() => () => dust.dispose(), [dust]);

  const beamMat = useRef<THREE.MeshBasicMaterial>(null);
  const dustMat = useRef<THREE.PointsMaterial>(null);
  const level = useRef(0.5);
  const tmp = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime;
    level.current = THREE.MathUtils.damp(level.current, lightsOn ? 0.18 : dimmed ? 1 : 0.55, 3, delta);
    if (beamMat.current) beamMat.current.opacity = 0.045 * level.current * (0.94 + 0.06 * Math.sin(t * 2.3));
    if (dustMat.current) dustMat.current.opacity = 0.6 * level.current;

    const pos = dust.getAttribute('position') as THREE.BufferAttribute;
    seeds.forEach((p, i) => {
      p.s += p.speed * delta;                                   // drifts towards the screen, then starts again at the booth
      if (p.s > 0.9) p.s = 0.06;
      beamPoint(tmp, p.s, p.u, p.v);
      pos.setXYZ(i, tmp.x + Math.sin(t * 0.5 + p.phase) * 0.25, tmp.y + Math.cos(t * 0.37 + p.phase) * 0.2, tmp.z);
    });
    pos.needsUpdate = true;
  });

  return (
    <group>
      <mesh geometry={beam} frustumCulled={false} raycast={() => null}>
        <meshBasicMaterial ref={beamMat} map={shaft} color={tint} transparent opacity={0.04} depthWrite={false}
          side={THREE.DoubleSide} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      <points geometry={dust} frustumCulled={false} raycast={() => null}>
        <pointsMaterial ref={dustMat} map={dot} color="#dfe8ff" size={lite ? 0.1 : 0.07} sizeAttenuation transparent opacity={0.5}
          depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </points>
    </group>
  );
}
