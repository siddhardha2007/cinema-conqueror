import React, { useState, useMemo, useEffect, useRef, useCallback, Suspense } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import { OrbitControls, Text, RoundedBox, Html } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import {
  RotateCcw, Eye, Film, Clock, Volume2, VolumeX, Camera,
  Grid3X3, Ticket, CreditCard, X, Check, Maximize2,
  ChevronDown, ChevronRight, Armchair, Sparkles, Sun, SunDim,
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

export interface BookingPayload {
  movie: Movie;
  showtime: Showtime;
  seats: Seat[];
  subtotal: number;
  total: number;
}

interface Theater3DProps {
  seats: Seat[];
  onSeatClick: (seat: Seat) => void;
  /** Optional: called when the user confirms payment in the modal. */
  onConfirmBooking?: (payload: BookingPayload) => void | Promise<void>;
  /** Optional: called when the movie or showtime changes, so the parent can load that show's seats. */
  onShowChange?: (movieId: string, showtimeId: string) => void;
  maxSeats?: number;
  serviceFee?: number;
}

interface CameraTarget {
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
}

type ViewMode = 'default' | 'topdown' | 'front' | 'side';
type Vec3 = [number, number, number];
type SoundType = 'click' | 'select' | 'hover' | 'success' | 'error';

interface Movie {
  id: string; title: string; image: string; video: string;
  description: string; duration: string; rating: string; genre: string;
}
interface Showtime { id: string; time: string; label: string }

// --- CONSTANTS ---
const SCREEN_Z = -14;
const SCREEN_Y = 6.5;
const SCREEN_WIDTH = 22;
const SCREEN_HEIGHT = 10;
const ROW_DEPTH = 1.9;
const ROW_RISE = 0.42;
const DEFAULT_SERVICE_FEE = 2.5;
const SCREEN_PX = 40; // CSS pixels per world unit for <Html transform>
const DEFAULT_CAMERA_POS = new THREE.Vector3(0, 10, 24);
const DEFAULT_LOOK_AT = new THREE.Vector3(0, 4, 0);

const SEAT_COLORS: Record<Seat['type'], { base: string; hover: string; selected: string; booked: string }> = {
  standard: { base: '#3b4a5c', hover: '#4a5d73', selected: '#10b981', booked: '#1a1a2e' },
  premium: { base: '#2563eb', hover: '#3b82f6', selected: '#10b981', booked: '#1a1a2e' },
  vip: { base: '#7c3aed', hover: '#8b5cf6', selected: '#10b981', booked: '#1a1a2e' },
  accessible: { base: '#0d9488', hover: '#14b8a6', selected: '#10b981', booked: '#1a1a2e' },
};

const TYPE_LABEL: Record<Seat['type'], string> = { standard: 'Standard', premium: 'Premium', vip: 'VIP', accessible: 'Accessible' };
const TYPE_BADGE: Record<Seat['type'], string> = { standard: 'bg-gray-500', premium: 'bg-blue-500', vip: 'bg-purple-500', accessible: 'bg-teal-500' };

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

// --- DATA ---
const movies: Movie[] = [
  { id: '1', title: 'The Dark Knight', image: 'https://image.tmdb.org/t/p/w300/qJ2tW6WMUDux911BTUgMe1YdBGm.jpg', video: 'https://www.youtube.com/watch?v=EXeTwQWrcwY', description: 'Batman faces the Joker who wants to plunge Gotham into anarchy.', duration: '2h 32m', rating: 'PG-13', genre: 'Action • Crime' },
  { id: '2', title: 'Inception', image: 'https://image.tmdb.org/t/p/w300/ljsZTbVsrQSqZgWeep2B1QiDKuh.jpg', video: 'https://www.youtube.com/watch?v=YoHD9XEInc0', description: 'A thief steals secrets through dream-sharing technology.', duration: '2h 28m', rating: 'PG-13', genre: 'Sci-Fi • Action' },
  { id: '3', title: 'Interstellar', image: 'https://image.tmdb.org/t/p/w300/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg', video: 'https://www.youtube.com/watch?v=zSWdZVtXT7E', description: "Explorers travel through a wormhole to ensure humanity's survival.", duration: '2h 49m', rating: 'PG-13', genre: 'Sci-Fi • Adventure' },
  { id: '4', title: 'Oppenheimer', image: 'https://image.tmdb.org/t/p/w300/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg', video: 'https://www.youtube.com/watch?v=uYPbbksJxIg', description: 'The story of J. Robert Oppenheimer and the atomic bomb.', duration: '3h 00m', rating: 'R', genre: 'Biography • Drama' },
];

const showtimes: Showtime[] = [
  { id: '1', time: '10:00 AM', label: 'Morning' },
  { id: '2', time: '1:30 PM', label: 'Matinee' },
  { id: '3', time: '4:00 PM', label: 'Afternoon' },
  { id: '4', time: '7:00 PM', label: 'Evening' },
  { id: '5', time: '9:30 PM', label: 'Late Night' },
];

// --- SAFE TEXT: a slow or blocked font only hides the label, not the whole scene ---
function SafeText(props: React.ComponentProps<typeof Text>) {
  return <Suspense fallback={null}><Text {...props} /></Suspense>;
}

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

/** Camera placed just behind / above the seat, looking at the screen. */
function getSeatCamera([x, y, z]: Vec3): CameraTarget {
  return {
    position: new THREE.Vector3(x, y + 1.5, z + 0.15), // eye height, at this seat
    lookAt: new THREE.Vector3(x * 0.1, SCREEN_Y, SCREEN_Z),
  };
}

/** Seat layout depends only on which seats exist, not on their status,
 *  so selecting a seat doesn't move/re-render every other seat. */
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
    const rowNames = [...byRow.keys()].sort();
    rowNames.forEach((row, rowIndex) => {
      const rowSeats = [...byRow.get(row)!].sort((a, b) => a.number - b.number);
      const mid = Math.floor(rowSeats.length / 2);
      const rowZ = rowIndex * ROW_DEPTH + 1;
      const rowY = rowIndex * ROW_RISE + 0.3;

      rowSeats.forEach((seat, i) => {
        const nx = (i - (rowSeats.length - 1) / 2) / Math.max(rowSeats.length / 2, 1);
        const curve = nx * nx * 0.4;
        const x = (i - (rowSeats.length - 1) / 2) * 1.15 + (i >= mid ? 0.7 : -0.7);
        positions.set(seat.id, [x, rowY, rowZ + curve]);
      });
    });
    return { positions, rowNames };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutKey]);
}

/** Best block of `count` adjacent free seats (same row, not split by the aisle). */
function findBestBlock(seats: Seat[], positions: Map<string, Vec3>, rowCount: number, count: number): string[] {
  const idealRow = (rowCount - 1) * 0.6; // a bit behind the middle
  const rows = new Map<string, Seat[]>();
  seats.forEach(s => { const l = rows.get(s.row) ?? []; l.push(s); rows.set(s.row, l); });

  let best: string[] = [];
  let bestScore = -Infinity;
  [...rows.keys()].sort().forEach((name, rowIndex) => {
    const row = rows.get(name)!.sort((a, b) => a.number - b.number);
    for (let i = 0; i + count <= row.length; i++) {
      const block = row.slice(i, i + count);
      const xs = block.map(s => positions.get(s.id)![0]);
      const adjacent = block.every((s, k) =>
        !isBookedSeat(s) && !isSelectedSeat(s) && (k === 0 || xs[k] - xs[k - 1] < 1.5));
      if (!adjacent) continue;
      const centre = xs.reduce((a, b) => a + b, 0) / count;
      const score = -Math.abs(centre) - 2 * Math.abs(rowIndex - idealRow);
      if (score > bestScore) { bestScore = score; best = block.map(s => s.id); }
    }
  });
  return best;
}

