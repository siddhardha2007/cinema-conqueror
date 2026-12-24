import React, { useState, useMemo, useEffect, useRef, useCallback, Suspense } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, Text, Html } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import {
  RotateCcw, Eye, Film, Clock, Volume2, VolumeX, Camera,
  Grid3X3, Ticket, CreditCard, X, Check, Maximize2,
  ChevronDown, ChevronLeft, ChevronRight, Armchair, Sparkles, Sun, SunDim,
} from 'lucide-react';
import { TheaterInterior } from './theater/TheaterInterior';
import { Seats, type SeatItem } from './theater/Seats';
import { SCREEN_SIZES, type ScreenSize } from '@/data/screenSize';
import { SCREEN, SCREEN_CENTER_Y, setScreen, columnX, eyeOf, rowFloor, rowZ, viewMetrics } from './theater/geometry';
import { fitHall, requestMotionAccess, useMotionLook, useViewport } from './theater/mobile';
import { GRID } from '../data/hallLayout';

// --- TYPES ---
export interface Seat {
  id: string;
  row: string;
  number: number;
  /** Position on the hall's column grid; defaults to the seat number. */
  column?: number;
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
  /** Optional: if given, "Book Now" hands over to the parent instead of opening the built-in summary. */
  onCheckout?: () => void;
  /** The movie the user booked. Its own trailer plays on the screen. */
  movie?: { id: string; title: string; image?: string; trailer?: string; description?: string; duration?: string; genre?: string } | null;
  /** Size class of this cinema's screen; sets the screen and the sightline maths. */
  screenSize?: ScreenSize;
  /** Optional: start seated in this seat. */
  initialSeatId?: string | null;
  /** Optional: on phones the theatre fills the screen; this leaves it. */
  onExit?: () => void;
}

interface CameraTarget {
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
}

type ViewMode = 'default' | 'topdown' | 'front' | 'side';
type Vec3 = [number, number, number];
type SoundType = 'click' | 'select' | 'success' | 'error';

interface Movie {
  id: string; title: string; image: string; video: string;
  description: string; duration: string; rating: string; genre: string;
}
interface Showtime { id: string; time: string; label: string }

// --- CONSTANTS ---
const DEFAULT_SERVICE_FEE = 2.5;
const SCREEN_PX = 64; // CSS pixels per metre for the trailer
const DEFAULT_CAMERA_POS = new THREE.Vector3(0, 13, 37);
const DEFAULT_LOOK_AT = new THREE.Vector3(0, 4, 13);

const TYPE_LABEL: Record<Seat['type'], string> = { standard: 'Second Class', premium: 'First Class', vip: 'Recliner', accessible: 'Accessible' };
const TYPE_BADGE: Record<Seat['type'], string> = { standard: 'bg-gray-500', premium: 'bg-blue-500', vip: 'bg-purple-500', accessible: 'bg-teal-500' };

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

const CHIP = 'flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-semibold';
const CHIP_OFF = 'border-white/15 bg-black/60 text-gray-200';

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

const DESKTOP_VIEWS: Record<ViewMode, CameraTarget> = {
  default: { position: DEFAULT_CAMERA_POS, lookAt: DEFAULT_LOOK_AT },
  topdown: { position: new THREE.Vector3(0, 40, 22), lookAt: new THREE.Vector3(0, 0, 18) },
  front: { position: new THREE.Vector3(0, SCREEN_CENTER_Y, 17), lookAt: new THREE.Vector3(0, SCREEN_CENTER_Y, 0) },
  side: { position: new THREE.Vector3(34, 13, 19), lookAt: new THREE.Vector3(0, 4, 15) },
};

/** Camera for an overview. Phones get a view fitted to their shape, looking down more when upright. */
function overview(mode: ViewMode, view: { compact: boolean; portrait: boolean; aspect: number; height: number }): CameraTarget {
  if (!view.compact || mode === 'front') return DESKTOP_VIEWS[mode];
  const direction: Record<Exclude<ViewMode, 'front'>, Vec3> = {
    default: view.portrait ? [0, 0.8, 0.6] : [0, 0.62, 0.78],
    topdown: [0, 1, 0.12],
    side: [0.85, 0.45, 0.3],
  };
  return fitHall(direction[mode], view.aspect, view.height);
}

