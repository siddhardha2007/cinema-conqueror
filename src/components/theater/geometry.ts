import { GRID, HALL_ROWS } from '../../data/hallLayout';

/** All hall dimensions are in metres. The screen is on the z = 0 plane; rows climb towards +z. */
export type Vec3 = [number, number, number];

/** The screen of the hall being shown. Fields change with setScreen(); SCREEN_CENTER_Y is a live binding. */
export const SCREEN = { width: 17, height: 17 * 9 / 16, bottom: 1.3 };
export let SCREEN_CENTER_Y = SCREEN.bottom + SCREEN.height / 2;

/** Resize the screen (metres wide, width/height ratio). Call before the hall is drawn. */
export function setScreen(width: number, aspect: number) {
  SCREEN.width = width;
  SCREEN.height = width / aspect;
  SCREEN_CENTER_Y = SCREEN.bottom + SCREEN.height / 2;
}

export const HALL = { halfWidth: 11, ceiling: 13.5, backZ: 30, frontZ: -0.6 };
export const ROW = { firstZ: 10.5, depth: 1.15, rise: 0.4, walkway: 0.9, walkwayRise: 0.35 };
export const SEAT = { pitch: 0.64, aisle: 1.2, eyeHeight: 1.18, eyeOffsetZ: -0.02 };

/** Row indices below count from the screen: 0 is the front row. */
const WALKWAY_ROWS = [...HALL_ROWS].reverse().flatMap((h, i) => (h.walkwayInFront ? [i] : []));
export const hasWalkway = (i: number) => WALKWAY_ROWS.includes(i);
const walkwaysUpTo = (i: number) => WALKWAY_ROWS.filter(w => w <= i).length;

export const rowZ = (i: number) => ROW.firstZ + i * ROW.depth + walkwaysUpTo(i) * ROW.walkway;
export const rowFloor = (i: number) => i * ROW.rise + walkwaysUpTo(i) * ROW.walkwayRise;

const rawX = (column: number) =>
  (column - 1) * SEAT.pitch + GRID.aisleAfter.filter(a => column > a).length * SEAT.aisle;
const MID_X = (rawX(1) + rawX(GRID.columns)) / 2;
/** x position of a column on the hall grid. */
export const columnX = (column: number) => rawX(column) - MID_X;

/** Centres of the walking aisles: between the seat blocks and along both outer edges. */
export const AISLE_XS = [
  columnX(1) - 1,
  ...GRID.aisleAfter.map(a => (columnX(a) + columnX(a + 1)) / 2),
  columnX(GRID.columns) + 1,
];

/** Eye position of a viewer in a seat whose floor point is (x, y, z). */
export const eyeOf = ([x, y, z]: Vec3): Vec3 => [x, y + SEAT.eyeHeight, z + SEAT.eyeOffsetZ];

const deg = (r: number) => (r * 180) / Math.PI;

function angleBetween(eye: Vec3, a: Vec3, b: Vec3) {
  const u = a.map((v, i) => v - eye[i]);
  const w = b.map((v, i) => v - eye[i]);
  const dot = u[0] * w[0] + u[1] * w[1] + u[2] * w[2];
  return deg(Math.acos(Math.min(1, Math.max(-1, dot / (Math.hypot(...u) * Math.hypot(...w))))));
}

/** What the screen really looks like from a seat. */
export function viewMetrics(seat: Vec3) {
  const eye = eyeOf(seat);
  const [x, y, z] = eye;
  const cy = SCREEN_CENTER_Y;
  const distance = Math.hypot(x, cy - y, z);
  const width = angleBetween(eye, [-SCREEN.width / 2, cy, 0], [SCREEN.width / 2, cy, 0]);
  const height = angleBetween(eye, [0, SCREEN.bottom, 0], [0, SCREEN.bottom + SCREEN.height, 0]);
  const tilt = deg(Math.atan2(cy - y, Math.hypot(x, z)));      // + means looking up
  const offCentre = deg(Math.atan2(Math.abs(x), z));
  // Comfort: about 50° of screen width, little neck tilt, close to the centre line.
  const score = Math.max(0, Math.round(
    100 - Math.abs(width - 50) * 1.2 - Math.max(0, Math.abs(tilt) - 8) * 1.8 - offCentre * 0.9));
  const rating = score >= 80 ? 'Excellent' : score >= 65 ? 'Very good' : score >= 45 ? 'Good' : 'Fair';
  return { distance, width, height, tilt, offCentre, score, rating };
}