// --- AUDIO ---
const FREQS: Record<SoundType, number> = { click: 550, select: 750, hover: 420, success: 880, error: 220 };

const useAudio = () => {
  const ctxRef = useRef<AudioContext | null>(null);
  const lastHover = useRef(0);

  const playSound = useCallback((type: SoundType) => {
    if (typeof window === 'undefined') return;
    // throttle hover blips
    if (type === 'hover') {
      const now = performance.now();
      if (now - lastHover.current < 60) return;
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
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.12);
    } catch { /* audio unavailable */ }
  }, []);

  useEffect(() => () => { void ctxRef.current?.close(); }, []);
  return { playSound };
};

// --- CAMERA CONTROLLER ---
function CameraController({ target, isAnimating, hold, onDone, controlsRef }: {
  target: CameraTarget;
  isAnimating: boolean;
  /** Keep the camera pinned on the target after arriving (seat view). */
  hold: boolean;
  onDone: () => void;
  controlsRef: React.MutableRefObject<OrbitControlsImpl | null>;
}) {
  const camera = useThree(s => s.camera) as THREE.PerspectiveCamera;
  const gl = useThree(s => s.gl);
  const events = useThree(s => s.events);
  const look = useRef({ yaw: 0, pitch: 0 });
  const aim = useMemo(() => ({ dir: new THREE.Vector3(), angles: new THREE.Spherical(), point: new THREE.Vector3() }), []);
  const progress = useRef(0);
  const startPos = useRef(new THREE.Vector3());
  const startTarget = useRef(new THREE.Vector3());

  // A new seat starts facing the screen again.
  useEffect(() => { look.current.yaw = 0; look.current.pitch = 0; }, [target]);

  // Seat view: drag to turn your head; the camera itself stays in the seat.
  useEffect(() => {
    if (!hold) return;
    const el = (events.connected as HTMLElement | undefined) ?? gl.domElement;
    let last: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => { last = { x: e.clientX, y: e.clientY }; };
    const up = () => { last = null; };
    const move = (e: PointerEvent) => {
      if (!last || !e.buttons) return;
      const l = look.current;
      l.yaw = THREE.MathUtils.clamp(l.yaw + (e.clientX - last.x) * 0.004, -1.9, 1.9);
      l.pitch = THREE.MathUtils.clamp(l.pitch - (e.clientY - last.y) * 0.004, -0.8, 0.8);
      last = { x: e.clientX, y: e.clientY };
    };
    const oldTouch = el.style.touchAction;
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      el.style.touchAction = oldTouch;
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [hold, events.connected, gl]);

  useEffect(() => {
    if (!isAnimating) return;
    progress.current = 0;
    startPos.current.copy(camera.position);
    if (controlsRef.current) startTarget.current.copy(controlsRef.current.target);
  }, [isAnimating, target, camera, controlsRef]);

  useFrame((_, delta) => {
    // Wider lens while seated, so more of the screen and hall fits.
    const fov = hold ? 68 : 50;
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov = THREE.MathUtils.damp(camera.fov, fov, 6, delta);
      camera.updateProjectionMatrix();
    }
    if (!isAnimating) {
      // Seat view: stay in the seat until the user explicitly leaves it.
      if (hold) {
        camera.position.copy(target.position);
        controlsRef.current?.target.copy(target.lookAt);
        aim.angles.setFromVector3(aim.dir.copy(target.lookAt).sub(target.position));
        aim.angles.theta += look.current.yaw;
        aim.angles.phi = THREE.MathUtils.clamp(aim.angles.phi - look.current.pitch, 0.15, Math.PI - 0.15);
        camera.lookAt(aim.point.setFromSpherical(aim.angles).add(target.position));
      }
      return;
    }
    progress.current = Math.min(progress.current + delta * 1.5, 1);
    const t = easeInOutCubic(progress.current);
    camera.position.lerpVectors(startPos.current, target.position, t);
    const controls = controlsRef.current;
    if (controls) {
      controls.target.lerpVectors(startTarget.current, target.lookAt, t);
      controls.update();
    } else {
      camera.lookAt(target.lookAt);
    }
    if (progress.current >= 1) { progress.current = 0; onDone(); }
  });
  return null;
}

// --- PREMIUM SEAT 3D ---
interface SeatProps {
  seat: Seat;
  position: Vec3;
  onClick: (s: Seat) => void;
  onHover: (id: string | null) => void;
  isHighlighted: boolean;
  soundEnabled: boolean;
  playSound: (t: SoundType) => void;
}

