/** All hall dimensions are in metres. The screen is on the z = 0 plane; rows climb towards +z. */
export type Vec3 = [number, number, number];

export const SCREEN = { width: 17, height: 17 * 9 / 16, bottom: 1.3 };
export const SCREEN_CENTER_Y = SCREEN.bottom + SCREEN.height / 2;

export const HALL = { halfWidth: 11, ceiling: 13, backZ: 28.5, frontZ: -0.6 };
export const ROW = { firstZ: 11, depth: 1.15, rise: 0.4 };
export const SEAT = { pitch: 0.64, aisle: 1.2, eyeHeight: 1.18, eyeOffsetZ: -0.02 };

export const rowZ = (i: number) => ROW.firstZ + i * ROW.depth;
export const rowFloor = (i: number) => i * ROW.rise;

/** Seats in each side block; a row of 20 becomes 4 | 12 | 4. */
const sideBlock = (n: number) => (n >= 10 ? Math.round(n * 0.2) : 0);

/** x position of every seat in a row of n, and the centre of each aisle. */
export function rowXs(n: number) {
  const side = sideBlock(n);
  const breaks = side ? [side, n - side] : [Math.ceil(n / 2)];
  const raw = Array.from({ length: n }, (_, i) =>
    i * SEAT.pitch + breaks.filter(b => i >= b).length * SEAT.aisle);
  const mid = (raw[0] + raw[n - 1]) / 2;
  const xs = raw.map(x => x - mid);
  const aisles = breaks.filter(b => b > 0 && b < n).map(b => (xs[b - 1] + xs[b]) / 2);
  return { xs, aisles };
}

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
