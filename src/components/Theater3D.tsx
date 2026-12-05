import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import { OrbitControls, Text, RoundedBox } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import {
  RotateCcw, Eye, Film, Clock, Volume2, VolumeX, Camera,
  Grid3X3, Ticket, CreditCard, X, Check, Maximize2,
  ChevronDown, ChevronRight, Armchair, Sparkles, Sun, SunDim,
  Video, VideoOff,
} from 'lucide-react';

// --- TYPES ---
export interface Seat {
  id: string;
  row: string;
  number: number;
  status: 'available' | 'booked' | 'selected';
  type: 'standard' | 'premium' | 'vip' | 'accessible';
  price: number;
  isBooked?: boolean;
  isSelected?: boolean;
}

export interface Movie {
  id: string;
  title: string;
  image: string;
  video: string;
  description: string;
  duration: string;
  rating: string;
  genre: string;
}

export interface Showtime {
  id: string;
  time: string;
  label: string;
}

export interface BookingPayload {
  movie: Movie;
  showtime: Showtime;
  seats: Seat[];
  subtotal: number;
  total: number;
}

export interface Theater3DProps {
  seats: Seat[];
  onSeatClick: (seat: Seat) => void;
  /** Optional: called when the user confirms payment in the modal. */
  onConfirmBooking?: (payload: BookingPayload) => void;
}

interface CameraTarget {
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
}

type ViewMode = 'default' | 'topdown' | 'front' | 'side';
type Vec3 = [number, number, number];
type SoundType = 'click' | 'select' | 'hover' | 'success' | 'error';

// --- CONSTANTS ---
const SCREEN_Z = -14;
const SCREEN_Y = 6.5;
const SCREEN_WIDTH = 22;
const SCREEN_HEIGHT = 10;
const ROW_DEPTH = 1.9;
const ROW_RISE = 0.42;
const SERVICE_FEE = 2.5;
const DEFAULT_CAMERA_POS = new THREE.Vector3(0, 10, 24);
const DEFAULT_LOOK_AT = new THREE.Vector3(0, 4, 0);

const SEAT_COLORS: Record<Seat['type'], { base: string; hover: string; selected: string; booked: string }> = {
  standard: { base: '#3b4a5c', hover: '#5a718c', selected: '#10b981', booked: '#1a1a2e' },
  premium: { base: '#2563eb', hover: '#60a5fa', selected: '#10b981', booked: '#1a1a2e' },
  vip: { base: '#7c3aed', hover: '#a78bfa', selected: '#10b981', booked: '#1a1a2e' },
  accessible: { base: '#0d9488', hover: '#2dd4bf', selected: '#10b981', booked: '#1a1a2e' },
};

const TYPE_LABEL: Record<Seat['type'], string> = {
  standard: 'Standard',
  premium: 'Premium',
  vip: 'VIP',
  accessible: 'Accessible',
};

const TYPE_BADGE: Record<Seat['type'], string> = {
  standard: 'bg-gray-500',
  premium: 'bg-blue-500',
  vip: 'bg-purple-500',
  accessible: 'bg-teal-500',
};

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

// --- DATA ---
const movies: Movie[] = [
  {
    id: '1',
    title: 'The Dark Knight',
    image: 'https://image.tmdb.org/t/p/w300/qJ2tW6WMUDux911BTUgMe1YdBGm.jpg',
    video: 'https://www.youtube.com/watch?v=EXeTwQWrcwY',
    description: 'Batman faces the Joker who wants to plunge Gotham into anarchy.',
    duration: '2h 32m',
    rating: 'PG-13',
    genre: 'Action • Crime',
  },
  {
    id: '2',
    title: 'Inception',
    image: 'https://image.tmdb.org/t/p/w300/ljsZTbVsrQSqZgWeep2B1QiDKuh.jpg',
    video: 'https://www.youtube.com/watch?v=YoHD9XEInc0',
    description: 'A thief steals secrets through dream-sharing technology.',
    duration: '2h 28m',
    rating: 'PG-13',
    genre: 'Sci-Fi • Action',
  },
  {
    id: '3',
    title: 'Interstellar',
    image: 'https://image.tmdb.org/t/p/w300/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg',
    video: 'https://www.youtube.com/watch?v=zSWdZVtXT7E',
    description: "Explorers travel through a wormhole to ensure humanity's survival.",
    duration: '2h 49m',
    rating: 'PG-13',
    genre: 'Sci-Fi • Adventure',
  },
  {
    id: '4',
    title: 'Oppenheimer',
    image: 'https://image.tmdb.org/t/p/w300/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg',
    video: 'https://www.youtube.com/watch?v=uYPbbksJxIg',
    description: 'The story of J. Robert Oppenheimer and the atomic bomb.',
    duration: '3h 00m',
    rating: 'R',
    genre: 'Biography • Drama',
  },
];

const showtimes: Showtime[] = [
  { id: '1', time: '10:00 AM', label: 'Morning' },
  { id: '2', time: '1:30 PM', label: 'Matinee' },
  { id: '3', time: '4:00 PM', label: 'Afternoon' },
  { id: '4', time: '7:00 PM', label: 'Evening' },
  { id: '5', time: '9:30 PM', label: 'Late Night' },
];

// --- HELPERS ---
const isBookedSeat = (s: Seat) => s.status === 'booked' || !!s.isBooked;
const isSelectedSeat = (s: Seat) => s.status === 'selected' || !!s.isSelected;