function PremiumSeat3DImpl({ seat, position, onClick, onHover, isHighlighted, soundEnabled, playSound }: SeatProps) {
  const [hovered, setHovered] = useState(false);
  const groupRef = useRef<THREE.Group>(null);
  const cushionRef = useRef<THREE.Group>(null);
  const foldRef = useRef(0);
  const scaleRef = useRef(1);

  const isBooked = isBookedSeat(seat);
  const isSelected = isSelectedSeat(seat);
  const colors = SEAT_COLORS[seat.type];

  // Ease, then stop doing work once settled.
  useFrame((_, delta) => {
    const targetFold = isSelected ? 1 : 0;
    const targetScale = hovered && !isBooked ? 1.15 : 1;
    if (Math.abs(foldRef.current - targetFold) < 0.001 && Math.abs(scaleRef.current - targetScale) < 0.001) return;

    foldRef.current = THREE.MathUtils.damp(foldRef.current, targetFold, 8, delta);
    scaleRef.current = THREE.MathUtils.damp(scaleRef.current, targetScale, 12, delta);
    groupRef.current?.scale.setScalar(scaleRef.current);
    if (cushionRef.current) {
      cushionRef.current.position.set(0, -foldRef.current * 0.08, -foldRef.current * 0.05);
      cushionRef.current.rotation.x = foldRef.current * 0.35;
    }
  });

  // Don't leave a stuck cursor if the seat unmounts while hovered.
  const hoveredRef = useRef(false);
  hoveredRef.current = hovered;
  useEffect(() => () => { if (hoveredRef.current) document.body.style.cursor = 'auto'; }, []);

  const color = isBooked ? colors.booked : isSelected ? colors.selected :
    isHighlighted ? '#fbbf24' : hovered ? colors.hover : colors.base;
  const emissiveIntensity = isSelected ? 0.8 : isHighlighted ? 0.6 : hovered && !isBooked ? 0.4 : 0.15;
  const glowColor = isSelected ? '#10b981' : '#fbbf24';

  const handleClick = useCallback((e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 4) return; // that was an orbit drag, not a click
    if (isBooked) { if (soundEnabled) playSound('error'); return; }
    onClick(seat);
  }, [isBooked, soundEnabled, playSound, onClick, seat]);

  const handlePointerEnter = useCallback((e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    setHovered(true);
    if (soundEnabled && !isBooked) playSound('hover');
    document.body.style.cursor = isBooked ? 'not-allowed' : 'pointer';
    onHover(seat.id);
  }, [soundEnabled, isBooked, playSound, onHover, seat.id]);

  const handlePointerLeave = useCallback(() => {
    setHovered(false);
    document.body.style.cursor = 'auto';
    onHover(null);
  }, [onHover]);

  return (
    <group ref={groupRef} position={position}
      onClick={handleClick} onPointerEnter={handlePointerEnter} onPointerLeave={handlePointerLeave}>
      {/* Glow disc instead of a per-seat pointLight: adding/removing lights forces
          every material to recompile and causes a visible hitch. */}
      {(isSelected || isHighlighted) && (
        <mesh position={[0, -0.09, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[1.1, 24]} />
          <meshBasicMaterial color={glowColor} transparent opacity={0.28} depthWrite={false} />
        </mesh>
      )}
      <mesh position={[0, -0.05, 0]} castShadow>
        <cylinderGeometry args={[0.55, 0.6, 0.1, 12]} />
        <meshStandardMaterial color="#1a1a2e" roughness={0.3} metalness={0.8} />
      </mesh>
      <group ref={cushionRef}>
        <RoundedBox args={[0.95, 0.25, 0.8]} radius={0.08} smoothness={4} position={[0, 0.1, 0]} castShadow receiveShadow>
          <meshStandardMaterial color={color} roughness={0.7} metalness={0.1} emissive={color} emissiveIntensity={emissiveIntensity} />
        </RoundedBox>
        <mesh position={[0, 0.23, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.25, 0.35, 16]} />
          <meshStandardMaterial color="#000" roughness={0.9} transparent opacity={0.3} />
        </mesh>
      </group>
      <RoundedBox args={[0.95, 0.85, 0.15]} radius={0.08} smoothness={4} position={[0, 0.55, 0.38]} castShadow receiveShadow>
        <meshStandardMaterial color={color} roughness={0.7} metalness={0.1} emissive={color} emissiveIntensity={emissiveIntensity * 0.8} />
      </RoundedBox>
      {seat.type === 'vip' && (
        <RoundedBox args={[0.7, 0.2, 0.12]} radius={0.06} smoothness={3} position={[0, 1.05, 0.35]} castShadow>
          <meshStandardMaterial color={color} roughness={0.6} metalness={0.2} emissive={color} emissiveIntensity={emissiveIntensity * 0.5} />
        </RoundedBox>
      )}
      {[-1, 1].map(side => (
        <group key={side} position={[side * 0.55, 0.3, 0.05]}>
          <mesh castShadow>
            <boxGeometry args={[0.08, 0.18, 0.65]} />
            <meshStandardMaterial color="#2a2a3e" roughness={0.2} metalness={0.9} />
          </mesh>
          <RoundedBox args={[0.1, 0.06, 0.5]} radius={0.02} smoothness={2} position={[0, 0.07, 0]}>
            <meshStandardMaterial color={color} roughness={0.5} metalness={0.1} />
          </RoundedBox>
        </group>
      ))}
      {(seat.type === 'premium' || seat.type === 'vip') && (
        <mesh position={[0.65, 0.15, -0.3]}>
          <cylinderGeometry args={[0.08, 0.06, 0.12, 12]} />
          <meshStandardMaterial color="#1a1a2e" roughness={0.3} metalness={0.7} />
        </mesh>
      )}
      <SafeText position={[0, 0.24, -0.05]} fontSize={0.16} color={isBooked ? '#555' : '#fff'}
        anchorX="center" anchorY="middle" rotation={[-Math.PI / 2, 0, 0]}>
        {seat.number}
      </SafeText>
      {seat.type === 'vip' && (
        <mesh position={[0, 1.15, 0.35]}>
          <octahedronGeometry args={[0.1, 0]} />
          <meshStandardMaterial color="#fbbf24" emissive="#fbbf24" emissiveIntensity={1.5} metalness={1} roughness={0.1} />
        </mesh>
      )}
      {seat.type === 'premium' && (
        <mesh position={[0, 1.0, 0.35]}>
          <sphereGeometry args={[0.06, 12, 12]} />
          <meshStandardMaterial color="#60a5fa" emissive="#60a5fa" emissiveIntensity={1.2} metalness={0.8} roughness={0.2} />
        </mesh>
      )}
      {seat.type === 'accessible' && (
        <mesh position={[0, 1.0, 0.35]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.08, 0.02, 8, 12]} />
          <meshStandardMaterial color="#34d399" emissive="#34d399" emissiveIntensity={1} metalness={0.8} roughness={0.2} />
        </mesh>
      )}
    </group>
  );
}

// Only re-render a seat when something about *that* seat changes.
const PremiumSeat3D = React.memo(PremiumSeat3DImpl, (a, b) =>
  a.seat.id === b.seat.id &&
  a.seat.status === b.seat.status &&
  a.seat.isBooked === b.seat.isBooked &&
  a.seat.isSelected === b.seat.isSelected &&
  a.seat.type === b.seat.type &&
  a.seat.price === b.seat.price &&
  a.seat.number === b.seat.number &&
  a.seat.row === b.seat.row &&
  a.position === b.position &&
  a.isHighlighted === b.isHighlighted &&
  a.soundEnabled === b.soundEnabled &&
  a.onClick === b.onClick &&
  a.onHover === b.onHover &&
  a.playSound === b.playSound
);

