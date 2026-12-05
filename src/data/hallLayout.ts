/** One seating plan, shared by the 2D seat map, the seat data and the 3D hall. */
export type SeatClassKey = 'vip' | 'premium' | 'regular';

export const SEAT_CLASSES: Record<SeatClassKey, { label: string; priceRatio: number }> = {
  vip: { label: 'Recliner', priceRatio: 1.9 },
  premium: { label: 'First Class', priceRatio: 1 },
  regular: { label: 'Second Class', priceRatio: 0.62 },
};

/** First Class price when the showtime does not give one. */
export const BASE_PRICE = 195;

export const classPrice = (key: SeatClassKey, base = BASE_PRICE) =>
  Math.round((base * SEAT_CLASSES[key].priceRatio) / 5) * 5;

/** Every row sits on the same grid of columns; walking aisles run after these columns. */
export const GRID = { columns: 22, aisleAfter: [5, 17] };

export interface HallRow {
  row: string;
  seatClass: SeatClassKey;
  /** First and last occupied grid column. Seats are numbered 1.. from the left. */
  from: number;
  to: number;
  /** A cross aisle runs along the screen side of this row. */
  walkwayInFront?: boolean;
}

const r = (row: string, seatClass: SeatClassKey, from = 1, to = 22, walkwayInFront = false): HallRow =>
  ({ row, seatClass, from, to, walkwayInFront });

/** Back of the hall first, as on an Indian booking screen: A is at the back, P is nearest the screen.
 *  The letters I and O are skipped so they are not mistaken for 1 and 0. */
export const HALL_ROWS: HallRow[] = [
  r('A', 'vip', 4, 19, true),
  r('B', 'premium'), r('C', 'premium'), r('D', 'premium'), r('E', 'premium'),
  r('F', 'premium', 3, 22),
  r('G', 'premium', 1, 22, true),
  r('H', 'premium'), r('J', 'premium'), r('K', 'premium'), r('L', 'premium'),
  r('M', 'premium', 1, 22, true),
  r('N', 'regular'),
  r('P', 'regular', 2, 21),
];