// --- SAFE TEXT: a slow or blocked font only hides the label, not the whole scene ---
function SafeText(props: React.ComponentProps<typeof Text>) {
  return <Suspense fallback={null}><Text {...props} /></Suspense>;
}

// --- HELPERS ---
const isBookedSeat = (s: Seat) => s.status === 'booked' || !!s.isBooked;
const isSelectedSeat = (s: Seat) => s.status === 'selected' || !!s.isSelected;

/** Picks the built-in entry for the booked movie (by title, then id); otherwise builds one from its own data. */
function resolveMovie(m: Theater3DProps['movie']): Movie {
  if (!m) return movies[0];
  const known = movies.find(x => x.title.toLowerCase() === m.title.toLowerCase());
  if (known) return known;
  return {
    ...movies[0],
    id: `x-${m.id}`,
    title: m.title,
    image: m.image || movies[0].image,
    video: m.trailer || '',
    description: m.description || '',
    duration: m.duration || '',
    genre: m.genre || '',
  };
}

function getYouTubeId(url: string) {
  const m = url.match(/(?:youtu\.be\/|v=|embed\/)([^#&?]{11})/);
  return m ? m[1] : null;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** The camera goes exactly where the viewer's eyes are, facing the middle of the screen. */
function getSeatCamera(pos: Vec3): CameraTarget {
  return {
    position: new THREE.Vector3(...eyeOf(pos)),
    lookAt: new THREE.Vector3(0, SCREEN_CENTER_Y, 0),
  };
}

/** Seat layout depends only on which seats exist, not on their status. */
function useSeatLayout(seats: Seat[]) {
  const layoutKey = useMemo(() => seats.map(s => `${s.id}:${s.row}${s.column ?? s.number}`).join('|'), [seats]);

  return useMemo(() => {
    const byRow = new Map<string, Seat[]>();
    seats.forEach(s => {
      const list = byRow.get(s.row) ?? [];
      list.push(s);
      byRow.set(s.row, list);
    });

    const positions = new Map<string, Vec3>();
    // A is the back row, so index 0 (nearest the screen) is the last letter.
    const rowNames = [...byRow.keys()].sort().reverse();
    const rowEnds = rowNames.map((row, i) => {
      const xs = byRow.get(row)!.map(seat => {
        const x = columnX(seat.column ?? seat.number);
        positions.set(seat.id, [x, rowFloor(i), rowZ(i)]);
        return x;
      });
      return [Math.min(...xs), Math.max(...xs)] as const;
    });
    return { positions, rowNames, rowEnds };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutKey]);
}

/** Best block of `count` adjacent free seats, ranked by the real view from each one. */
function findBestBlock(seats: Seat[], positions: Map<string, Vec3>, count: number): string[] {
  const rows = new Map<string, Seat[]>();
  seats.forEach(s => { const l = rows.get(s.row) ?? []; l.push(s); rows.set(s.row, l); });

  let best: string[] = [];
  let bestScore = -Infinity;
  rows.forEach(list => {
    const row = [...list].sort((a, b) => a.number - b.number);
    for (let i = 0; i + count <= row.length; i++) {
      const block = row.slice(i, i + count);
      const pos = block.map(s => positions.get(s.id)!);
      const adjacent = block.every((s, k) =>
        !isBookedSeat(s) && !isSelectedSeat(s) && (k === 0 || pos[k][0] - pos[k - 1][0] < 0.9));
      if (!adjacent) continue;
      const score = pos.reduce((sum, p) => sum + viewMetrics(p).score, 0) / count;
      if (score > bestScore) { bestScore = score; best = block.map(s => s.id); }
    }
  });
  return best;
}

// --- AUDIO ---
const FREQS: Record<SoundType, number> = { click: 550, select: 750, success: 880, error: 220 };

const useAudio = () => {
  const ctxRef = useRef<AudioContext | null>(null);

  const playSound = useCallback((type: SoundType) => {
    if (typeof window === 'undefined') return;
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
function CameraController({ target, isAnimating, hold, compact, frontView, motion, onDone, controlsRef }: {
  target: CameraTarget;
  isAnimating: boolean;
  /** Keep the camera pinned on the target after arriving (seat view). */
  hold: boolean;
  compact: boolean;
  frontView: boolean;
  /** Seat view: turn your head by moving the phone. */
  motion: boolean;
  onDone: () => void;
  controlsRef: React.MutableRefObject<OrbitControlsImpl | null>;
}) {
  const camera = useThree(s => s.camera) as THREE.PerspectiveCamera;
  const gl = useThree(s => s.gl);
  const events = useThree(s => s.events);
  const look = useRef({ yaw: 0, pitch: 0 });
  const tilt = useRef({ yaw: 0, pitch: 0 });
  useMotionLook(hold && motion, tilt);
  const aim = useMemo(() => ({ dir: new THREE.Vector3(), angles: new THREE.Spherical(), point: new THREE.Vector3() }), []);
  const progress = useRef(0);
  const startPos = useRef(new THREE.Vector3());
  const startTarget = useRef(new THREE.Vector3());
  const flight = useRef<CameraTarget | null>(null);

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

  useFrame((_, delta) => {
    // Seated: a natural wide lens; on narrow screens widen it so about 70° still fits across.
    const across = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(35)) / camera.aspect);
    let fov = hold ? THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(across), compact ? 46 : 62, 95) : 50;
    if (!hold && frontView && compact) {
      // keep the whole screen in the picture on a narrow display
      const wide = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(29)) / camera.aspect);
      fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(wide), 50, 95);
    }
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
        aim.angles.theta += look.current.yaw + tilt.current.yaw;
        aim.angles.phi = THREE.MathUtils.clamp(aim.angles.phi - look.current.pitch - tilt.current.pitch, 0.15, Math.PI - 0.15);
        camera.lookAt(aim.point.setFromSpherical(aim.angles).add(target.position));
      }
      return;
    }
    // The flight is tracked here, in the render loop: React can lag a few frames behind it on slow phones.
    if (flight.current !== target) {
      flight.current = target;
      progress.current = 0;
      startPos.current.copy(camera.position);
      if (controlsRef.current) startTarget.current.copy(controlsRef.current.target);
    }
    if (progress.current >= 1) return; // arrived; waiting for isAnimating to clear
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
    if (progress.current >= 1) onDone();
  });
  return null;
}