// --- PREMIUM THEATER SCREEN ---
function PremiumTheaterScreen({ movieTitle }: { movieTitle: string }) {
  const screenRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    const mat = screenRef.current?.material as THREE.MeshStandardMaterial | undefined;
    if (mat) mat.emissiveIntensity = (Math.sin(state.clock.elapsedTime * 0.5) * 0.15 + 0.85) * 0.3;
  });

  return (
    <group position={[0, SCREEN_Y, SCREEN_Z]}>
      <mesh position={[0, 0, -1.2]} receiveShadow>
        <boxGeometry args={[42, 20, 0.5]} />
        <meshStandardMaterial color="#0a0a15" roughness={0.9} />
      </mesh>
      {[-1, 1].map(side => (
        <group key={side} position={[side * (SCREEN_WIDTH / 2 + 2), 0, -0.8]}>
          <mesh castShadow>
            <boxGeometry args={[3, SCREEN_HEIGHT + 4, 0.3]} />
            <meshStandardMaterial color="#1a1a2e" roughness={0.6} metalness={0.4} />
          </mesh>
          <mesh position={[0, 0, 0.2]}>
            <boxGeometry args={[0.1, SCREEN_HEIGHT + 4, 0.05]} />
            <meshStandardMaterial color="#3b82f6" emissive="#3b82f6" emissiveIntensity={2} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 0, -0.15]} castShadow>
        <boxGeometry args={[SCREEN_WIDTH + 2, SCREEN_HEIGHT + 1.5, 0.2]} />
        <meshStandardMaterial color="#0f0f1e" roughness={0.4} metalness={0.6} />
      </mesh>
      <mesh position={[0, 0, -0.08]}>
        <boxGeometry args={[SCREEN_WIDTH + 1.2, SCREEN_HEIGHT + 0.8, 0.15]} />
        <meshStandardMaterial color="#1a1a35" roughness={0.3} metalness={0.7} />
      </mesh>
      <mesh ref={screenRef} position={[0, 0, 0.02]}>
        <planeGeometry args={[SCREEN_WIDTH, SCREEN_HEIGHT]} />
        <meshStandardMaterial color="#0a0a12" roughness={0.2} metalness={0.3} emissive="#1a1a3e" emissiveIntensity={0.2} />
      </mesh>

      {/* No castShadow on point lights: each one costs 6 extra render passes. */}
      <pointLight position={[0, 0, 5]} intensity={4} distance={40} color="#5577dd" />
      <pointLight position={[-8, 2, 3]} intensity={2} distance={20} color="#5577dd" />
      <pointLight position={[8, 2, 3]} intensity={2} distance={20} color="#5577dd" />

      {[-1, 1].map(side => (
        <group key={side} position={[side * (SCREEN_WIDTH / 2 + 3), 0, 0.5]}>
          {Array.from({ length: 6 }, (_, i) => (
            <mesh key={i} position={[side * (i * 0.5), 0, Math.sin(i * 0.7) * 0.2]} castShadow receiveShadow>
              <boxGeometry args={[0.4, SCREEN_HEIGHT + 4, 0.15]} />
              <meshStandardMaterial color={i % 2 === 0 ? '#8b1a1a' : '#a52828'} roughness={0.95} />
            </mesh>
          ))}
        </group>
      ))}
      <mesh position={[0, SCREEN_HEIGHT / 2 + 2.5, 0.8]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.12, 0.12, SCREEN_WIDTH + 12, 12]} />
        <meshStandardMaterial color="#8b7355" roughness={0.2} metalness={0.9} />
      </mesh>
      {[-1, 1].map(side => (
        <mesh key={side} position={[side * (SCREEN_WIDTH / 2 + 6.5), SCREEN_HEIGHT / 2 + 2.5, 0.8]} castShadow>
          <sphereGeometry args={[0.25, 12, 12]} />
          <meshStandardMaterial color="#d4af37" roughness={0.2} metalness={0.9} emissive="#d4af37" emissiveIntensity={0.3} />
        </mesh>
      ))}
      <mesh position={[0, SCREEN_HEIGHT / 2 + 2, 0.5]} castShadow>
        <boxGeometry args={[SCREEN_WIDTH + 10, 2.2, 0.8]} />
        <meshStandardMaterial color="#7a1a1a" roughness={0.9} />
      </mesh>
      <group position={[0, -SCREEN_HEIGHT / 2 - 1.5, 0.3]}>
        <SafeText fontSize={0.6} color="#6b8cce" anchorX="center" letterSpacing={0.15}>NOW SHOWING</SafeText>
        <SafeText position={[0, -0.8, 0]} fontSize={0.45} color="#9ab0d9" anchorX="center" letterSpacing={0.08} maxWidth={SCREEN_WIDTH - 2}>
          {movieTitle.toUpperCase()}
        </SafeText>
      </group>
      <spotLight position={[0, SCREEN_HEIGHT / 2 + 3, 2]} angle={0.8} penumbra={0.5} intensity={2} distance={25} color="#8899cc" />
    </group>
  );
}

// --- WALL SCONCES (emissive only; no per-sconce lights) ---
const SCONCES = (() => {
  const p: { pos: Vec3; rot: Vec3 }[] = [];
  for (let i = 0; i < 4; i++) {
    p.push({ pos: [-17, 6, -4 + i * 8], rot: [0, Math.PI / 2, 0] });
    p.push({ pos: [17, 6, -4 + i * 8], rot: [0, -Math.PI / 2, 0] });
  }
  return p;
})();