function getYouTubeId(url: string) {
  const m = url.match(/(?:youtu\.be\/|v=|embed\/)([^#&?]{11})/);
  return m ? m[1] : null;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** True eye-level camera placed at the seat looking toward the screen center. */
function getSeatCamera([x, y, z]: Vec3): CameraTarget {
  return {
    position: new THREE.Vector3(x, y + 1.35, z + 0.15),
    lookAt: new THREE.Vector3(0, SCREEN_Y, SCREEN_Z),
  };
}

/** Shared rounded-box geometry builder (built once, reused across all instanced seats). */
function createRoundedBoxGeometry(w: number, h: number, d: number, r: number, smoothness = 3): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const eps = 0.00001;
  const radius = Math.min(r, w / 2 - eps, h / 2 - eps);
  const x = -w / 2;
  const y = -h / 2;

  shape.moveTo(x, y + radius);
  shape.lineTo(x, y + h - radius);
  shape.quadraticCurveTo(x, y + h, x + radius, y + h);
  shape.lineTo(x + w - radius, y + h);
  shape.quadraticCurveTo(x + w, y + h, x + w, y + h - radius);
  shape.lineTo(x + w, y + radius);
  shape.quadraticCurveTo(x + w, y, x + w - radius, y);
  shape.lineTo(x + radius, y);
  shape.quadraticCurveTo(x, y, x, y + radius);

  const depth = Math.max(d - radius * 2, eps);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: smoothness,
    steps: 1,
    bevelSize: radius,
    bevelThickness: radius,
    curveSegments: smoothness,
  });
  geo.center();
  return geo;
}

/** Builds a single texture atlas + merged BufferGeometry for all seat numbers (1 draw call total). */
function buildSeatNumberMeshData(seats: Seat[], positions: Map<string, Vec3>) {
  const uniqueNumbers = Array.from(new Set(seats.map(s => s.number))).sort((a, b) => a - b);
  const grid = Math.max(1, Math.ceil(Math.sqrt(uniqueNumbers.length)));
  const cellPx = 64;
  const sizePx = grid * cellPx;

  const canvas = document.createElement('canvas');
  canvas.width = sizePx;
  canvas.height = sizePx;
  const ctx = canvas.getContext('2d');
  const indexMap = new Map<number, number>();

  if (ctx) {
    ctx.clearRect(0, 0, sizePx, sizePx);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    uniqueNumbers.forEach((num, idx) => {
      indexMap.set(num, idx);
      const col = idx % grid;
      const row = Math.floor(idx / grid);
      ctx.fillText(String(num), col * cellPx + cellPx / 2, row * cellPx + cellPx / 2);
    });
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  texture.minFilter = THREE.LinearFilter;

  const count = seats.length;
  const posArr = new Float32Array(count * 4 * 3);
  const uvArr = new Float32Array(count * 4 * 2);
  const indices: number[] = [];
  const half = 0.22;

  seats.forEach((seat, i) => {
    const p = positions.get(seat.id);
    if (!p) return;
    const [sx, sy, sz] = p;
    const y = sy + 0.235;
    const z = sz - 0.04;
    const baseV = i * 4;

    // Quad lying flat on the seat cushion facing up
    posArr.set([
      sx - half, y, z + half,
      sx + half, y, z + half,
      sx + half, y, z - half,
      sx - half, y, z - half,
    ], baseV * 3);

    const atlasIdx = indexMap.get(seat.number) ?? 0;
    const col = atlasIdx % grid;
    const row = Math.floor(atlasIdx / grid);
    const u0 = col / grid;
    const u1 = (col + 1) / grid;
    const v1 = 1 - row / grid;
    const v0 = 1 - (row + 1) / grid;

    uvArr.set([
      u0, v0,
      u1, v0,
      u1, v1,
      u0, v1,
    ], baseV * 2);

    indices.push(baseV, baseV + 1, baseV + 2, baseV, baseV + 2, baseV + 3);
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  return { geometry, texture };
}

/** Seat layout depends only on seat IDs/rows/numbers, not selection status. */
function useSeatLayout(seats: Seat[]) {
  const layoutKey = useMemo(() => seats.map(s => `${s.id}:${s.row}${s.number}`).join('|'), [seats]);

  return useMemo(() => {
    const byRow = new Map<string, Seat[]>();
    seats.forEach(s => {
      const list = byRow.get(s.row) ?? [];
      list.push(s);
      byRow.set(s.row, list);
    });

    const positions = new Map<string, Vec3>();
    const rowNames = [...byRow.keys()].sort((a, b) => a.localeCompare(b));
    let maxHalfWidth = 8;

    rowNames.forEach((row, rowIndex) => {
      const rowSeats = [...byRow.get(row)!].sort((a, b) => a.number - b.number);
      const mid = Math.floor(rowSeats.length / 2);
      const rowZ = rowIndex * ROW_DEPTH + 1;
      const rowY = rowIndex * ROW_RISE + 0.3;

      rowSeats.forEach((seat, i) => {
        const nx = (i - (rowSeats.length - 1) / 2) / Math.max(rowSeats.length / 2, 1);
        const curve = nx * nx * 0.4;
        const x = (i - (rowSeats.length - 1) / 2) * 1.15 + (i >= mid ? 0.7 : -0.7);
        maxHalfWidth = Math.max(maxHalfWidth, Math.abs(x));
        positions.set(seat.id, [x, rowY, rowZ + curve]);
      });
    });

    return { positions, rowNames, maxHalfWidth };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutKey]);
}

// --- AUDIO ---
const FREQS: Record<SoundType, number> = {
  click: 550,
  select: 750,
  hover: 420,
  success: 880,
  error: 220,
};

const useAudio = () => {
  const ctxRef = useRef<AudioContext | null>(null);
  const lastHover = useRef(0);

  const playSound = useCallback((type: SoundType) => {
    if (typeof window === 'undefined') return;
    if (type === 'hover') {
      const now = performance.now();
      if (now - lastHover.current < 70) return;
      lastHover.current = now;
    }
    try {
      if (!ctxRef.current) ctxRef.current = new AudioContext();
      const ctx = ctxRef.current;
      if (ctx.state === 'suspended') void ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = FREQS[type];
      osc.type = type === 'error' ? 'sawtooth' : 'sine';
      gain.gain.setValueAtTime(0.05, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.11);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.11);
    } catch {
      /* audio unavailable */
    }
  }, []);

  useEffect(() => () => { void ctxRef.current?.close(); }, []);
  return { playSound };
};

// --- SCREEN POSITION TRACKER (Zero React re-renders, zero DOM reflows) ---
function ScreenPositionTracker({
  overlayRef,
  enabled,
}: {
  overlayRef: React.RefObject<HTMLDivElement | null>;
  enabled: boolean;
}) {
  const { camera, size } = useThree();
  const lastCamKey = useRef('');
  const wasVisible = useRef(false);

  const tmp = useMemo(() => ({
    center: new THREE.Vector3(0, SCREEN_Y, SCREEN_Z + 0.05),
    dir: new THREE.Vector3(),
    toScreen: new THREE.Vector3(),
    viewP: new THREE.Vector3(),
    ndcP: new THREE.Vector3(),
  }), []);

  const corners = useMemo(() => {
    const hw = SCREEN_WIDTH / 2;
    const hh = SCREEN_HEIGHT / 2;
    const z = SCREEN_Z + 0.05;
    return [
      new THREE.Vector3(-hw, SCREEN_Y + hh, z),
      new THREE.Vector3(hw, SCREEN_Y + hh, z),
      new THREE.Vector3(-hw, SCREEN_Y - hh, z),
      new THREE.Vector3(hw, SCREEN_Y - hh, z),
    ];
  }, []);

  useFrame(() => {
    const el = overlayRef.current;
    if (!el) return;

    if (!enabled) {
      if (wasVisible.current) {
        el.style.visibility = 'hidden';
        wasVisible.current = false;
      }
      return;
    }

    // Skip projection entirely when camera & viewport haven't moved
    const camKey = `${camera.position.x.toFixed(3)},${camera.position.y.toFixed(3)},${camera.position.z.toFixed(3)},${camera.quaternion.x.toFixed(4)},${camera.quaternion.y.toFixed(4)},${camera.quaternion.z.toFixed(4)},${size.width},${size.height}`;
    if (camKey === lastCamKey.current) return;
    lastCamKey.current = camKey;

    camera.getWorldDirection(tmp.dir);
    tmp.toScreen.copy(tmp.center).sub(camera.position).normalize();
    if (tmp.dir.dot(tmp.toScreen) <= 0.15) {
      if (wasVisible.current) {
        el.style.visibility = 'hidden';
        wasVisible.current = false;
      }
      return;
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const c of corners) {
      // Guard against corners behind the near plane producing inverted NDC
      tmp.viewP.copy(c).applyMatrix4(camera.matrixWorldInverse);
      if (tmp.viewP.z >= -0.2) {
        if (wasVisible.current) {
          el.style.visibility = 'hidden';
          wasVisible.current = false;
        }
        return;
      }
      tmp.ndcP.copy(c).project(camera);
      const x = ((tmp.ndcP.x + 1) / 2) * size.width;
      const y = ((1 - tmp.ndcP.y) / 2) * size.height;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }

    const width = Math.max(0, maxX - minX - 2);
    const height = Math.max(0, maxY - minY - 2);
    const visible = width > 40 && height > 25 && maxX > 0 && minX < size.width && maxY > 0 && minY < size.height;

    if (!visible) {
      if (wasVisible.current) {
        el.style.visibility = 'hidden';
        wasVisible.current = false;
      }
      return;
    }

    el.style.transform = `translate3d(${(minX + 1).toFixed(1)}px, ${(minY + 1).toFixed(1)}px, 0)`;
    el.style.width = `${width.toFixed(1)}px`;
    el.style.height = `${height.toFixed(1)}px`;
    if (!wasVisible.current) {
      el.style.visibility = 'visible';
      wasVisible.current = true;
    }
  });

  return null;
}

// --- CAMERA CONTROLLER ---
function CameraController({
  target,
  isAnimating,
  onDone,
  controlsRef,
  sceneRef,
}: {
  target: CameraTarget;
  isAnimating: boolean;
  onDone: () => void;
  controlsRef: React.MutableRefObject<OrbitControlsImpl | null>;
  sceneRef: React.MutableRefObject<{ scene: THREE.Scene; camera: THREE.Camera } | null>;
}) {
  const { camera, scene } = useThree();
  const progress = useRef(0);
  const startPos = useRef(new THREE.Vector3());
  const startTarget = useRef(new THREE.Vector3());
  const initialized = useRef(false);

  // Expose scene/camera for on-demand screenshots (avoids preserveDrawingBuffer)
  useEffect(() => {
    sceneRef.current = { scene, camera };
  }, [scene, camera, sceneRef]);

  // Set initial OrbitControls target once (never pass `target` as a reactive prop!)
  useEffect(() => {
    if (!initialized.current && controlsRef.current) {
      controlsRef.current.target.copy(DEFAULT_LOOK_AT);
      controlsRef.current.update();
      initialized.current = true;
    }
  }, [controlsRef]);

  useEffect(() => {
    if (!isAnimating) return;
    progress.current = 0;
    startPos.current.copy(camera.position);
    if (controlsRef.current) startTarget.current.copy(controlsRef.current.target);
  }, [isAnimating, target, camera, controlsRef]);

  useFrame((_, delta) => {
    if (!isAnimating) return;
    progress.current = Math.min(progress.current + delta * 1.6, 1);
    const t = easeInOutCubic(progress.current);
    camera.position.lerpVectors(startPos.current, target.position, t);
    const controls = controlsRef.current;
    if (controls) {
      controls.target.lerpVectors(startTarget.current, target.lookAt, t);
      controls.update();
    } else {
      camera.lookAt(target.lookAt);
    }
    if (progress.current >= 1) {
      progress.current = 0;
      onDone();
    }
  });

  return null;
}

// --- INSTANCED SEATS (Reduces ~1,200+ draw calls down to ~9 draw calls) ---
interface InstancedSeatsProps {
  seats: Seat[];
  positions: Map<string, Vec3>;
  highlightSet: Set<string>;
  soundEnabled: boolean;
  playSound: (t: SoundType) => void;
  onSeatClick: (s: Seat) => void;
  onSeatDoubleClick: (s: Seat) => void;
  onHoverChange: (s: Seat | null) => void;
}

const InstancedSeats = React.memo(function InstancedSeats({
  seats,
  positions,
  highlightSet,
  soundEnabled,
  playSound,
  onSeatClick,
  onSeatDoubleClick,
  onHoverChange,
}: InstancedSeatsProps) {
  const count = seats.length;

  const baseRef = useRef<THREE.InstancedMesh>(null);
  const cushionRef = useRef<THREE.InstancedMesh>(null);
  const backrestRef = useRef<THREE.InstancedMesh>(null);
  const armRef = useRef<THREE.InstancedMesh>(null);
  const glowRef = useRef<THREE.InstancedMesh>(null);
  const vipHeadRef = useRef<THREE.InstancedMesh>(null);
  const vipBadgeRef = useRef<THREE.InstancedMesh>(null);
  const premBadgeRef = useRef<THREE.InstancedMesh>(null);
  const accBadgeRef = useRef<THREE.InstancedMesh>(null);

  const hoveredIdxRef = useRef<number>(-1);
  const foldValues = useRef<Float32Array>(new Float32Array(0));
  const scaleValues = useRef<Float32Array>(new Float32Array(0));
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tmpColor = useMemo(() => new THREE.Color(), []);

  // Shared geometries built once & disposed on unmount
  const geos = useMemo(() => ({
    base: new THREE.CylinderGeometry(0.55, 0.6, 0.1, 10),
    cushion: createRoundedBoxGeometry(0.95, 0.25, 0.8, 0.07, 2),
    backrest: createRoundedBoxGeometry(0.95, 0.85, 0.15, 0.06, 2),
    arm: new THREE.BoxGeometry(0.09, 0.2, 0.65),
    glow: new THREE.CircleGeometry(1.05, 18),
    vipHead: createRoundedBoxGeometry(0.7, 0.2, 0.12, 0.05, 2),
    vipBadge: new THREE.OctahedronGeometry(0.1, 0),
    premBadge: new THREE.SphereGeometry(0.06, 10, 10),
    accBadge: new THREE.TorusGeometry(0.08, 0.02, 8, 12),
  }), []);

  useEffect(() => () => {
    Object.values(geos).forEach(g => g.dispose());
  }, [geos]);

  // Merged seat numbers (1 draw call for all seat numbers)
  const numberMesh = useMemo(() => buildSeatNumberMeshData(seats, positions), [seats, positions]);
  useEffect(() => () => {
    numberMesh.geometry.dispose();
    numberMesh.texture.dispose();
  }, [numberMesh]);

  // Partition indices for type-specific decorative meshes
  const { vipIndices, premIndices, accIndices } = useMemo(() => {
    const vip: number[] = [];
    const prem: number[] = [];
    const acc: number[] = [];
    seats.forEach((s, i) => {
      if (s.type === 'vip') vip.push(i);
      else if (s.type === 'premium') prem.push(i);
      else if (s.type === 'accessible') acc.push(i);
    });
    return { vipIndices: vip, premIndices: prem, accIndices: acc };
  }, [seats]);

  // Reset animation buffers when seat count changes
  useEffect(() => {
    foldValues.current = new Float32Array(count);
    scaleValues.current = new Float32Array(count).fill(1);
    seats.forEach((s, i) => {
      foldValues.current[i] = isSelectedSeat(s) ? 1 : 0;
    });
  }, [count, seats]);

  // Populate static matrices (bases, arms, badges) whenever layout changes
  useEffect(() => {
    if (!count) return;
    const base = baseRef.current;
    const arm = armRef.current;
    const cushion = cushionRef.current;
    const backrest = backrestRef.current;
    const vipHead = vipHeadRef.current;
    const vipBadge = vipBadgeRef.current;
    const premBadge = premBadgeRef.current;
    const accBadge = accBadgeRef.current;

    seats.forEach((seat, i) => {
      const p = positions.get(seat.id);
      if (!p) return;
      const [x, y, z] = p;

      if (base) {
        dummy.position.set(x, y - 0.05, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        base.setMatrixAt(i, dummy.matrix);
      }

      if (arm) {
        [-1, 1].forEach((side, sIdx) => {
          dummy.position.set(x + side * 0.54, y + 0.3, z + 0.05);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          arm.setMatrixAt(i * 2 + sIdx, dummy.matrix);
        });
      }

      if (cushion) {
        const f = foldValues.current[i] ?? 0;
        dummy.position.set(x, y + 0.1 - f * 0.08, z - f * 0.05);
        dummy.rotation.set(f * 0.35, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        cushion.setMatrixAt(i, dummy.matrix);
      }

      if (backrest) {
        dummy.position.set(x, y + 0.55, z + 0.38);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        backrest.setMatrixAt(i, dummy.matrix);
      }
    });

    vipIndices.forEach((seatIdx, k) => {
      const p = positions.get(seats[seatIdx].id);
      if (!p) return;
      if (vipHead) {
        dummy.position.set(p[0], p[1] + 1.05, p[2] + 0.35);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        vipHead.setMatrixAt(k, dummy.matrix);
      }
      if (vipBadge) {
        dummy.position.set(p[0], p[1] + 1.2, p[2] + 0.35);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        vipBadge.setMatrixAt(k, dummy.matrix);
      }
    });

    premIndices.forEach((seatIdx, k) => {
      const p = positions.get(seats[seatIdx].id);
      if (!p || !premBadge) return;
      dummy.position.set(p[0], p[1] + 1.03, p[2] + 0.35);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      premBadge.setMatrixAt(k, dummy.matrix);
    });

    accIndices.forEach((seatIdx, k) => {
      const p = positions.get(seats[seatIdx].id);
      if (!p || !accBadge) return;
      dummy.position.set(p[0], p[1] + 1.03, p[2] + 0.35);
      dummy.rotation.set(Math.PI / 2, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      accBadge.setMatrixAt(k, dummy.matrix);
    });

    [base, arm, cushion, backrest, vipHead, vipBadge, premBadge, accBadge].forEach(m => {
      if (m) {
        m.instanceMatrix.needsUpdate = true;
        m.computeBoundingSphere();
      }
    });
  }, [seats, positions, count, dummy, vipIndices, premIndices, accIndices]);

  // Helper to refresh colors & glow discs (called on selection/highlight/hover change)
  const syncColorsAndGlows = useCallback(() => {
    const cushion = cushionRef.current;
    const backrest = backrestRef.current;
    const glow = glowRef.current;
    const vipHead = vipHeadRef.current;
    if (!cushion || !backrest || !glow) return;

    const hIdx = hoveredIdxRef.current;

    seats.forEach((seat, i) => {
      const booked = isBookedSeat(seat);
      const selected = isSelectedSeat(seat);
      const highlighted = highlightSet.has(seat.id);
      const hovered = i === hIdx && !booked;
      const palette = SEAT_COLORS[seat.type];

      const hex = booked
        ? palette.booked
        : selected
          ? palette.selected
          : highlighted
            ? '#fbbf24'
            : hovered
              ? palette.hover
              : palette.base;

      tmpColor.set(hex);
      cushion.setColorAt(i, tmpColor);
      backrest.setColorAt(i, tmpColor);

      const p = positions.get(seat.id);
      if (p && (selected || highlighted || hovered)) {
        dummy.position.set(p[0], p[1] - 0.08, p[2]);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        glow.setMatrixAt(i, dummy.matrix);
        tmpColor.set(selected ? '#10b981' : highlighted ? '#fbbf24' : '#60a5fa');
        glow.setColorAt(i, tmpColor);
      } else {
        dummy.position.set(0, -100, 0);
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        glow.setMatrixAt(i, dummy.matrix);
      }
    });

    if (vipHead) {
      vipIndices.forEach((seatIdx, k) => {
        const seat = seats[seatIdx];
        const booked = isBookedSeat(seat);
        const selected = isSelectedSeat(seat);
        const highlighted = highlightSet.has(seat.id);
        const hovered = seatIdx === hIdx && !booked;
        const palette = SEAT_COLORS[seat.type];
        tmpColor.set(
          booked ? palette.booked : selected ? palette.selected : highlighted ? '#fbbf24' : hovered ? palette.hover : palette.base
        );
        vipHead.setColorAt(k, tmpColor);
      });
      if (vipHead.instanceColor) vipHead.instanceColor.needsUpdate = true;
    }

    if (cushion.instanceColor) cushion.instanceColor.needsUpdate = true;
    if (backrest.instanceColor) backrest.instanceColor.needsUpdate = true;
    glow.instanceMatrix.needsUpdate = true;
    if (glow.instanceColor) glow.instanceColor.needsUpdate = true;
  }, [seats, positions, highlightSet, vipIndices, dummy, tmpColor]);

  useEffect(() => {
    syncColorsAndGlows();
  }, [syncColorsAndGlows]);

  // Single centralized animation loop — only touches matrices that are actively moving
  useFrame((_, delta) => {
    const cushion = cushionRef.current;
    const backrest = backrestRef.current;
    if (!cushion || !backrest || !count) return;

    const folds = foldValues.current;
    const scales = scaleValues.current;
    const hIdx = hoveredIdxRef.current;
    let cushionDirty = false;
    let backrestDirty = false;

    for (let i = 0; i < count; i++) {
      const seat = seats[i];
      const booked = isBookedSeat(seat);
      const targetFold = isSelectedSeat(seat) ? 1 : 0;
      const targetScale = i === hIdx && !booked ? 1.12 : 1;

      const fDiff = Math.abs(folds[i] - targetFold);
      const sDiff = Math.abs(scales[i] - targetScale);
      if (fDiff < 0.001 && sDiff < 0.001) continue;

      folds[i] = fDiff < 0.001 ? targetFold : THREE.MathUtils.damp(folds[i], targetFold, 9, delta);
      scales[i] = sDiff < 0.001 ? targetScale : THREE.MathUtils.damp(scales[i], targetScale, 14, delta);

      const p = positions.get(seat.id);
      if (!p) continue;
      const [x, y, z] = p;
      const s = scales[i];
      const f = folds[i];

      dummy.position.set(x, y + 0.1 - f * 0.08, z - f * 0.05);
      dummy.rotation.set(f * 0.35, 0, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      cushion.setMatrixAt(i, dummy.matrix);
      cushionDirty = true;

      dummy.position.set(x, y + 0.55, z + 0.38);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      backrest.setMatrixAt(i, dummy.matrix);
      backrestDirty = true;
    }

    if (cushionDirty) cushion.instanceMatrix.needsUpdate = true;
    if (backrestDirty) backrest.instanceMatrix.needsUpdate = true;
  });

  // Clean up cursor on unmount
  useEffect(() => () => { document.body.style.cursor = 'auto'; }, []);

  const handlePointerMove = useCallback((e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const idx = e.instanceId;
    if (idx === undefined || idx === hoveredIdxRef.current) return;
    hoveredIdxRef.current = idx;
    const seat = seats[idx];
    if (!seat) return;
    const booked = isBookedSeat(seat);
    document.body.style.cursor = booked ? 'not-allowed' : 'pointer';
    if (soundEnabled && !booked) playSound('hover');
    syncColorsAndGlows();
    onHoverChange(seat);
  }, [seats, soundEnabled, playSound, syncColorsAndGlows, onHoverChange]);

  const handlePointerOut = useCallback(() => {
    if (hoveredIdxRef.current === -1) return;
    hoveredIdxRef.current = -1;
    document.body.style.cursor = 'auto';
    syncColorsAndGlows();
    onHoverChange(null);
  }, [syncColorsAndGlows, onHoverChange]);

  const handleClick = useCallback((e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 4) return;
    const idx = e.instanceId;
    if (idx === undefined) return;
    const seat = seats[idx];
    if (!seat) return;
    if (isBookedSeat(seat)) {
      if (soundEnabled) playSound('error');
      return;
    }
    if (soundEnabled) playSound('select');
    onSeatClick(seat);
  }, [seats, soundEnabled, playSound, onSeatClick]);

  const handleDoubleClick = useCallback((e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const idx = e.instanceId;
    if (idx === undefined) return;
    const seat = seats[idx];
    if (seat) onSeatDoubleClick(seat);
  }, [seats, onSeatDoubleClick]);

  if (!count) return null;

  return (
    <group>
      {/* Pedestals */}
      <instancedMesh ref={baseRef} args={[geos.base, undefined, count]} frustumCulled={false}>
        <meshStandardMaterial color="#1a1a2e" roughness={0.35} metalness={0.75} />
      </instancedMesh>

      {/* Cushions (interactive) */}
      <instancedMesh
        ref={cushionRef}
        args={[geos.cushion, undefined, count]}
        castShadow
        receiveShadow
        frustumCulled={false}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
      >
        <meshStandardMaterial color="#ffffff" roughness={0.65} metalness={0.1} emissive="#0f172a" emissiveIntensity={0.25} />
      </instancedMesh>

      {/* Backrests (interactive) */}
      <instancedMesh
        ref={backrestRef}
        args={[geos.backrest, undefined, count]}
        castShadow
        receiveShadow
        frustumCulled={false}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
      >
        <meshStandardMaterial color="#ffffff" roughness={0.65} metalness={0.1} emissive="#0f172a" emissiveIntensity={0.2} />
      </instancedMesh>

      {/* Armrests (2 per seat) */}
      <instancedMesh ref={armRef} args={[geos.arm, undefined, count * 2]} frustumCulled={false}>
        <meshStandardMaterial color="#2a2a3e" roughness={0.3} metalness={0.85} />
      </instancedMesh>

      {/* Floor glow discs for selected/highlighted/hovered seats */}
      <instancedMesh ref={glowRef} args={[geos.glow, undefined, count]} frustumCulled={false}>
        <meshBasicMaterial color="#ffffff" transparent opacity={0.32} depthWrite={false} />
      </instancedMesh>

      {/* Seat numbers (1 merged draw call) */}
      <mesh geometry={numberMesh.geometry}>
        <meshBasicMaterial map={numberMesh.texture} transparent alphaTest={0.1} depthWrite={false} />
      </mesh>

      {/* Type-specific details */}
      {vipIndices.length > 0 && (
        <>
          <instancedMesh ref={vipHeadRef} args={[geos.vipHead, undefined, vipIndices.length]} frustumCulled={false}>
            <meshStandardMaterial color="#ffffff" roughness={0.6} metalness={0.2} />
          </instancedMesh>
          <instancedMesh ref={vipBadgeRef} args={[geos.vipBadge, undefined, vipIndices.length]} frustumCulled={false}>
            <meshStandardMaterial color="#fbbf24" emissive="#fbbf24" emissiveIntensity={1.4} metalness={0.9} roughness={0.15} />
          </instancedMesh>
        </>
      )}

      {premIndices.length > 0 && (
        <instancedMesh ref={premBadgeRef} args={[geos.premBadge, undefined, premIndices.length]} frustumCulled={false}>
          <meshStandardMaterial color="#60a5fa" emissive="#60a5fa" emissiveIntensity={1.2} metalness={0.8} roughness={0.2} />
        </instancedMesh>
      )}

      {accIndices.length > 0 && (
        <instancedMesh ref={accBadgeRef} args={[geos.accBadge, undefined, accIndices.length]} frustumCulled={false}>
          <meshStandardMaterial color="#34d399" emissive="#34d399" emissiveIntensity={1.0} metalness={0.8} roughness={0.2} />
        </instancedMesh>
      )}
    </group>
  );
});

// --- PREMIUM THEATER SCREEN ---
const PremiumTheaterScreen = React.memo(function PremiumTheaterScreen({ movieTitle }: { movieTitle: string }) {
  const screenRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    const mat = screenRef.current?.material as THREE.MeshStandardMaterial | undefined;
    if (mat) mat.emissiveIntensity = (Math.sin(state.clock.elapsedTime * 0.5) * 0.12 + 0.88) * 0.3;
  });

  return (
    <group position={[0, SCREEN_Y, SCREEN_Z]}>
      <mesh position={[0, 0, -1.2]} receiveShadow>
        <boxGeometry args={[42, 20, 0.5]} />
        <meshStandardMaterial color="#0a0a15" roughness={0.9} />
      </mesh>
      {[-1, 1].map(side => (
        <group key={side} position={[side * (SCREEN_WIDTH / 2 + 2), 0, -0.8]}>
          <mesh>
            <boxGeometry args={[3, SCREEN_HEIGHT + 4, 0.3]} />
            <meshStandardMaterial color="#1a1a2e" roughness={0.6} metalness={0.4} />
          </mesh>
          <mesh position={[0, 0, 0.2]}>
            <boxGeometry args={[0.1, SCREEN_HEIGHT + 4, 0.05]} />
            <meshBasicMaterial color="#3b82f6" />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 0, -0.15]}>
        <boxGeometry args={[SCREEN_WIDTH + 2, SCREEN_HEIGHT + 1.5, 0.2]} />
        <meshStandardMaterial color="#0f0f1e" roughness={0.4} metalness={0.6} />
      </mesh>
      <mesh position={[0, 0, -0.08]}>
        <boxGeometry args={[SCREEN_WIDTH + 1.2, SCREEN_HEIGHT + 0.8, 0.15]} />
        <meshStandardMaterial color="#1a1a35" roughness={0.3} metalness={0.7} />
      </mesh>
      <mesh ref={screenRef} position={[0, 0, 0.02]}>
        <planeGeometry args={[SCREEN_WIDTH, SCREEN_HEIGHT]} />
        <meshStandardMaterial color="#0a0a12" roughness={0.2} metalness={0.3} emissive="#1a1a3e" emissiveIntensity={0.25} />
      </mesh>

      {/* Single soft screen bounce light (replaces 4 separate screen lights) */}
      <pointLight position={[0, 0.5, 6]} intensity={5.5} distance={42} decay={1.6} color="#5e82e0" />

      {[-1, 1].map(side => (
        <group key={side} position={[side * (SCREEN_WIDTH / 2 + 3), 0, 0.5]}>
          {Array.from({ length: 5 }, (_, i) => (
            <mesh key={i} position={[side * (i * 0.55), 0, Math.sin(i * 0.7) * 0.2]}>
              <boxGeometry args={[0.45, SCREEN_HEIGHT + 4, 0.15]} />
              <meshStandardMaterial color={i % 2 === 0 ? '#8b1a1a' : '#a52828'} roughness={0.95} />
            </mesh>
          ))}
        </group>
      ))}
      <mesh position={[0, SCREEN_HEIGHT / 2 + 2.5, 0.8]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.12, 0.12, SCREEN_WIDTH + 12, 10]} />
        <meshStandardMaterial color="#8b7355" roughness={0.2} metalness={0.9} />
      </mesh>
      {[-1, 1].map(side => (
        <mesh key={side} position={[side * (SCREEN_WIDTH / 2 + 6.5), SCREEN_HEIGHT / 2 + 2.5, 0.8]}>
          <sphereGeometry args={[0.25, 10, 10]} />
          <meshStandardMaterial color="#d4af37" roughness={0.2} metalness={0.9} emissive="#d4af37" emissiveIntensity={0.3} />
        </mesh>
      ))}
      <mesh position={[0, SCREEN_HEIGHT / 2 + 2, 0.5]}>
        <boxGeometry args={[SCREEN_WIDTH + 10, 2.2, 0.8]} />
        <meshStandardMaterial color="#7a1a1a" roughness={0.9} />
      </mesh>
      <group position={[0, -SCREEN_HEIGHT / 2 - 1.5, 0.3]}>
        <Text fontSize={0.6} color="#6b8cce" anchorX="center" letterSpacing={0.15}>NOW SHOWING</Text>
        <Text position={[0, -0.8, 0]} fontSize={0.45} color="#9ab0d9" anchorX="center" letterSpacing={0.08} maxWidth={SCREEN_WIDTH - 2}>
          {movieTitle.toUpperCase()}
        </Text>
      </group>
    </group>
  );
});

// --- WALL SCONCES (emissive only; zero extra lights) ---
const SCONCES = (() => {
  const p: { pos: Vec3; rot: Vec3 }[] = [];
  for (let i = 0; i < 4; i++) {
    p.push({ pos: [-17.5, 6, -4 + i * 8], rot: [0, Math.PI / 2, 0] });
    p.push({ pos: [17.5, 6, -4 + i * 8], rot: [0, -Math.PI / 2, 0] });
  }
  return p;
})();

const CEILING_LIGHT_POS: Vec3[] = [
  [-10, 13.7, 0], [10, 13.7, 0],
  [-10, 13.7, 8], [10, 13.7, 8],
  [-10, 13.7, 16], [10, 13.7, 16],
];

// --- THEATER ENVIRONMENT ---
const TheaterEnvironment = React.memo(function TheaterEnvironment({
  lightsOn,
  rowCount,
  maxHalfWidth,
}: {
  lightsOn: boolean;
  rowCount: number;
  maxHalfWidth: number;
}) {
  const { scene } = useThree();
  const houseLightRef = useRef<THREE.DirectionalLight>(null);

  useEffect(() => {
    scene.fog = new THREE.FogExp2('#05050a', 0.0075);
    return () => { scene.fog = null; };
  }, [scene]);

  useFrame((_, delta) => {
    const light = houseLightRef.current;
    if (!light) return;
    const target = lightsOn ? 1.5 : 0.12;
    if (Math.abs(light.intensity - target) > 0.005) {
      light.intensity = THREE.MathUtils.damp(light.intensity, target, 4, delta);
    }
  });

  const stepWidth = Math.max(34, maxHalfWidth * 2 + 6);
  const steps = useMemo(
    () => Array.from({ length: Math.max(rowCount, 1) }, (_, i) => ({ z: i * ROW_DEPTH + 1, y: i * ROW_RISE, index: i })),
    [rowCount]
  );

  // Single Points draw call for all 40 ceiling stars
  const starGeo = useMemo(() => {
    const arr = new Float32Array(40 * 3);
    for (let i = 0; i < 40; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 32;
      arr[i * 3 + 1] = 13.5;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 35 + 5;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    return geo;
  }, []);

  useEffect(() => () => { starGeo.dispose(); }, [starGeo]);

  const aisleLength = Math.max(24, rowCount * ROW_DEPTH + 6);

  return (
    <group>
      {/* Single house light replaces 6 ceiling pointLights */}
      <directionalLight
        ref={houseLightRef}
        position={[0, 18, 12]}
        intensity={0.12}
        color="#ffe8c8"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={22}
        shadow-camera-bottom={-22}
        shadow-camera-near={2}
        shadow-camera-far={45}
        shadow-bias={-0.0005}
      />

      {/* Floor, aisle, walls, ceiling */}
      <mesh position={[0, -0.01, 2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[52, 64]} />
        <meshStandardMaterial color="#14142a" roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.008, aisleLength / 2 - 4]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[2.2, aisleLength]} />
        <meshStandardMaterial color="#2a0e0e" roughness={0.98} />
      </mesh>
      <mesh position={[-19, 7, 2]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[56, 16]} />
        <meshStandardMaterial color="#0f0f22" roughness={0.9} />
      </mesh>
      <mesh position={[19, 7, 2]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[56, 16]} />
        <meshStandardMaterial color="#0f0f22" roughness={0.9} />
      </mesh>
      <mesh position={[0, 7, 26]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[40, 16]} />
        <meshStandardMaterial color="#0a0a1a" roughness={0.95} />
      </mesh>
      <mesh position={[0, 14, 5]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[40, 48]} />
        <meshStandardMaterial color="#08081a" roughness={0.95} />
      </mesh>

      {/* Wall sconces */}
      {SCONCES.map((s, i) => (
        <group key={i} position={s.pos} rotation={s.rot}>
          <mesh>
            <cylinderGeometry args={[0.2, 0.25, 0.08, 6]} />
            <meshStandardMaterial color="#c4982a" roughness={0.25} metalness={0.9} />
          </mesh>
          <mesh position={[0, 0, 0.2]}>
            <sphereGeometry args={[0.12, 8, 8]} />
            <meshBasicMaterial color="#ffe8b0" />
          </mesh>
        </group>
      ))}

      {/* Tiered steps */}
      {steps.map(step => (
        <group key={step.index}>
          <mesh position={[0, step.y, step.z]} receiveShadow>
            <boxGeometry args={[stepWidth, 0.5, ROW_DEPTH]} />
            <meshStandardMaterial color="#1a1a32" roughness={0.75} />
          </mesh>
          <mesh position={[0, step.y + 0.26, step.z + 0.93]}>
            <boxGeometry args={[stepWidth - 4, 0.03, 0.03]} />
            <meshBasicMaterial color="#3a5a9a" />
          </mesh>
        </group>
      ))}

      {/* Exit signs */}
      {([[-17.5, 6.5, 22], [17.5, 6.5, 22]] as Vec3[]).map((pos, i) => (
        <group key={i} position={pos} rotation={[0, i === 0 ? Math.PI / 2 : -Math.PI / 2, 0]}>
          <RoundedBox args={[1.8, 0.55, 0.08]} radius={0.05} smoothness={2}>
            <meshStandardMaterial color="#059669" emissive="#059669" emissiveIntensity={1.6} />
          </RoundedBox>
          <Text position={[0, 0, 0.05]} fontSize={0.25} color="#fff" anchorX="center">EXIT</Text>
        </group>
      ))}

      {/* Ceiling light fixtures (visual only; lit by single directional house light) */}
      {CEILING_LIGHT_POS.map((pos, i) => (
        <group key={i} position={pos}>
          <mesh>
            <cylinderGeometry args={[0.4, 0.5, 0.15, 10]} />
            <meshStandardMaterial color="#1a1a2e" roughness={0.4} metalness={0.6} />
          </mesh>
          <mesh position={[0, -0.05, 0]}>
            <cylinderGeometry args={[0.38, 0.38, 0.05, 10]} />
            <meshBasicMaterial color={lightsOn ? '#fff3d6' : '#554c3e'} />
          </mesh>
        </group>
      ))}

      {/* Projector booth */}
      <group position={[0, 12, 24]}>
        <mesh>
          <boxGeometry args={[4.5, 3, 4]} />
          <meshStandardMaterial color="#0f0f22" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0.3, -2.05]}>
          <planeGeometry args={[3, 1.5]} />
          <meshStandardMaterial color="#1a1a3e" transparent opacity={0.6} />
        </mesh>
        <group position={[0, -0.2, -1.5]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.25, 0.25, 0.8, 10]} />
            <meshStandardMaterial color="#2a2a3e" roughness={0.2} metalness={0.8} />
          </mesh>
          <mesh position={[0, 0, -0.45]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.18, 0.15, 0.1, 10]} />
            <meshBasicMaterial color="#9bb8e0" />
          </mesh>
        </group>
      </group>

      {/* Surround speakers */}
      {([
        [-18, SCREEN_Y - 2, SCREEN_Z + 2],
        [18, SCREEN_Y - 2, SCREEN_Z + 2],
        [-18, SCREEN_Y + 2, SCREEN_Z + 2],
        [18, SCREEN_Y + 2, SCREEN_Z + 2],
      ] as Vec3[]).map((pos, i) => (
        <RoundedBox key={i} args={[0.6, 2, 0.8]} radius={0.08} smoothness={2} position={pos}>
          <meshStandardMaterial color="#0a0a1a" roughness={0.7} />
        </RoundedBox>
      ))}

      {/* Ceiling stars (1 draw call) */}
      <points geometry={starGeo}>
        <pointsMaterial color="#ffffff" size={0.14} sizeAttenuation transparent opacity={0.75} />
      </points>
    </group>
  );
});