// --- ROW LETTERS at both ends of every row ---
function RowLabels({ rows, ends }: { rows: string[]; ends: (readonly [number, number])[] }) {
  return (
    <group>
      {rows.map((row, i) => [ends[i][0] - 0.55, ends[i][1] + 0.55].map(x => (
        <SafeText key={`${row}${x}`} position={[x, rowFloor(i) + 0.72, rowZ(i) + 0.3]} fontSize={0.24}
          color="#ffb74d" anchorX="center" anchorY="middle">{row}</SafeText>
      )))}
    </group>
  );
}

// --- SEAT TOOLTIP ---
function SeatTooltip({ seat, position }: { seat: Seat; position: Vec3 }) {
  const isBooked = isBookedSeat(seat);
  const isSelected = isSelectedSeat(seat);

  return (
    <Html position={[position[0], position[1] + 1.75, position[2]]} center zIndexRange={[30, 11]}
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
            {isBooked ? '✕ Sold' : isSelected ? '✓ Selected' : '● Available'}
          </span>
        </div>
        <p className="mt-1 text-xs text-gray-400">
          View: <span className="text-white font-semibold">{viewMetrics(position).rating}</span> · screen {Math.round(viewMetrics(position).width)}° wide
        </p>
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
function Trailer({ videoId, poster, frameRef }: { videoId: string; poster?: string; frameRef: React.RefObject<HTMLIFrameElement> }) {
  return (
    <Html transform occlude="blending" pointerEvents="none" position={[0, SCREEN_CENTER_Y, 0.03]}
      distanceFactor={400 / SCREEN_PX} zIndexRange={[10, 0]}>
      {/* the poster shows while the trailer loads, or if it cannot load */}
      <div style={{ width: SCREEN.width * SCREEN_PX, height: SCREEN.height * SCREEN_PX, background: poster ? `#05070d url("${poster}") center / contain no-repeat` : '#000' }}>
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
      .map(([row, list]) => [row, new Map(list.map(s => [s.column ?? s.number, s]))] as const);
  }, [seats]);

  const dotColor = (s: Seat) => {
    if (isBookedSeat(s)) return 'bg-red-900';
    if (selectedIds.has(s.id)) return 'bg-emerald-400 ring-2 ring-emerald-300 shadow-lg shadow-emerald-400/50';
    if (s.type === 'vip') return 'bg-purple-500';
    if (s.type === 'premium') return 'bg-blue-500';
    if (s.type === 'accessible') return 'bg-teal-500';
    return 'bg-slate-400';
  };

  return (
    <div className="bg-slate-900/95 backdrop-blur-xl p-3 rounded-xl border border-white/20 shadow-2xl max-w-[calc(100vw-2.5rem)] overflow-auto">
      <div className="space-y-1">
        {rows.map(([row, byColumn]) => (
          <div key={row} className="flex items-center gap-[3px]">
            <span className="text-[8px] text-slate-500 w-3 text-right font-bold mr-0.5">{row}</span>
            {Array.from({ length: GRID.columns }, (_, k) => {
              const seat = byColumn.get(k + 1);
              const gap = GRID.aisleAfter.includes(k) ? 'ml-2' : '';
              if (!seat) return <span key={k} className={`w-2.5 h-2.5 ${gap}`} />;
              const booked = isBookedSeat(seat);
              return (
                <button
                  key={k}
                  aria-label={`Row ${seat.row} seat ${seat.number}${booked ? ' (sold)' : ''}`}
                  onClick={() => !booked && onSeatClick(seat)}
                  disabled={booked}
                  className={`w-2.5 h-2.5 rounded-[2px] transition-transform hover:scale-150 ${gap} ${dotColor(seat)} ${booked ? 'cursor-not-allowed opacity-40' : 'cursor-pointer hover:z-10'}`}
                />
              );
            })}
          </div>
        ))}
      </div>
      <div className="w-3/4 mx-auto h-1.5 bg-gradient-to-r from-transparent via-blue-500 to-transparent rounded-full mt-3 shadow-lg shadow-blue-500/50" />
      <p className="text-[9px] text-center text-slate-400 mt-1 tracking-widest uppercase font-semibold">Screen this way</p>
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
  seats, onSeatClick, onConfirmBooking, onShowChange, maxSeats = 8, serviceFee = DEFAULT_SERVICE_FEE, onCheckout, initialSeatId, onExit, movie, screenSize = 'standard',
}: Theater3DProps) {
  // Size the screen before anything below is drawn (the hall remounts for every visit).
  useMemo(() => { const s = SCREEN_SIZES[screenSize]; setScreen(s.width, s.aspect); }, [screenSize]);
  const viewport = useViewport();
  const { compact, portrait } = viewport;
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const [cameraTarget, setCameraTarget] = useState<CameraTarget>(() => overview('default', viewport));
  const [menuOpen, setMenuOpen] = useState(false);
  const [motionLook, setMotionLook] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [viewingSeatId, setViewingSeatId] = useState<string | null>(null);
  const [selectedMovie, setSelectedMovie] = useState<Movie>(() => resolveMovie(movie));
  const screenInfo = useMemo(() => ({
    poster: selectedMovie.image,
    title: selectedMovie.title,
    meta: [selectedMovie.genre, selectedMovie.duration].filter(Boolean).join(' · ') || undefined,
  }), [selectedMovie.image, selectedMovie.title, selectedMovie.genre, selectedMovie.duration]);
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
  const { positions: seatPositions, rowNames, rowEnds } = useSeatLayout(seats);

  const seatItems = useMemo<SeatItem[]>(() => seats.filter(s => seatPositions.has(s.id)).map(s => ({
    id: s.id,
    type: s.type,
    position: seatPositions.get(s.id)!,
    state: isBookedSeat(s) ? 'booked' : isSelectedSeat(s) ? 'selected' : highlightSet.has(s.id) ? 'highlighted' : 'available',
  })), [seats, seatPositions, highlightSet]);

  const showNotice = useCallback((text: string) => {
    setNotice(text);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 5000);
  }, []);

  const flyTo = useCallback((t: CameraTarget) => {
    setCameraTarget({ ...t }); // always a new flight, even back to the same spot
    setIsAnimating(true);
  }, []);

  const focusSeat = useCallback((seat: Seat) => {
    const pos = seatPositions.get(seat.id);
    if (!pos) return;
    flyTo(getSeatCamera(pos));
    setViewingSeatId(seat.id);
    setIsSeatViewMode(true);
  }, [seatPositions, flyTo]);

  // Re-frame the hall when the phone is turned (a seated viewer stays in the seat).
  const seatedRef = useRef(false);
  seatedRef.current = isSeatViewMode;
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  useEffect(() => {
    if (!seatedRef.current) flyTo(overview(viewModeRef.current, viewportRef.current));
  }, [compact, portrait, flyTo]);

  const startSeatDone = useRef(false);
  useEffect(() => {
    if (startSeatDone.current) return;
    const seat = seats.find(s => s.id === initialSeatId);
    if (!seat) return;
    startSeatDone.current = true;
    focusSeat(seat);
  }, [initialSeatId, seats, focusSeat]);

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

  const pickSeat = (id: string) => {
    const seat = seats.find(s => s.id === id);
    if (!seat) return;
    if (isBookedSeat(seat)) { if (soundEnabled) playSound('error'); return; }
    handleSeatClick(seat);
  };

  const containerRef = useRef<HTMLDivElement>(null);
  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) { await document.exitFullscreen(); return; }
      await containerRef.current?.requestFullscreen();
      // phones that allow it also turn sideways
      const orientation = window.screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
      if (compact) await orientation.lock?.('landscape');
    } catch { /* not supported on this device */ }
  };
  const canFullscreen = typeof document !== 'undefined' && document.fullscreenEnabled;
  const canMotion = compact && typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;

  const toggleMotion = async () => {
    if (motionLook) { setMotionLook(false); return; }
    if (await requestMotionAccess()) { setMotionLook(true); showNotice('Move your phone to look around'); }
    else showNotice('Motion sensors are not available here');
  };

  const resetView = useCallback(() => {
    if (soundEnabled) playSound('click');
    flyTo(overview('default', viewportRef.current));
    setMotionLook(false);
    setViewingSeatId(null);
    setViewMode('default');
    setIsSeatViewMode(false);
  }, [soundEnabled, playSound, flyTo]);

  const changeView = useCallback((mode: ViewMode) => {
    if (soundEnabled) playSound('click');
    setViewMode(mode);
    setIsSeatViewMode(false);
    setViewingSeatId(null);
    setMotionLook(false);
    flyTo(overview(mode, viewportRef.current));
  }, [soundEnabled, playSound, flyTo]);

  const showBestSeats = useCallback(() => {
    // Try a group of 4, then fall back to smaller groups.
    let ids: string[] = [];
    for (let n = 4; n > 0 && !ids.length; n--) ids = findBestBlock(seats, seatPositions, n);
    if (soundEnabled) playSound(ids.length ? 'success' : 'error');
    if (!ids.length) { showNotice('No seats available'); return; }
    setHighlightedSeats(ids);
    const names = ids.map(id => seats.find(s => s.id === id)!).map(s => `${s.row}${s.number}`);
    showNotice(`Best available: ${names.join(', ')}`);
    window.clearTimeout(highlightTimer.current);
    highlightTimer.current = window.setTimeout(() => setHighlightedSeats([]), 6000);
  }, [seats, seatPositions, soundEnabled, playSound, showNotice]);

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
    const current = seats.find(s => s.id === viewingSeatId);
    if (!current) return;
    const here = seatPositions.get(current.id)!;
    const rowIndex = rowNames.indexOf(current.row);
    /** The seat in another row that is closest to straight ahead or behind. */
    const inRow = (row: string | undefined) => seats
      .filter(s => s.row === row)
      .sort((a, b) => Math.abs(seatPositions.get(a.id)![0] - here[0]) - Math.abs(seatPositions.get(b.id)![0] - here[0]))[0];

    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') { resetView(); return; }

      const beside = (step: number) => seats.find(s => s.row === current.row && s.number === current.number + step);
      const next =
        e.key === 'ArrowLeft' ? beside(-1) :
          e.key === 'ArrowRight' ? beside(1) :
            e.key === 'ArrowUp' ? inRow(rowNames[rowIndex - 1]) :
              e.key === 'ArrowDown' ? inRow(rowNames[rowIndex + 1]) : undefined;
      if (next) { e.preventDefault(); focusSeat(next); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewingSeatId, showBookingModal, seats, seatPositions, rowNames, focusSeat, resetView]);

  const hoveredSeat = hoveredId ? seats.find(s => s.id === hoveredId) : undefined;
  const hoveredPos = hoveredId ? seatPositions.get(hoveredId) : undefined;
  const viewingSeat = viewingSeatId ? seats.find(s => s.id === viewingSeatId) : null;
  const viewingPos = viewingSeatId ? seatPositions.get(viewingSeatId) : undefined;
  const metrics = viewingPos ? viewMetrics(viewingPos) : null;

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
    <div ref={containerRef} className={`bg-slate-950 overflow-hidden select-none ${compact
      ? 'fixed inset-0 z-[55] h-[100dvh] w-full'
      : 'relative w-full h-[100dvh] min-h-[560px] max-h-[900px] rounded-2xl shadow-2xl border border-slate-800/80'}`}>
      {/* 3D CANVAS */}
      <Canvas
        dpr={compact ? [1, 1.5] : [1, 1.75]}
        camera={{ position: cameraTarget.position.toArray() as Vec3, fov: 50, near: 0.08, far: 250 }}
        gl={{ antialias: true }}
        onCreated={({ gl, scene, camera }) => { rootRef.current = { gl, scene, camera }; }}
        className="absolute inset-0"
      >
        <color attach="background" args={['#0b0b0d']} />
        <TheaterInterior lightsOn={lightsOn} dimmed={isSeatViewMode} rows={rowNames.length} screen={screenInfo} lite={compact} />
        <RowLabels rows={rowNames} ends={rowEnds} />
        <Seats seats={seatItems} hoveredId={hoveredId} onHover={setHoveredId} onPick={pickSeat} />

        {!compact && hoveredSeat && hoveredPos && <SeatTooltip seat={hoveredSeat} position={hoveredPos} />}

        {youtubeId && <Trailer videoId={youtubeId} poster={selectedMovie.image} frameRef={frameRef} />}
        <CameraController target={cameraTarget} isAnimating={isAnimating} hold={isSeatViewMode} compact={compact} frontView={viewMode === 'front'}
          motion={motionLook} onDone={() => setIsAnimating(false)} controlsRef={controlsRef} />
        <OrbitControls
          ref={controlsRef}
          makeDefault
          enabled={!isAnimating && !isSeatViewMode}
          enableDamping
          dampingFactor={0.08}
          minDistance={2}
          maxDistance={140}
          maxPolarAngle={viewMode === 'front' ? Math.PI * 0.75 : Math.PI / 2.05}
          target={DEFAULT_LOOK_AT}
        />
      </Canvas>

      {/* TOP CONTROLS: hidden while seated, so nothing covers the picture */}
      <div className={`absolute top-0 left-0 right-0 z-20 pointer-events-none ${isSeatViewMode || compact ? 'hidden' : ''}`}>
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
                  {!movie && <div className="flex gap-2 overflow-x-auto pb-2">
                    {movies.map(movie => (
                      <button key={movie.id}
                        onClick={() => changeShow(movie, selectedShowtime)}
                        className={`flex-shrink-0 flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all border shadow-lg
                          ${selectedMovie.id === movie.id ? 'bg-blue-600/40 border-blue-400/60 text-white shadow-blue-500/30' : 'bg-white/5 border-white/10 text-gray-400 hover:text-white hover:bg-white/10'}`}>
                        <Poster src={movie.image} className="w-6 h-9 object-cover rounded shadow-md" />
                        <span className="whitespace-nowrap">{movie.title}</span>
                      </button>
                    ))}
                  </div>}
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

      {/* PHONE CONTROLS: two slim rows, the rest of the screen is the hall */}
      {compact && !isSeatViewMode && (
        <div className="absolute inset-x-0 top-0 z-20 bg-gradient-to-b from-black/90 to-transparent px-2 pb-6 pt-[max(0.5rem,env(safe-area-inset-top))]">
          <div className={portrait ? 'space-y-2' : 'flex items-center gap-2'}>
          <div className={`flex min-w-0 items-center gap-2 ${portrait ? '' : 'w-[44%] shrink-0'}`}>
            {onExit && <button onClick={onExit} className={`${CHIP} ${CHIP_OFF}`}><ChevronLeft className="h-4 w-4" />Seat map</button>}
            <button onClick={() => setMenuOpen(v => !v)} aria-expanded={menuOpen} className={`${CHIP} ${CHIP_OFF} min-w-0 flex-1 justify-center`}>
              <Film className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{selectedMovie.title} · {selectedShowtime.time}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
            </button>
            <button onClick={toggleTrailerSound} aria-label={trailerMuted ? 'Turn trailer sound on' : 'Mute trailer'} className={`${CHIP} ${CHIP_OFF}`}>
              {trailerMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>
          <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
            {viewButtons.map(({ m, l }) => (
              <button key={m} onClick={() => changeView(m)} className={`${CHIP} ${viewMode === m ? 'border-white/40 bg-white/20 text-white' : CHIP_OFF}`}>
                {m === 'default' ? 'Hall' : l}
              </button>
            ))}
            <button onClick={showBestSeats} className={`${CHIP} border-amber-500/40 bg-amber-500/25 text-amber-300`}><Sparkles className="h-3.5 w-3.5" />Best</button>
            <button onClick={() => setLightsOn(v => !v)} className={`${CHIP} ${CHIP_OFF}`}>Lights</button>
            <button onClick={() => setShowMiniMap(v => !v)} className={`${CHIP} ${CHIP_OFF}`}>Mini map</button>
            {canFullscreen && <button onClick={toggleFullscreen} className={`${CHIP} ${CHIP_OFF}`}>Full screen</button>}
          </div>
          </div>
          {menuOpen && (
            <div className="mt-2 max-h-[50dvh] space-y-3 overflow-y-auto rounded-xl border border-white/15 bg-slate-950/95 p-3">
              {!movie && <div className="flex flex-wrap gap-2">
                {movies.map(m => (
                  <button key={m.id} onClick={() => changeShow(m, selectedShowtime)}
                    className={`${CHIP} ${selectedMovie.id === m.id ? 'border-blue-400/60 bg-blue-600/40 text-white' : CHIP_OFF}`}>{m.title}</button>
                ))}
              </div>}
              <div className="flex flex-wrap gap-2">
                {showtimes.map(st => (
                  <button key={st.id} onClick={() => { changeShow(selectedMovie, st); setMenuOpen(false); }}
                    className={`${CHIP} ${selectedShowtime.id === st.id ? 'border-emerald-400/60 bg-emerald-600/40 text-emerald-200' : CHIP_OFF}`}>{st.time}</button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SEAT-VIEW BANNER */}
      {viewingSeat && isSeatViewMode && metrics && (
        <div className="absolute top-[max(0.5rem,env(safe-area-inset-top))] left-3 right-3 z-20 flex justify-center pointer-events-none">
          <div className={`bg-black/70 backdrop-blur-xl border border-white/10 rounded-2xl text-xs ${compact && !portrait ? 'px-3 py-1' : 'px-4 py-2'} text-gray-300 shadow-xl pointer-events-auto`}>
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
              <span>View from <b className="text-white">Row {viewingSeat.row} · Seat {viewingSeat.number}</b></span>
              <span className={`font-bold ${metrics.score >= 65 ? 'text-emerald-400' : metrics.score >= 45 ? 'text-amber-400' : 'text-orange-400'}`}>{metrics.rating} view</span>
              {!compact && (
                <>
                  <button onClick={toggleTrailerSound} className="font-bold text-gray-300 hover:text-white">{trailerMuted ? 'Sound on' : 'Sound off'}</button>
                  <button onClick={() => setShowMiniMap(v => !v)} className="font-bold text-gray-300 hover:text-white">Seat map</button>
                  <button onClick={toggleFullscreen} className="font-bold text-gray-300 hover:text-white">Full screen</button>
                  <button onClick={resetView} className="font-bold text-amber-400 hover:text-amber-300">Exit view</button>
                </>
              )}
            </div>
            {!(compact && !portrait) && (
              <p className="mt-1 text-center text-[11px] text-gray-400">
                {metrics.distance.toFixed(1)} m to screen · fills {Math.round(metrics.width)}° across · head tilt {Math.abs(Math.round(metrics.tilt))}° {metrics.tilt >= 0 ? 'up' : 'down'} · {Math.round(metrics.offCentre)}° off centre
              </p>
            )}
          </div>
        </div>
      )}

      {/* PHONE SEAT-VIEW CONTROLS: within thumb reach */}
      {compact && isSeatViewMode && (
        <div className={`absolute z-30 flex flex-col gap-2 px-2 ${portrait ? 'inset-x-0 bottom-24 items-center' : 'left-2 top-12 items-start'}`}>
          {portrait && <p className="rounded-full bg-black/60 px-3 py-1 text-[11px] text-gray-300">Turn your phone sideways for a bigger picture</p>}
          <div className={`flex gap-2 ${portrait ? 'flex-wrap justify-center' : 'flex-col'}`}>
            <button onClick={resetView} className={`${CHIP} border-amber-500/40 bg-amber-500/25 text-amber-300`}>Exit view</button>
            {canMotion && <button onClick={toggleMotion} aria-pressed={motionLook} className={`${CHIP} ${motionLook ? 'border-emerald-400/60 bg-emerald-600/50 text-white' : CHIP_OFF}`}>Move to look</button>}
            <button onClick={toggleTrailerSound} className={`${CHIP} ${CHIP_OFF}`}>{trailerMuted ? 'Sound on' : 'Sound off'}</button>
            <button onClick={() => setShowMiniMap(v => !v)} className={`${CHIP} ${CHIP_OFF}`}>Mini map</button>
            {canFullscreen && <button onClick={toggleFullscreen} className={`${CHIP} ${CHIP_OFF}`}>Full screen</button>}
          </div>
        </div>
      )}

      {/* MINI MAP */}
      {showMiniMap && (
        <div className={`absolute z-30 ${compact ? (portrait ? 'bottom-44 left-1/2 -translate-x-1/2' : 'bottom-16 right-2') : 'bottom-24 right-5'}`}>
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
        <div className={`${compact ? 'px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]' : 'px-5 pb-4'} ${isSeatViewMode ? 'pt-2' : 'bg-gradient-to-t from-black/95 via-black/70 to-transparent ' + (compact ? 'pt-6' : 'pt-12')}`}>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className={`flex flex-wrap gap-x-4 gap-y-1.5 text-[10px] text-gray-400 pointer-events-auto ${isSeatViewMode ? (compact ? 'hidden' : 'invisible') : compact && !portrait ? 'hidden' : ''}`}>
              {([
                ['Recliner', 'bg-purple-500'], ['First Class', 'bg-blue-500'], ['Second Class', 'bg-slate-500'],
                ['Selected', 'bg-emerald-400'], ['Sold', 'bg-red-950 border border-red-800'],
              ] as const).map(([label, cls]) => (
                <span key={label} className="flex items-center gap-1.5">
                  <span className={`w-2.5 h-2.5 rounded-sm ${cls}`} />{label}
                </span>
              ))}
            </div>

            <div className="ml-auto flex items-center gap-4 pointer-events-auto">
              {selectedSeats.length > 0 ? (
                <>
                  <div className="text-right">
                    <p className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold">
                      {selectedSeats.length} seat{selectedSeats.length === 1 ? '' : 's'} · {selectedSeats.map(s => `${s.row}${s.number}`).join(', ')}
                    </p>
                    <p className="text-lg font-bold text-emerald-400 leading-tight">{inr.format(subtotal)}</p>
                  </div>
                  <button onClick={() => { if (onCheckout) { onCheckout(); return; } setPayError(null); setShowBookingModal(true); }}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white text-sm font-bold flex items-center gap-2 shadow-lg shadow-emerald-600/30 transition-all">
                    <Ticket className="w-4 h-4" /> Book Now
                  </button>
                </>
              ) : (
                <p className="text-xs text-gray-500">{compact ? (isSeatViewMode ? '' : 'Tap a seat · pinch to zoom') : 'Click a seat to select it'}</p>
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