function WallSconces() {
  return (
    <group>
      {SCONCES.map((s, i) => (
        <group key={i} position={s.pos} rotation={s.rot}>
          <mesh>
            <cylinderGeometry args={[0.2, 0.25, 0.08, 6]} />
            <meshStandardMaterial color="#c4982a" roughness={0.2} metalness={0.9} />
          </mesh>
          <mesh position={[0, 0, 0.2]}>
            <sphereGeometry args={[0.12, 12, 12]} />
            <meshStandardMaterial color="#fff5e0" transparent opacity={0.8} emissive="#ffe8b0" emissiveIntensity={1.2} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

// --- THEATER ENVIRONMENT ---
const CEILING_LIGHT_POS: Vec3[] = [
  [-10, 13.7, 0], [10, 13.7, 0], [-10, 13.7, 8], [10, 13.7, 8], [-10, 13.7, 16], [10, 13.7, 16],
];

const TheaterEnvironment = React.memo(function TheaterEnvironment({ lightsOn, rowCount }: { lightsOn: boolean; rowCount: number }) {
  const { scene } = useThree();
  const ceilingLights = useRef<(THREE.PointLight | null)[]>([]);

  useEffect(() => {
    scene.fog = new THREE.FogExp2('#05050a', 0.008);
    return () => { scene.fog = null; };
  }, [scene]);

  useFrame((_, delta) => {
    const target = lightsOn ? 14 : 3;
    for (const l of ceilingLights.current) {
      if (l && Math.abs(l.intensity - target) > 0.01) {
        l.intensity = THREE.MathUtils.damp(l.intensity, target, 4, delta);
      }
    }
  });

  const steps = useMemo(
    () => Array.from({ length: Math.max(rowCount, 1) }, (_, i) => ({ z: i * ROW_DEPTH + 1, y: i * ROW_RISE, index: i })),
    [rowCount]
  );

  // Generated once. (Previously Math.random() ran in render, so stars jumped on every re-render.)
  const stars = useMemo<Vec3[]>(
    () => Array.from({ length: 40 }, () => [(Math.random() - 0.5) * 32, 13.5, (Math.random() - 0.5) * 35 + 5]),
    []
  );

  return (
    <group>
      <mesh position={[0, -0.01, 2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[50, 60]} />
        <meshStandardMaterial color="#14142a" roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.008, 8]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[2.4, 24]} />
        <meshStandardMaterial color="#2a0e0e" roughness={0.98} />
      </mesh>
      <mesh position={[-19, 7, 2]} rotation={[0, Math.PI / 2, 0]} receiveShadow>
        <planeGeometry args={[52, 16]} />
        <meshStandardMaterial color="#0f0f22" roughness={0.9} />
      </mesh>
      <mesh position={[19, 7, 2]} rotation={[0, -Math.PI / 2, 0]} receiveShadow>
        <planeGeometry args={[52, 16]} />
        <meshStandardMaterial color="#0f0f22" roughness={0.9} />
      </mesh>
      <mesh position={[0, 7, 25]} rotation={[0, Math.PI, 0]} receiveShadow>
        <planeGeometry args={[40, 16]} />
        <meshStandardMaterial color="#0a0a1a" roughness={0.95} />
      </mesh>
      <mesh position={[0, 14, 5]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[40, 44]} />
        <meshStandardMaterial color="#08081a" roughness={0.95} />
      </mesh>

      <WallSconces />

      {/* Steps: emissive strip replaces the per-step pointLight */}
      {steps.map(step => (
        <group key={step.index}>
          <mesh position={[0, step.y, step.z]} receiveShadow>
            <boxGeometry args={[34, 0.5, ROW_DEPTH]} />
            <meshStandardMaterial color="#1a1a32" roughness={0.7} />
          </mesh>
          <mesh position={[0, step.y + 0.25, step.z + 0.94]}>
            <boxGeometry args={[34, 0.5, 0.04]} />
            <meshStandardMaterial color="#12122a" roughness={0.8} />
          </mesh>
          <mesh position={[0, step.y + 0.26, step.z + 0.93]}>
            <boxGeometry args={[30, 0.03, 0.03]} />
            <meshBasicMaterial color="#3a5a9a" />
          </mesh>
        </group>
      ))}

      {([[-17, 6.5, 22], [17, 6.5, 22]] as Vec3[]).map((pos, i) => (
        <group key={i} position={pos} rotation={[0, i === 0 ? Math.PI / 2 : -Math.PI / 2, 0]}>
          <RoundedBox args={[1.8, 0.55, 0.08]} radius={0.05} smoothness={3}>
            <meshStandardMaterial color="#059669" emissive="#059669" emissiveIntensity={1.8} />
          </RoundedBox>
          <SafeText position={[0, 0, 0.05]} fontSize={0.25} color="#fff" anchorX="center">EXIT</SafeText>
        </group>
      ))}

      <group>
        {CEILING_LIGHT_POS.map((pos, i) => (
          <group key={i} position={pos}>
            <mesh>
              <cylinderGeometry args={[0.4, 0.5, 0.15, 12]} />
              <meshStandardMaterial color="#1a1a2e" roughness={0.4} metalness={0.6} />
            </mesh>
            <mesh position={[0, -0.05, 0]}>
              <cylinderGeometry args={[0.38, 0.38, 0.05, 12]} />
              <meshStandardMaterial color="#ffffff" transparent opacity={0.3} emissive="#ffe8c8" emissiveIntensity={0.5} />
            </mesh>
            <pointLight ref={el => { ceilingLights.current[i] = el; }} intensity={0.15} distance={14} color="#ffe8c8" />
          </group>
        ))}
      </group>

      {/* Projector booth */}
      <group position={[0, 12, 23]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[4.5, 3, 4]} />
          <meshStandardMaterial color="#0f0f22" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0.3, -2.05]}>
          <planeGeometry args={[3, 1.5]} />
          <meshStandardMaterial color="#1a1a3e" transparent opacity={0.6} />
        </mesh>
        <group position={[0, -0.2, -1.5]}>
          <mesh castShadow rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.25, 0.25, 0.8, 12]} />
            <meshStandardMaterial color="#2a2a3e" roughness={0.2} metalness={0.8} />
          </mesh>
          <mesh position={[0, 0, -0.45]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.18, 0.15, 0.1, 12]} />
            <meshStandardMaterial color="#88aacc" transparent opacity={0.8} emissive="#88aacc" emissiveIntensity={0.5} />
          </mesh>
          {/* The only shadow-casting light in the scene */}
          <spotLight position={[0, 0, -0.5]} angle={0.25} penumbra={0.4} intensity={3} distance={45} color="#d4ddff" castShadow />
        </group>
      </group>

      {([[-18, SCREEN_Y - 2, SCREEN_Z + 2], [18, SCREEN_Y - 2, SCREEN_Z + 2], [-18, SCREEN_Y + 2, SCREEN_Z + 2], [18, SCREEN_Y + 2, SCREEN_Z + 2]] as Vec3[]).map((pos, i) => (
        <RoundedBox key={i} args={[0.6, 2, 0.8]} radius={0.08} smoothness={3} position={pos} castShadow>
          <meshStandardMaterial color="#0a0a1a" roughness={0.7} />
        </RoundedBox>
      ))}

      {stars.map((pos, i) => (
        <mesh key={i} position={pos}>
          <sphereGeometry args={[0.02, 6, 6]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
      ))}
    </group>
  );
});

// --- ROW LABELS ---
function RowLabels({ rows }: { rows: string[] }) {
  return (
    <group>
      {rows.map((row, i) => {
        const z = i * ROW_DEPTH + 1;
        const y = i * ROW_RISE + 0.6;
        return [-16, 16].map(x => (
          <group key={`${row}${x}`} position={[x, y, z]}>
            <RoundedBox args={[0.6, 0.6, 0.1]} radius={0.05} smoothness={2}>
              <meshStandardMaterial color="#1a1a3e" roughness={0.5} emissive="#3a5a9a" emissiveIntensity={0.2} />
            </RoundedBox>
            <SafeText position={[0, 0, 0.06]} fontSize={0.4} color="#60a5fa" anchorX="center" anchorY="middle">{row}</SafeText>
          </group>
        ));
      })}
    </group>
  );
}

// --- SEAT TOOLTIP ---
function SeatTooltip({ seat, position }: { seat: Seat; position: Vec3 }) {
  const isBooked = isBookedSeat(seat);
  const isSelected = isSelectedSeat(seat);

  return (
    <Html position={[position[0], position[1] + 1.8, position[2]]} center zIndexRange={[30, 11]}
      style={{ pointerEvents: 'none' }}>
      <div className="bg-slate-900/95 backdrop-blur-xl text-white px-5 py-3.5 rounded-xl shadow-2xl border border-white/20 min-w-[200px] pointer-events-none select-none">
        <div className="flex items-center justify-between mb-2">
          <span className="font-bold text-base">Row {seat.row} · Seat {seat.number}</span>
          <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${TYPE_BADGE[seat.type]} text-white shadow-lg`}>
            {TYPE_LABEL[seat.type]}
          </span>
        </div>
        <div className="flex justify-between text-sm mb-1">
          <span className="text-gray-400">Price</span>
          <span className="font-bold text-emerald-400 text-base">{inr.format(seat.price)}</span>
        </div>
        <div className="flex justify-between text-sm">
          <span className="text-gray-400">Status</span>
          <span className={`font-semibold ${isBooked ? 'text-red-400' : isSelected ? 'text-emerald-400' : 'text-sky-400'}`}>
            {isBooked ? '✕ Booked' : isSelected ? '✓ Selected' : '● Available'}
          </span>
        </div>
        {!isBooked && (
          <p className="mt-2 pt-2 border-t border-white/10 text-center text-xs text-gray-400">
            Click to {isSelected ? 'deselect' : 'select'}
          </p>
        )}
      </div>
    </Html>
  );
}

// --- TRAILER: mapped onto the screen in 3D, so perspective is right and seats can cover it ---
function Trailer({ videoId, frameRef }: { videoId: string; frameRef: React.RefObject<HTMLIFrameElement> }) {
  return (
    <Html transform occlude="blending" pointerEvents="none" position={[0, SCREEN_Y, SCREEN_Z + 0.06]} zIndexRange={[10, 0]}>
      <div style={{ width: SCREEN_WIDTH * SCREEN_PX, height: SCREEN_HEIGHT * SCREEN_PX, background: '#000' }}>
        <iframe
          ref={frameRef}
          key={videoId}
          src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&mute=1&loop=1&playlist=${videoId}&controls=0&rel=0&playsinline=1&enablejsapi=1`}
          title="Trailer"
          allow="autoplay; encrypted-media"
          style={{ border: 'none', width: '100%', height: '100%', display: 'block', pointerEvents: 'none' }}
        />
      </div>
    </Html>
  );
}