// --- ROW LABELS (Dynamically positioned outside outermost seats) ---
const RowLabels = React.memo(function RowLabels({ rows, maxHalfWidth }: { rows: string[]; maxHalfWidth: number }) {
  const labelX = maxHalfWidth + 1.8;
  return (
    <group>
      {rows.map((row, i) => {
        const z = i * ROW_DEPTH + 1;
        const y = i * ROW_RISE + 0.6;
        return [-labelX, labelX].map(x => (
          <group key={`${row}${x}`} position={[x, y, z]}>
            <RoundedBox args={[0.6, 0.6, 0.1]} radius={0.05} smoothness={2}>
              <meshStandardMaterial color="#1a1a3e" roughness={0.5} emissive="#3a5a9a" emissiveIntensity={0.2} />
            </RoundedBox>
            <Text position={[0, 0, 0.06]} fontSize={0.38} color="#60a5fa" anchorX="center" anchorY="middle">
              {row}
            </Text>
          </group>
        ));
      })}
    </group>
  );
});

// --- 2D FLOATING SEAT TOOLTIP (Zero 3D CSS-transform jitter) ---
function FloatingSeatTooltip({
  seat,
  tooltipRef,
}: {
  seat: Seat | null;
  tooltipRef: React.RefObject<HTMLDivElement | null>;
}) {
  if (!seat) return null;
  const isBooked = isBookedSeat(seat);
  const isSelected = isSelectedSeat(seat);

  return (
    <div
      ref={tooltipRef}
      style={{ position: 'absolute', left: 0, top: 0, willChange: 'transform' }}
      className="z-30 pointer-events-none select-none bg-slate-900/95 backdrop-blur-xl text-white px-4 py-3 rounded-xl shadow-2xl border border-white/20 min-w-[205px]"
    >
      <div className="flex items-center justify-between gap-3 mb-1.5">
        <span className="font-bold text-sm">Row {seat.row} · Seat {seat.number}</span>
        <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${TYPE_BADGE[seat.type]} text-white`}>
          {TYPE_LABEL[seat.type]}
        </span>
      </div>
      <div className="flex justify-between text-xs mb-1">
        <span className="text-gray-400">Price</span>
        <span className="font-bold text-emerald-400">{inr.format(seat.price)}</span>
      </div>
      <div className="flex justify-between text-xs">
        <span className="text-gray-400">Status</span>
        <span className={`font-semibold ${isBooked ? 'text-red-400' : isSelected ? 'text-emerald-400' : 'text-sky-400'}`}>
          {isBooked ? '✕ Booked' : isSelected ? '✓ Selected' : '● Available'}
        </span>
      </div>
      {!isBooked && (
        <p className="mt-2 pt-1.5 border-t border-white/10 text-center text-[11px] text-gray-400">
          Click to {isSelected ? 'deselect' : 'select'} · Double-click for view
        </p>
      )}
    </div>
  );
}

// --- POSTER ---
function Poster({ src, className }: { src: string; className: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [src]);

  if (failed) {
    return (
      <div className={`${className} bg-slate-800 border border-white/10 flex items-center justify-center`}>
        <Film className="w-1/2 h-1/2 text-slate-500" />
      </div>
    );
  }
  return <img src={src} alt="" className={className} loading="lazy" onError={() => setFailed(true)} />;
}

// --- MINIMAP ---
function MiniMap({
  seats,
  selectedIds,
  onSeatClick,
}: {
  seats: Seat[];
  selectedIds: Set<string>;
  onSeatClick: (s: Seat) => void;
}) {
  const rows = useMemo(() => {
    const m: Record<string, Seat[]> = {};
    seats.forEach(s => { (m[s.row] ??= []).push(s); });
    return Object.entries(m)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([row, list]) => [row, [...list].sort((a, b) => a.number - b.number)] as const);
  }, [seats]);

  const dotColor = (s: Seat) => {
    if (isBookedSeat(s)) return 'bg-slate-700';
    if (selectedIds.has(s.id)) return 'bg-emerald-400 ring-2 ring-emerald-300 shadow-lg shadow-emerald-400/50';
    if (s.type === 'vip') return 'bg-purple-500';
    if (s.type === 'premium') return 'bg-blue-500';
    if (s.type === 'accessible') return 'bg-teal-500';
    return 'bg-slate-400';
  };

  return (
    <div className="bg-slate-900/95 backdrop-blur-xl p-4 rounded-xl border border-white/20 shadow-2xl max-h-[340px] overflow-auto">
      <div className="w-full h-1.5 bg-gradient-to-r from-transparent via-blue-500 to-transparent rounded-full mb-2.5 shadow-lg shadow-blue-500/50" />
      <p className="text-[9px] text-center text-slate-400 mb-2 tracking-widest uppercase font-semibold">Screen</p>
      <div className="space-y-1.5">
        {rows.map(([row, rowSeats]) => (
          <div key={row} className="flex items-center gap-1">
            <span className="text-[8px] text-slate-500 w-3 text-right font-bold">{row}</span>
            <div className="flex gap-1">
              {rowSeats.map(seat => {
                const booked = isBookedSeat(seat);
                return (
                  <button
                    key={seat.id}
                    aria-label={`Row ${seat.row} seat ${seat.number}${booked ? ' (booked)' : ''}`}
                    onClick={() => !booked && onSeatClick(seat)}
                    disabled={booked}
                    className={`w-2.5 h-2.5 rounded-sm transition-transform hover:scale-150 ${dotColor(seat)} ${booked ? 'cursor-not-allowed opacity-40' : 'cursor-pointer hover:z-10'}`}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// --- BOOKING MODAL ---
function BookingModal({
  isOpen,
  onClose,
  onConfirm,
  selectedSeats,
  movie,
  showtime,
  subtotal,
}: {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  selectedSeats: Seat[];
  movie: Movie;
  showtime: Showtime;
  subtotal: number;
}) {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || selectedSeats.length === 0) return null;

  return (
    <div className="fixed inset-0 bg-black/90 backdrop-blur-md flex items-center justify-center z-[60] p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Confirm booking"
        className="bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950 border border-white/20 rounded-2xl p-6 max-w-md w-full shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-xl font-bold text-white flex items-center gap-2">
            <Ticket className="w-5 h-5 text-emerald-400" /> Confirm Booking
          </h3>
          <button
            onClick={onClose}
            aria-label="Close"
            className="text-gray-500 hover:text-white p-1.5 hover:bg-white/10 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4">
          <div className="bg-white/5 rounded-xl p-4 flex gap-3 border border-white/10">
            <Poster src={movie.image} className="w-14 h-20 object-cover rounded-lg shadow-lg" />
            <div>
              <p className="text-white font-bold text-base">{movie.title}</p>
              <p className="text-gray-400 text-xs mt-0.5">{movie.genre}</p>
              <div className="flex gap-2 mt-1.5 text-xs text-gray-400">
                <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{movie.duration}</span>
                <span className="px-1.5 bg-amber-500/20 text-amber-400 rounded text-[10px] font-bold">{movie.rating}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 bg-white/5 rounded-xl px-4 py-3 text-sm border border-white/10">
            <Clock className="w-4 h-4 text-blue-400" />
            <span className="text-white font-semibold">{showtime.time}</span>
            <span className="text-gray-400 text-xs">· {showtime.label}</span>
          </div>

          <div className="bg-white/5 rounded-xl p-4 border border-white/10">
            <p className="text-[11px] text-gray-400 uppercase tracking-wider mb-2 font-semibold">Selected Seats</p>
            <div className="flex flex-wrap gap-2">
              {selectedSeats.map(s => (
                <span
                  key={s.id}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                    s.type === 'vip'
                      ? 'bg-purple-500/20 text-purple-300 border-purple-500/30'
                      : s.type === 'premium'
                        ? 'bg-blue-500/20 text-blue-300 border-blue-500/30'
                        : 'bg-white/5 text-gray-300 border-white/10'
                  }`}
                >
                  {s.row}{s.number} <span className="text-gray-400 ml-1">{inr.format(s.price)}</span>
                </span>
              ))}
            </div>
          </div>

          <div className="border-t border-white/10 pt-3 space-y-2">
            <div className="flex justify-between text-sm text-gray-400">
              <span>{selectedSeats.length}× Tickets</span>
              <span>{inr.format(subtotal)}</span>
            </div>
            <div className="flex justify-between text-sm text-gray-500">
              <span>Service fee</span>
              <span>{inr.format(SERVICE_FEE)}</span>
            </div>
            <div className="flex justify-between text-base font-bold text-white pt-2 border-t border-white/10">
              <span>Total</span>
              <span className="text-emerald-400 text-lg">{inr.format(subtotal + SERVICE_FEE)}</span>
            </div>
          </div>

          <div className="flex gap-3 mt-2">
            <button
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl border border-white/10 text-gray-400 hover:text-white hover:bg-white/5 text-sm font-semibold transition-all"
            >
              Cancel
            </button>
            <button
              onClick={onConfirm}
              className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/30 transition-all"
            >
              <CreditCard className="w-4 h-4" /> Pay Now
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ========================================
// MAIN COMPONENT
// ========================================
export default function Theater3D({ seats, onSeatClick, onConfirmBooking }: Theater3DProps) {
  const [cameraTarget, setCameraTarget] = useState<CameraTarget>({
    position: DEFAULT_CAMERA_POS,
    lookAt: DEFAULT_LOOK_AT,
  });
  const [isAnimating, setIsAnimating] = useState(false);
  const [viewingSeatId, setViewingSeatId] = useState<string | null>(null);
  const [selectedMovie, setSelectedMovie] = useState<Movie>(movies[0]);
  const [selectedShowtime, setSelectedShowtime] = useState<Showtime>(showtimes[3]);
  const [hoveredSeat, setHoveredSeat] = useState<Seat | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [trailerEnabled, setTrailerEnabled] = useState(true);
  const [showMiniMap, setShowMiniMap] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('default');
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [highlightedSeats, setHighlightedSeats] = useState<string[]>([]);
  const [lightsOn, setLightsOn] = useState(false);
  const [showMoviePanel, setShowMoviePanel] = useState(true);
  const [isSeatViewMode, setIsSeatViewMode] = useState(false);
  const [isOrbiting, setIsOrbiting] = useState(false);
  const [confirmation, setConfirmation] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const glRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<{ scene: THREE.Scene; camera: THREE.Camera } | null>(null);
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const { playSound } = useAudio();

  const onSeatClickRef = useRef(onSeatClick);
  onSeatClickRef.current = onSeatClick;

  const youtubeId = useMemo(() => getYouTubeId(selectedMovie.video), [selectedMovie.video]);
  const selectedSeats = useMemo(() => seats.filter(isSelectedSeat), [seats]);
  const selectedIds = useMemo(() => new Set(selectedSeats.map(s => s.id)), [selectedSeats]);
  const subtotal = useMemo(() => selectedSeats.reduce((sum, s) => sum + s.price, 0), [selectedSeats]);
  const highlightSet = useMemo(() => new Set(highlightedSeats), [highlightedSeats]);
  const { positions: seatPositions, rowNames, maxHalfWidth } = useSeatLayout(seats);

  // Move floating tooltip via DOM ref (zero React re-renders on mousemove)
  const handleContainerPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const tip = tooltipRef.current;
    const box = containerRef.current;
    if (!tip || !box) return;
    const rect = box.getBoundingClientRect();
    const rawX = e.clientX - rect.left + 16;
    const rawY = e.clientY - rect.top - 12;
    const clampedX = Math.min(rawX, rect.width - 225);
    const clampedY = Math.max(12, Math.min(rawY, rect.height - 140));
    tip.style.transform = `translate3d(${clampedX}px, ${clampedY}px, 0)`;
  }, []);

  const findBestSeats = useCallback((count = 4) => {
    const idealRow = Math.max(0, Math.floor(rowNames.length * 0.55));
    return seats
      .filter(s => !isBookedSeat(s) && !isSelectedSeat(s))
      .map(seat => {
        const p = seatPositions.get(seat.id);
        if (!p) return { id: seat.id, score: -Infinity };
        const rowDist = Math.abs(idealRow - (p[2] - 1) / ROW_DEPTH);
        const score = (15 - Math.abs(p[0])) + (12 - rowDist * 2.5)
          + (seat.type === 'vip' ? 8 : seat.type === 'premium' ? 5 : 0);
        return { id: seat.id, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, count)
      .map(s => s.id);
  }, [seats, seatPositions, rowNames.length]);

  const flyTo = useCallback((t: CameraTarget) => {
    setCameraTarget(t);
    setIsAnimating(true);
  }, []);

  const stopAnimation = useCallback(() => {
    setIsAnimating(false);
  }, []);

  const focusSeat = useCallback((seat: Seat) => {
    const pos = seatPositions.get(seat.id);
    if (!pos) return;
    flyTo(getSeatCamera(pos));
    setViewingSeatId(seat.id);
    setIsSeatViewMode(true);
  }, [seatPositions, flyTo]);

  // Clicking a seat selects/deselects it without hijacking the camera
  const handleSeatClick = useCallback((seat: Seat) => {
    onSeatClickRef.current(seat);
  }, []);

  // Double-clicking a seat (or clicking "Seat View") jumps to eye-level view
  const handleSeatDoubleClick = useCallback((seat: Seat) => {
    if (soundEnabled) playSound('click');
    focusSeat(seat);
  }, [soundEnabled, playSound, focusSeat]);

  const resetView = useCallback(() => {
    if (soundEnabled) playSound('click');
    flyTo({ position: DEFAULT_CAMERA_POS, lookAt: DEFAULT_LOOK_AT });
    setViewingSeatId(null);
    setViewMode('default');
    setIsSeatViewMode(false);
  }, [soundEnabled, playSound, flyTo]);

  const changeView = useCallback((mode: ViewMode) => {
    if (soundEnabled) playSound('click');
    setViewMode(mode);
    setIsSeatViewMode(false);
    setViewingSeatId(null);
    const views: Record<ViewMode, CameraTarget> = {
      default: { position: DEFAULT_CAMERA_POS, lookAt: DEFAULT_LOOK_AT },
      topdown: { position: new THREE.Vector3(0, 28, 10), lookAt: new THREE.Vector3(0, 0, 8) },
      front: { position: new THREE.Vector3(0, SCREEN_Y, SCREEN_Z + 9), lookAt: new THREE.Vector3(0, SCREEN_Y, SCREEN_Z) },
      side: { position: new THREE.Vector3(28, 10, 8), lookAt: new THREE.Vector3(0, 4, 6) },
    };
    flyTo(views[mode]);
  }, [soundEnabled, playSound, flyTo]);

  const showBestSeats = useCallback(() => {
    if (soundEnabled) playSound('success');
    setHighlightedSeats(findBestSeats(4));
    clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => setHighlightedSeats([]), 6000);
  }, [soundEnabled, playSound, findBestSeats]);

  // On-demand render + capture (no preserveDrawingBuffer per-frame penalty)
  const takeScreenshot = useCallback(() => {
    const gl = glRef.current;
    const sc = sceneRef.current;
    if (!gl || !sc) return;
    if (soundEnabled) playSound('success');
    gl.render(sc.scene, sc.camera);
    const link = document.createElement('a');
    link.download = `theater-view-${Date.now()}.png`;
    link.href = gl.domElement.toDataURL('image/png');
    link.click();
  }, [soundEnabled, playSound]);

  const handleConfirm = useCallback(() => {
    if (soundEnabled) playSound('success');
    onConfirmBooking?.({
      movie: selectedMovie,
      showtime: selectedShowtime,
      seats: selectedSeats,
      subtotal,
      total: subtotal + SERVICE_FEE,
    });
    setShowBookingModal(false);
    setConfirmation(
      `${selectedSeats.length} ticket${selectedSeats.length === 1 ? '' : 's'} booked for ${selectedMovie.title} · ${selectedShowtime.time}`
    );
    clearTimeout(confirmTimer.current);
    confirmTimer.current = setTimeout(() => setConfirmation(null), 5000);
  }, [soundEnabled, playSound, onConfirmBooking, selectedMovie, selectedShowtime, selectedSeats, subtotal]);

  useEffect(() => () => {
    clearTimeout(highlightTimer.current);
    clearTimeout(confirmTimer.current);
  }, []);

  // Keyboard navigation in Seat View using rowNames index (works with any row labels)
  useEffect(() => {
    if (!viewingSeatId || showBookingModal) return;
    const byKey = new Map(seats.map(s => [`${s.row}:${s.number}`, s]));
    const current = seats.find(s => s.id === viewingSeatId);
    if (!current) return;
    const currentRowIdx = rowNames.indexOf(current.row);

    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'Escape') { resetView(); return; }

      const prevRow = currentRowIdx > 0 ? rowNames[currentRowIdx - 1] : undefined;
      const nextRow = currentRowIdx >= 0 && currentRowIdx < rowNames.length - 1 ? rowNames[currentRowIdx + 1] : undefined;

      const next =
        e.key === 'ArrowLeft' ? byKey.get(`${current.row}:${current.number - 1}`) :
          e.key === 'ArrowRight' ? byKey.get(`${current.row}:${current.number + 1}`) :
            e.key === 'ArrowUp' && prevRow ? byKey.get(`${prevRow}:${current.number}`) :
              e.key === 'ArrowDown' && nextRow ? byKey.get(`${nextRow}:${current.number}`) : undefined;

      if (next) {
        e.preventDefault();
        focusSeat(next);
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewingSeatId, showBookingModal, seats, rowNames, focusSeat, resetView]);

  const viewingSeat = viewingSeatId ? seats.find(s => s.id === viewingSeatId) : null;

  const toolButtons = [
    { label: soundEnabled ? 'Mute sound' : 'Enable sound', icon: soundEnabled ? Volume2 : VolumeX, fn: () => setSoundEnabled(v => !v), on: soundEnabled },
    { label: trailerEnabled ? 'Hide screen trailer' : 'Show screen trailer', icon: trailerEnabled ? Video : VideoOff, fn: () => setTrailerEnabled(v => !v), on: trailerEnabled },
    { label: 'Save screenshot', icon: Camera, fn: takeScreenshot, on: false },
    { label: 'Toggle seat map', icon: Grid3X3, fn: () => setShowMiniMap(v => !v), on: showMiniMap },
    { label: lightsOn ? 'Dim house lights' : 'Turn house lights on', icon: lightsOn ? Sun : SunDim, fn: () => setLightsOn(v => !v), on: lightsOn },
  ];

  const viewButtons: { m: ViewMode; l: string; I: typeof Eye }[] = [
    { m: 'default', l: 'Free', I: Eye },
    { m: 'topdown', l: 'Top', I: Maximize2 },
    { m: 'front', l: 'Front', I: Film },
    { m: 'side', l: 'Side', I: Armchair },
  ];

  return (
    <div
      ref={containerRef}
      onPointerMove={handleContainerPointerMove}
      className="relative w-full h-[min(900px,88vh)] min-h-[600px] bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 rounded-2xl overflow-hidden shadow-2xl border border-slate-800/80"
    >
      {/* YOUTUBE SCREEN OVERLAY (Positioned relative to container, updated via ref) */}
      {youtubeId && trailerEnabled && (
        <div
          ref={overlayRef}
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: 0,
            height: 0,
            zIndex: 5,
            overflow: 'hidden',
            borderRadius: 4,
            backgroundColor: '#000',
            boxShadow: '0 0 40px rgba(59, 130, 246, 0.45)',
            visibility: 'hidden',
            pointerEvents: isOrbiting ? 'none' : 'auto',
            willChange: 'transform, width, height',
          }}
        >
          <iframe
            key={youtubeId}
            src={`https://www.youtube-nocookie.com/embed/${youtubeId}?autoplay=1&mute=1&controls=1&modestbranding=1&rel=0&playsinline=1&iv_load_policy=3&fs=0`}
            title="Trailer"
            loading="lazy"
            allow="autoplay; encrypted-media; picture-in-picture"
            style={{ border: 'none', width: '100%', height: '100%', display: 'block' }}
          />
        </div>
      )}

      {/* 3D CANVAS */}
      <Canvas
        shadows
        dpr={[1, 1.5]}
        camera={{ position: DEFAULT_CAMERA_POS.toArray() as Vec3, fov: 50, near: 0.1, far: 160 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        onCreated={({ gl }) => { glRef.current = gl; }}
        onPointerDown={() => { if (isAnimating) setIsAnimating(false); }}
        onWheel={() => { if (isAnimating) setIsAnimating(false); }}
        className="absolute inset-0"
      >
        <color attach="background" args={['#05050a']} />
        <ambientLight intensity={0.42} />
        <hemisphereLight args={['#6e82b8', '#14142a', 0.45]} />

        <TheaterEnvironment lightsOn={lightsOn} rowCount={rowNames.length} maxHalfWidth={maxHalfWidth} />
        <PremiumTheaterScreen movieTitle={selectedMovie.title} />
        <RowLabels rows={rowNames} maxHalfWidth={maxHalfWidth} />

        <InstancedSeats
          seats={seats}
          positions={seatPositions}
          highlightSet={highlightSet}
          soundEnabled={soundEnabled}
          playSound={playSound}
          onSeatClick={handleSeatClick}
          onSeatDoubleClick={handleSeatDoubleClick}
          onHoverChange={setHoveredSeat}
        />

        <ScreenPositionTracker overlayRef={overlayRef} enabled={!!youtubeId && trailerEnabled} />
        <CameraController
          target={cameraTarget}
          isAnimating={isAnimating}
          onDone={stopAnimation}
          controlsRef={controlsRef}
          sceneRef={sceneRef}
        />
        <OrbitControls
          ref={controlsRef}
          makeDefault
          enableDamping
          dampingFactor={0.08}
          minDistance={2}
          maxDistance={55}
          maxPolarAngle={Math.PI / 2.05}
          onStart={() => {
            setIsOrbiting(true);
            if (isAnimating) setIsAnimating(false);
          }}
          onEnd={() => setIsOrbiting(false)}
        />
      </Canvas>

      {/* FLOATING 2D SEAT TOOLTIP */}
      <FloatingSeatTooltip seat={hoveredSeat} tooltipRef={tooltipRef} />

      {/* TOP CONTROLS */}
      <div className="absolute top-0 left-0 right-0 z-20 pointer-events-none">
        <div className="bg-gradient-to-b from-black/90 via-black/60 to-transparent pt-4 pb-10 px-5">
          <div className="flex items-start justify-between gap-5">
            <div className="flex-1 max-w-[560px] pointer-events-auto">
              <button
                onClick={() => setShowMoviePanel(v => !v)}
                aria-expanded={showMoviePanel}
                className="flex items-center gap-2.5 mb-3 group"
              >
                <Film className="w-4 h-4 text-blue-400" />
                <span className="text-xs font-bold uppercase tracking-widest text-gray-300 group-hover:text-white transition-colors">
                  Movie &amp; Showtime
                </span>
                {showMoviePanel
                  ? <ChevronDown className="w-3.5 h-3.5 text-gray-500" />
                  : <ChevronRight className="w-3.5 h-3.5 text-gray-500" />}
              </button>

              {showMoviePanel && (
                <div className="space-y-2.5">
                  <div className="flex gap-2 overflow-x-auto pb-1.5">
                    {movies.map(movie => (
                      <button
                        key={movie.id}
                        onClick={() => { if (soundEnabled) playSound('click'); setSelectedMovie(movie); }}
                        className={`flex-shrink-0 flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all border shadow-lg ${
                          selectedMovie.id === movie.id
                            ? 'bg-blue-600/40 border-blue-400/60 text-white shadow-blue-500/30'
                            : 'bg-white/5 border-white/10 text-gray-400 hover:text-white hover:bg-white/10'
                        }`}
                      >
                        <Poster src={movie.image} className="w-6 h-9 object-cover rounded shadow-md" />
                        <span className="whitespace-nowrap">{movie.title}</span>
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    {showtimes.map(st => (
                      <button
                        key={st.id}
                        onClick={() => { if (soundEnabled) playSound('click'); setSelectedShowtime(st); }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border shadow-md ${
                          selectedShowtime.id === st.id
                            ? 'bg-emerald-600/40 border-emerald-400/60 text-emerald-300 shadow-emerald-500/30'
                            : 'bg-white/5 border-white/10 text-gray-500 hover:text-white hover:bg-white/10'
                        }`}
                      >
                        {st.time}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-3 bg-white/5 rounded-xl px-4 py-2 border border-white/10 shadow-lg">
                    <Poster src={selectedMovie.image} className="w-8 h-12 object-cover rounded shadow-lg" />
                    <div className="min-w-0 flex-1">
                      <p className="text-white text-sm font-bold truncate">{selectedMovie.title}</p>
                      <p className="text-gray-400 text-[10px] mt-0.5">{selectedMovie.genre} · {selectedMovie.duration}</p>
                    </div>
                    <span className="px-2 py-1 bg-amber-500/20 text-amber-400 rounded text-[10px] font-bold flex-shrink-0">
                      {selectedMovie.rating}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-col items-end gap-2 pointer-events-auto">
              <div className="flex gap-1.5">
                {toolButtons.map(({ label, icon: Icon, fn, on }) => (
                  <button
                    key={label}
                    onClick={fn}
                    aria-label={label}
                    title={label}
                    aria-pressed={on}
                    className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all border shadow-lg ${
                      on
                        ? 'bg-blue-500/30 border-blue-400/50 text-blue-300 shadow-blue-500/30'
                        : 'bg-white/5 border-white/10 text-gray-500 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                {viewButtons.map(({ m, l, I }) => (
                  <button
                    key={m}
                    onClick={() => changeView(m)}
                    className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold transition-all border flex items-center gap-1 shadow-md ${
                      viewMode === m && !isSeatViewMode
                        ? 'bg-white/15 border-white/25 text-white shadow-white/20'
                        : 'bg-white/5 border-white/10 text-gray-500 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <I className="w-3 h-3" />{l}
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                <button
                  onClick={showBestSeats}
                  className="px-3 py-1.5 rounded-lg text-[10px] font-bold bg-amber-500/25 border border-amber-500/30 text-amber-400 hover:bg-amber-500/35 flex items-center gap-1.5 shadow-lg shadow-amber-500/20"
                >
                  <Sparkles className="w-3 h-3" /> Best Seats
                </button>
                <button
                  onClick={resetView}
                  className="px-3 py-1.5 rounded-lg text-[10px] font-bold bg-white/5 border border-white/10 text-gray-400 hover:text-white hover:bg-white/10 flex items-center gap-1.5 shadow-lg"
                >
                  <RotateCcw className="w-3 h-3" /> Reset
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* SEAT-VIEW BANNER */}
      {viewingSeat && isSeatViewMode && (
        <div className="absolute top-24 left-1/2 -translate-x-1/2 z-20 pointer-events-none">
          <div className="bg-slate-900/90 backdrop-blur-xl border border-white/15 rounded-full px-4 py-1.5 text-xs text-gray-300 shadow-xl whitespace-nowrap">
            View from <span className="font-bold text-white">Row {viewingSeat.row} · Seat {viewingSeat.number}</span>
            <span className="text-gray-500"> · ← ↑ ↓ → to move · Esc to exit</span>
          </div>
        </div>
      )}

      {/* MINI MAP */}
      {showMiniMap && (
        <div className="absolute bottom-24 right-5 z-20">
          <MiniMap seats={seats} selectedIds={selectedIds} onSeatClick={handleSeatClick} />
        </div>
      )}

      {/* CONFIRMATION TOAST */}
      {confirmation && (
        <div role="status" className="absolute top-24 right-5 z-30 bg-emerald-600/90 backdrop-blur-xl text-white text-sm font-semibold px-4 py-2.5 rounded-xl shadow-2xl flex items-center gap-2">
          <Check className="w-4 h-4" /> {confirmation}
        </div>
      )}

      {/* BOTTOM BAR */}
      <div className="absolute bottom-0 left-0 right-0 z-20 pointer-events-none">
        <div className="bg-gradient-to-t from-black/95 via-black/70 to-transparent pt-10 pb-4 px-5">
          <div className="flex items-end justify-between gap-5">
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[10px] text-gray-400 pointer-events-auto">
              {([
                ['Standard', 'bg-slate-500'],
                ['Premium', 'bg-blue-500'],
                ['VIP', 'bg-purple-500'],
                ['Accessible', 'bg-teal-500'],
                ['Selected', 'bg-emerald-400'],
                ['Booked', 'bg-slate-800 border border-white/20'],
              ] as const).map(([label, cls]) => (
                <span key={label} className="flex items-center gap-1.5">
                  <span className={`w-2.5 h-2.5 rounded-sm ${cls}`} />{label}
                </span>
              ))}
            </div>

            <div className="flex items-center gap-3 pointer-events-auto">
              {selectedSeats.length > 0 ? (
                <>
                  <button
                    onClick={() => focusSeat(selectedSeats[selectedSeats.length - 1])}
                    className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-semibold flex items-center gap-1.5 transition-all"
                  >
                    <Eye className="w-3.5 h-3.5 text-blue-400" /> Seat View
                  </button>
                  <div className="text-right">
                    <p className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold">
                      {selectedSeats.length} seat{selectedSeats.length === 1 ? '' : 's'} · {selectedSeats.map(s => `${s.row}${s.number}`).join(', ')}
                    </p>
                    <p className="text-lg font-bold text-emerald-400 leading-tight">{inr.format(subtotal)}</p>
                  </div>
                  <button
                    onClick={() => setShowBookingModal(true)}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white text-sm font-bold flex items-center gap-2 shadow-lg shadow-emerald-600/30 transition-all"
                  >
                    <Ticket className="w-4 h-4" /> Book Now
                  </button>
                </>
              ) : (
                <p className="text-xs text-gray-500">Click a seat to select · Double-click for eye-level view</p>
              )}
            </div>
          </div>
        </div>
      </div>

      <BookingModal
        isOpen={showBookingModal}
        onClose={() => setShowBookingModal(false)}
        onConfirm={handleConfirm}
        selectedSeats={selectedSeats}
        movie={selectedMovie}
        showtime={selectedShowtime}
        subtotal={subtotal}
      />
    </div>
  );
}
