import { useEffect, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { SCREEN, columnX, rowFloor, rowZ, type Vec3 } from './geometry';
import { GRID, HALL_ROWS } from '../../data/hallLayout';

/** Window size, plus whether it is phone sized (narrow when upright, short when sideways). */
export function useViewport() {
  const read = () => {
    const w = window.innerWidth, h = window.innerHeight;
    return { aspect: w / h, height: h, portrait: h > w, compact: w < 768 || h <= 600 || (w < 1100 && window.matchMedia('(pointer: coarse)').matches) };
  };
  const [view, setView] = useState(read);
  useEffect(() => {
    const update = () => setView(read());
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return view;
}

const BACK = HALL_ROWS.length - 1;
/** The outline that has to stay in the picture: the screen and the whole seating block. */
const OUTLINE: Vec3[] = [-1, 1].flatMap((side): Vec3[] => {
  const seatX = side * (columnX(GRID.columns) + 0.4);
  return [
    [side * SCREEN.width / 2, SCREEN.bottom, 0],
    [side * SCREEN.width / 2, SCREEN.bottom + SCREEN.height, 0],
    [seatX, rowFloor(0), rowZ(0) - 0.5],
    [seatX, rowFloor(BACK) + 1.2, rowZ(BACK) + 0.5],
  ];
});


/** Places the camera along `direction` so the whole hall fills the space between the controls. */
export function fitHall(direction: Vec3, aspect: number, height: number, fov = 50) {
  const back = new THREE.Vector3(...direction).normalize();
  const right = new THREE.Vector3(0, 1, 0).cross(back).normalize();
  const up = back.clone().cross(right);
  const tan = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  // pixels covered by the controls: one row when sideways, two plus the legend when upright
  const [topBar, bottomBar] = aspect < 1 ? [100, 64] : [52, 36];
  // the free band in screen coordinates, where +1 is the top edge and -1 the bottom
  const top = 1 - (2 * topBar) / height;
  const bottom = -1 + (2 * bottomBar) / height;

  const lookAt = new THREE.Vector3(0, 3.5, 14);
  let distance = 60;
  const rel = new THREE.Vector3();
  for (let i = 0; i < 30; i++) {
    let low = Infinity, high = -Infinity, wide = 0;
    OUTLINE.forEach(p => {
      rel.set(...p).sub(lookAt);
      const depth = Math.max(1, distance - rel.dot(back)) * tan;
      const y = rel.dot(up) / depth;
      low = Math.min(low, y);
      high = Math.max(high, y);
      wide = Math.max(wide, Math.abs(rel.dot(right)) / (depth * aspect));
    });
    lookAt.addScaledVector(up, ((high + low - top - bottom) / 2) * distance * tan);
    distance *= Math.max((high - low) / (top - bottom), wide / 0.96);
  }
  return { position: lookAt.clone().addScaledVector(back, distance), lookAt };
}

type Look = { yaw: number; pitch: number };

/** Writes how far the phone has been turned since this started into `look` (radians). */
export function useMotionLook(enabled: boolean, look: MutableRefObject<Look>) {
  useEffect(() => {
    if (!enabled) return;
    const euler = new THREE.Euler();
    const q = new THREE.Quaternion();
    const flat = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
    const turn = new THREE.Quaternion();
    const forward = new THREE.Vector3();
    const zAxis = new THREE.Vector3(0, 0, 1);
    let start: Look | null = null;
    let lastAngle = 0;

    const onMove = (e: DeviceOrientationEvent) => {
      if (e.alpha === null || e.beta === null || e.gamma === null) return;
      const angle = window.screen.orientation?.angle ?? 0;
      if (angle !== lastAngle) { start = null; lastAngle = angle; }
      const rad = THREE.MathUtils.degToRad;
      q.setFromEuler(euler.set(rad(e.beta), rad(e.alpha), -rad(e.gamma), 'YXZ'))
        .multiply(flat).multiply(turn.setFromAxisAngle(zAxis, -rad(angle)));
      forward.set(0, 0, -1).applyQuaternion(q);
      const now = { yaw: Math.atan2(-forward.x, -forward.z), pitch: Math.asin(THREE.MathUtils.clamp(forward.y, -1, 1)) };
      start ??= now;
      const yaw = now.yaw - start.yaw;
      look.current.yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
      look.current.pitch = now.pitch - start.pitch;
    };
    window.addEventListener('deviceorientation', onMove);
    return () => {
      window.removeEventListener('deviceorientation', onMove);
      look.current.yaw = 0;
      look.current.pitch = 0;
    };
  }, [enabled, look]);
}

/** iPhones ask permission for motion sensors, and only in response to a tap. */
export async function requestMotionAccess() {
  const api = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined;
  if (!api) return false;
  try {
    return !api.requestPermission || await api.requestPermission() !== 'denied';
  } catch {
    return false;
  }
}