// --- POSTER (placeholder instead of collapsing layout when the image fails) ---
function PosterImage({ src, className }: { src: string; className: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className={`${className} bg-slate-800 border border-white/10 flex items-center justify-center`}>
        <Film className="w-1/2 h-1/2 text-slate-500" />
      </div>
    );
  }
  return <img src={src} alt="" className={className} loading="lazy" onError={() => setFailed(true)} />;
}

const Poster = (p: { src: string; className: string }) => <PosterImage key={p.src} {...p} />;

// --- MINIMAP ---
function MiniMap({ seats, selectedIds, onSeatClick }: { seats: Seat[]; selectedIds: Set<string>; onSeatClick: (s: Seat) => void }) {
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
    <div className="bg-slate-900/95 backdrop-blur-xl p-4 rounded-xl border border-white/20 shadow-2xl">
      <div className="w-full h-1.5 bg-gradient-to-r from-transparent via-blue-500 to-transparent rounded-full mb-3 shadow-lg shadow-blue-500/50" />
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
                    className={`w-3.5 h-3.5 rounded-sm transition-transform hover:scale-150 ${dotColor(seat)} ${booked ? 'cursor-not-allowed opacity-40' : 'cursor-pointer hover:z-10'}`}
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
function BookingModal({ isOpen, onClose, onConfirm, selectedSeats, movie, showtime, subtotal, serviceFee, isPaying, error }: {
  isOpen: boolean; onClose: () => void; onConfirm: () => void; selectedSeats: Seat[];
  movie: Movie; showtime: Showtime; subtotal: number; serviceFee: number; isPaying: boolean; error: string | null;
}) {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 bg-black/90 backdrop-blur-md flex items-center justify-center z-[60] p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Confirm booking"
        className="bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950 border border-white/20 rounded-2xl p-6 max-w-md w-full shadow-2xl"
        onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-xl font-bold text-white flex items-center gap-2">
            <Ticket className="w-5 h-5 text-emerald-400" /> Confirm Booking
          </h3>
          <button onClick={onClose} aria-label="Close" className="text-gray-500 hover:text-white p-1.5 hover:bg-white/10 rounded-lg transition-colors">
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
                <span key={s.id} className={`px-3 py-1.5 rounded-lg text-xs font-bold border
                  ${s.type === 'vip' ? 'bg-purple-500/20 text-purple-300 border-purple-500/30' :
                    s.type === 'premium' ? 'bg-blue-500/20 text-blue-300 border-blue-500/30' :
                      'bg-white/5 text-gray-300 border-white/10'}`}>
                  {s.row}{s.number} <span className="text-gray-400 ml-1">{inr.format(s.price)}</span>
                </span>
              ))}
            </div>
          </div>
          <div className="border-t border-white/10 pt-3 space-y-2">
            <div className="flex justify-between text-sm text-gray-400"><span>{selectedSeats.length}× Tickets</span><span>{inr.format(subtotal)}</span></div>
            <div className="flex justify-between text-sm text-gray-500"><span>Service fee</span><span>{inr.format(serviceFee)}</span></div>
            <div className="flex justify-between text-base font-bold text-white pt-2 border-t border-white/10">
              <span>Total</span><span className="text-emerald-400 text-lg">{inr.format(subtotal + serviceFee)}</span>
            </div>
          </div>
          {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
          <div className="flex gap-3 mt-2">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-white/10 text-gray-400 hover:text-white hover:bg-white/5 text-sm font-semibold transition-all">Cancel</button>
            <button onClick={onConfirm} disabled={isPaying || selectedSeats.length === 0} className="disabled:opacity-50 disabled:cursor-not-allowed flex-1 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/30 transition-all">
              <CreditCard className="w-4 h-4" /> {isPaying ? 'Processing…' : 'Pay Now'}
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
export default function Theater3D({
  seats, onSeatClick, onConfirmBooking, onShowChange, maxSeats = 8, serviceFee = DEFAULT_SERVICE_FEE,
}: Theater3DProps) {
  const [cameraTarget, setCameraTarget] = useState<CameraTarget>({ position: DEFAULT_CAMERA_POS, lookAt: DEFAULT_LOOK_AT });
  const [isAnimating, setIsAnimating] = useState(false);
  const [viewingSeatId, setViewingSeatId] = useState<string | null>(null);
  const [selectedMovie, setSelectedMovie] = useState<Movie>(movies[0]);
  const [selectedShowtime, setSelectedShowtime] = useState<Showtime>(showtimes[3]);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [showMiniMap, setShowMiniMap] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('default');
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [highlightedSeats, setHighlightedSeats] = useState<string[]>([]);
  const [lightsOn, setLightsOn] = useState(false);
  const [trailerMuted, setTrailerMuted] = useState(true);
  const [isPaying, setIsPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showMoviePanel, setShowMoviePanel] = useState(true);
  const [isSeatViewMode, setIsSeatViewMode] = useState(false);

  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const rootRef = useRef<{ gl: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.Camera } | null>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const payingRef = useRef(false);
  const highlightTimer = useRef<number>();
  const noticeTimer = useRef<number>();
  const { playSound } = useAudio();

  // Always call the latest parent callback without changing handler identity,
  // so React.memo on seats keeps working.
  const onSeatClickRef = useRef(onSeatClick);
  onSeatClickRef.current = onSeatClick;

  const youtubeId = useMemo(() => getYouTubeId(selectedMovie.video), [selectedMovie.video]);
  const selectedSeats = useMemo(() => seats.filter(s => isSelectedSeat(s) && !isBookedSeat(s)), [seats]);
  const selectedIds = useMemo(() => new Set(selectedSeats.map(s => s.id)), [selectedSeats]);
  const subtotal = useMemo(() => selectedSeats.reduce((sum, s) => sum + s.price, 0), [selectedSeats]);
  const highlightSet = useMemo(() => new Set(highlightedSeats), [highlightedSeats]);
  const { positions: seatPositions, rowNames } = useSeatLayout(seats);

  const showNotice = useCallback((text: string) => {
    setNotice(text);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 5000);
  }, []);

  const flyTo = useCallback((t: CameraTarget) => {
    setCameraTarget(t);
    setIsAnimating(true);
  }, []);

  const focusSeat = useCallback((seat: Seat) => {
    const pos = seatPositions.get(seat.id);
    if (!pos) return;
    flyTo(getSeatCamera(pos));
    setViewingSeatId(seat.id);
    setIsSeatViewMode(true);
  }, [seatPositions, flyTo]);

  const selectedCountRef = useRef(0);
  selectedCountRef.current = selectedSeats.length;

  const handleSeatClick = useCallback((seat: Seat) => {
    if (isBookedSeat(seat)) return;
    const selecting = !isSelectedSeat(seat);
    if (selecting && selectedCountRef.current >= maxSeats) {
      if (soundEnabled) playSound('error');
      showNotice(`You can select up to ${maxSeats} seats`);
      return;
    }
    if (soundEnabled) playSound(selecting ? 'select' : 'click');
    onSeatClickRef.current(seat);
    setHoveredId(null);
    if (selecting) focusSeat(seat); // deselecting shouldn't move the camera
  }, [soundEnabled, playSound, focusSeat, maxSeats, showNotice]);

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
      front: { position: new THREE.Vector3(0, SCREEN_Y, SCREEN_Z + 16), lookAt: new THREE.Vector3(0, SCREEN_Y, SCREEN_Z) },
      side: { position: new THREE.Vector3(28, 10, 8), lookAt: new THREE.Vector3(0, 4, 6) },
    };
    flyTo(views[mode]);
  }, [soundEnabled, playSound, flyTo]);

  const showBestSeats = useCallback(() => {
    // Try a group of 4, then fall back to smaller groups.
    let ids: string[] = [];
    for (let n = 4; n > 0 && !ids.length; n--) ids = findBestBlock(seats, seatPositions, rowNames.length, n);
    if (soundEnabled) playSound(ids.length ? 'success' : 'error');
    if (!ids.length) { showNotice('No seats available'); return; }
    setHighlightedSeats(ids);
    const names = ids.map(id => seats.find(s => s.id === id)!).map(s => `${s.row}${s.number}`);
    showNotice(`Best available: ${names.join(', ')}`);
    window.clearTimeout(highlightTimer.current);
    highlightTimer.current = window.setTimeout(() => setHighlightedSeats([]), 6000);
  }, [seats, seatPositions, rowNames.length, soundEnabled, playSound, showNotice]);

  const takeScreenshot = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const { gl, scene, camera } = root;
    gl.render(scene, camera); // draw now, so preserveDrawingBuffer isn't needed
    if (soundEnabled) playSound('success');
    const link = document.createElement('a');
    link.download = `theater-view-${Date.now()}.png`;
    link.href = gl.domElement.toDataURL('image/png');
    link.click();
  }, [soundEnabled, playSound]);

  const handleConfirm = useCallback(async () => {
    if (payingRef.current || !selectedSeats.length) return; // blocks double submits
    payingRef.current = true;
    setIsPaying(true);
    setPayError(null);
    try {
      if (!onConfirmBooking) throw new Error('Booking is not connected yet.');
      await onConfirmBooking({
        movie: selectedMovie, showtime: selectedShowtime, seats: selectedSeats,
        subtotal, total: subtotal + serviceFee,
      });
      if (soundEnabled) playSound('success');
      setShowBookingModal(false);
      showNotice(`${selectedSeats.length} ticket${selectedSeats.length === 1 ? '' : 's'} booked for ${selectedMovie.title} · ${selectedShowtime.time}`);
    } catch (e) {
      if (soundEnabled) playSound('error');
      setPayError(e instanceof Error ? e.message : 'Booking failed. Please try again.');
    } finally {
      payingRef.current = false;
      setIsPaying(false);
    }
  }, [soundEnabled, playSound, onConfirmBooking, selectedMovie, selectedShowtime, selectedSeats, subtotal, serviceFee, showNotice]);

  const changeShow = (movie: Movie, showtime: Showtime) => {
    if (soundEnabled) playSound('click');
    if (movie.id !== selectedMovie.id) setTrailerMuted(true);
    setSelectedMovie(movie);
    setSelectedShowtime(showtime);
    onShowChange?.(movie.id, showtime.id);
  };

  const toggleTrailerSound = () => {
    frameRef.current?.contentWindow?.postMessage(
      JSON.stringify({ event: 'command', func: trailerMuted ? 'unMute' : 'mute', args: [] }),
      'https://www.youtube-nocookie.com');
    setTrailerMuted(m => !m);
  };

  // Clean up timers
  useEffect(() => () => {
    window.clearTimeout(highlightTimer.current);
    window.clearTimeout(noticeTimer.current);
    document.body.style.cursor = 'auto';
  }, []);

  // Keyboard: arrows move between seats, Esc exits seat view.
  useEffect(() => {
    if (!viewingSeatId || showBookingModal) return;
    const byKey = new Map(seats.map(s => [`${s.row}${s.number}`, s]));
    const current = seats.find(s => s.id === viewingSeatId);
    if (!current) return;

    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') { resetView(); return; }

      const prevRow = String.fromCharCode(current.row.charCodeAt(0) - 1);
      const nextRow = String.fromCharCode(current.row.charCodeAt(0) + 1);
      const next =
        e.key === 'ArrowLeft' ? byKey.get(`${current.row}${current.number - 1}`) :
          e.key === 'ArrowRight' ? byKey.get(`${current.row}${current.number + 1}`) :
            e.key === 'ArrowUp' ? byKey.get(`${prevRow}${current.number}`) :
              e.key === 'ArrowDown' ? byKey.get(`${nextRow}${current.number}`) : undefined;
      if (next) { e.preventDefault(); focusSeat(next); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewingSeatId, showBookingModal, seats, focusSeat, resetView]);

  const hoveredSeat = hoveredId ? seats.find(s => s.id === hoveredId) : undefined;
  const hoveredPos = hoveredId ? seatPositions.get(hoveredId) : undefined;
  const viewingSeat = viewingSeatId ? seats.find(s => s.id === viewingSeatId) : null;

  const toolButtons = [
    { label: soundEnabled ? 'Mute sound' : 'Enable sound', icon: soundEnabled ? Volume2 : VolumeX, fn: () => setSoundEnabled(v => !v), on: soundEnabled },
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
    <div className="relative w-full h-[100dvh] min-h-[560px] max-h-[900px] bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 rounded-2xl overflow-hidden shadow-2xl border border-slate-800/80">
      {/* 3D CANVAS */}
      <Canvas
        shadows
        dpr={[1, 1.75]}
        camera={{ position: DEFAULT_CAMERA_POS.toArray() as Vec3, fov: 50, near: 0.1, far: 200 }}
        gl={{ antialias: true }}
        onCreated={({ gl, scene, camera }) => { rootRef.current = { gl, scene, camera }; }}
        className="absolute inset-0"
      >
        <color attach="background" args={['#05050a']} />
        <ambientLight intensity={0.9} />
        <hemisphereLight args={['#99aadd', '#2a2a4a', 1]} />

        <TheaterEnvironment lightsOn={lightsOn} rowCount={rowNames.length} />
        <PremiumTheaterScreen movieTitle={selectedMovie.title} />
        <RowLabels rows={rowNames} />

        {seats.map(seat => {
          const position = seatPositions.get(seat.id);
          if (!position) return null;
          return (
            <PremiumSeat3D
              key={seat.id}
              seat={seat}
              position={position}
              onClick={handleSeatClick}
              onHover={setHoveredId}
              isHighlighted={highlightSet.has(seat.id)}
              soundEnabled={soundEnabled}
              playSound={playSound}
            />
          );
        })}

        {hoveredSeat && hoveredPos && <SeatTooltip seat={hoveredSeat} position={hoveredPos} />}

        {youtubeId && <Trailer videoId={youtubeId} frameRef={frameRef} />}
        <CameraController target={cameraTarget} isAnimating={isAnimating} hold={isSeatViewMode} onDone={() => setIsAnimating(false)} controlsRef={controlsRef} />
        <OrbitControls
          ref={controlsRef}
          makeDefault
          enabled={!isAnimating && !isSeatViewMode}
          enableDamping
          dampingFactor={0.08}
          minDistance={2}
          maxDistance={60}
          maxPolarAngle={viewMode === 'front' ? Math.PI * 0.75 : Math.PI / 2.05}
          target={DEFAULT_LOOK_AT}
        />
      </Canvas>

      {/* TOP CONTROLS */}
      <div className="absolute top-0 left-0 right-0 z-20 pointer-events-none">
        <div className="bg-gradient-to-b from-black/90 via-black/60 to-transparent pt-4 pb-12 px-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex-1 min-w-0 basis-72 max-w-[560px] pointer-events-auto">
              <button onClick={() => setShowMoviePanel(v => !v)} aria-expanded={showMoviePanel} className="flex items-center gap-2.5 mb-3 group">
                <Film className="w-4 h-4 text-blue-400" />
                <span className="text-xs font-bold uppercase tracking-widest text-gray-300 group-hover:text-white transition-colors">Movie &amp; Showtime</span>
                {showMoviePanel ? <ChevronDown className="w-3.5 h-3.5 text-gray-500" /> : <ChevronRight className="w-3.5 h-3.5 text-gray-500" />}
              </button>
              {showMoviePanel && (
                <div className="space-y-3">
                  <div className="flex gap-2 overflow-x-auto pb-2">
                    {movies.map(movie => (
                      <button key={movie.id}
                        onClick={() => changeShow(movie, selectedShowtime)}
                        className={`flex-shrink-0 flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all border shadow-lg
                          ${selectedMovie.id === movie.id ? 'bg-blue-600/40 border-blue-400/60 text-white shadow-blue-500/30' : 'bg-white/5 border-white/10 text-gray-400 hover:text-white hover:bg-white/10'}`}>
                        <Poster src={movie.image} className="w-6 h-9 object-cover rounded shadow-md" />
                        <span className="whitespace-nowrap">{movie.title}</span>
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    {showtimes.map(st => (
                      <button key={st.id}
                        onClick={() => changeShow(selectedMovie, st)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border shadow-md
                          ${selectedShowtime.id === st.id ? 'bg-emerald-600/40 border-emerald-400/60 text-emerald-300 shadow-emerald-500/30' : 'bg-white/5 border-white/10 text-gray-500 hover:text-white hover:bg-white/10'}`}>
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
                    <span className="px-2 py-1 bg-amber-500/20 text-amber-400 rounded text-[10px] font-bold flex-shrink-0">{selectedMovie.rating}</span>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-col items-end gap-2 ml-auto pointer-events-auto">
              <div className="flex gap-1.5">
                {toolButtons.map(({ label, icon: Icon, fn, on }) => (
                  <button key={label} onClick={fn} aria-label={label} title={label} aria-pressed={on}
                    className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all border shadow-lg
                      ${on ? 'bg-blue-500/30 border-blue-400/50 text-blue-300 shadow-blue-500/30' : 'bg-white/5 border-white/10 text-gray-500 hover:text-white hover:bg-white/10'}`}>
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                {viewButtons.map(({ m, l, I }) => (
                  <button key={m} onClick={() => changeView(m)}
                    className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold transition-all border flex items-center gap-1 shadow-md
                      ${viewMode === m && !isSeatViewMode ? 'bg-white/15 border-white/25 text-white shadow-white/20' : 'bg-white/5 border-white/10 text-gray-500 hover:text-white hover:bg-white/10'}`}>
                    <I className="w-3 h-3" />{l}
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                <button onClick={toggleTrailerSound}
                  className="px-3 py-1.5 rounded-lg text-[10px] font-bold bg-white/5 border border-white/10 text-gray-400 hover:text-white hover:bg-white/10 flex items-center gap-1.5">
                  {trailerMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />} Trailer
                </button>
                <button onClick={showBestSeats}
                  className="px-3 py-1.5 rounded-lg text-[10px] font-bold bg-amber-500/25 border border-amber-500/30 text-amber-400 hover:bg-amber-500/35 flex items-center gap-1.5 shadow-lg shadow-amber-500/20">
                  <Sparkles className="w-3 h-3" /> Best Seats
                </button>
                <button onClick={resetView}
                  className="px-3 py-1.5 rounded-lg text-[10px] font-bold bg-white/5 border border-white/10 text-gray-400 hover:text-white hover:bg-white/10 flex items-center gap-1.5 shadow-lg">
                  <RotateCcw className="w-3 h-3" /> Reset
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* SEAT-VIEW BANNER */}
      {viewingSeat && isSeatViewMode && (
        <div className="absolute top-28 left-1/2 -translate-x-1/2 z-20 pointer-events-none">
          <div className="bg-slate-900/90 backdrop-blur-xl border border-white/15 rounded-full px-4 py-1.5 text-xs text-gray-300 shadow-xl">
            View from <span className="font-bold text-white">Row {viewingSeat.row} · Seat {viewingSeat.number}</span>
            <span className="text-gray-500"> · drag to look around · ← ↑ ↓ → to move</span>
            <button onClick={resetView} className="ml-3 font-bold text-amber-400 hover:text-amber-300 pointer-events-auto">Exit view</button>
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
      {notice && (
        <div role="status" className="absolute top-24 right-5 z-30 bg-emerald-600/90 backdrop-blur-xl text-white text-sm font-semibold px-4 py-2.5 rounded-xl shadow-2xl flex items-center gap-2">
          <Check className="w-4 h-4" /> {notice}
        </div>
      )}

      {/* BOTTOM BAR */}
      <div className="absolute bottom-0 left-0 right-0 z-20 pointer-events-none">
        <div className="bg-gradient-to-t from-black/95 via-black/70 to-transparent pt-12 pb-4 px-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[10px] text-gray-400 pointer-events-auto">
              {([
                ['Standard', 'bg-slate-500'], ['Premium', 'bg-blue-500'], ['VIP', 'bg-purple-500'],
                ['Accessible', 'bg-teal-500'], ['Selected', 'bg-emerald-400'], ['Booked', 'bg-slate-800 border border-white/20'],
              ] as const).map(([label, cls]) => (
                <span key={label} className="flex items-center gap-1.5">
                  <span className={`w-2.5 h-2.5 rounded-sm ${cls}`} />{label}
                </span>
              ))}
            </div>

            <div className="flex items-center gap-4 pointer-events-auto">
              {selectedSeats.length > 0 ? (
                <>
                  <div className="text-right">
                    <p className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold">
                      {selectedSeats.length} seat{selectedSeats.length === 1 ? '' : 's'} · {selectedSeats.map(s => `${s.row}${s.number}`).join(', ')}
                    </p>
                    <p className="text-lg font-bold text-emerald-400 leading-tight">{inr.format(subtotal)}</p>
                  </div>
                  <button onClick={() => { setPayError(null); setShowBookingModal(true); }}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white text-sm font-bold flex items-center gap-2 shadow-lg shadow-emerald-600/30 transition-all">
                    <Ticket className="w-4 h-4" /> Book Now
                  </button>
                </>
              ) : (
                <p className="text-xs text-gray-500">Click a seat to select it</p>
              )}
            </div>
          </div>
        </div>
      </div>

      <BookingModal
        isOpen={showBookingModal}
        onClose={() => { if (!payingRef.current) setShowBookingModal(false); }}
        onConfirm={handleConfirm}
        selectedSeats={selectedSeats}
        movie={selectedMovie}
        showtime={selectedShowtime}
        subtotal={subtotal}
        serviceFee={serviceFee}
        isPaying={isPaying}
        error={payError}
      />
    </div>
  );
}
