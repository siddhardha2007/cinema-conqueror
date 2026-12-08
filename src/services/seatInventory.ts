import { supabase } from "@/integrations/supabase/client";

/** Identifies one screening. The same key must be used when reading and when selling seats. */
export const showKey = (movieId: string, theaterId: string, time: string, date = new Date()) =>
  [movieId, theaterId, time, date.toISOString().slice(0, 10)].join("|");

export class SeatTakenError extends Error {
  constructor() {
    super("Some of the seats you chose were just booked by someone else.");
    this.name = "SeatTakenError";
  }
}

type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
const rpc: Rpc = (fn, args) => (supabase.rpc as unknown as Rpc).call(supabase, fn, args);

/** The database functions may not be deployed yet (see supabase/migrations); then we quietly do without. */
const isMissingBackend = (e: { code?: string; message?: string }) =>
  e.code === "PGRST202" || e.code === "42883" || /could not find the function/i.test(e.message ?? "");

/** Seat ids already sold for this show. Returns an empty list if the backend is unavailable. */
export async function fetchTakenSeats(key: string): Promise<string[]> {
  try {
    const { data, error } = await rpc("get_taken_seats", { p_show_key: key });
    return !error && Array.isArray(data) ? (data as string[]) : [];
  } catch {
    return [];
  }
}

/**
 * Sells the seats to the signed-in user, all or nothing.
 * Resolves to "claimed", or "skipped" when there is no backend to ask. Throws SeatTakenError on a clash.
 */
export async function claimSeats(key: string, seatIds: string[]): Promise<"claimed" | "skipped"> {
  const { error } = await rpc("claim_seats", { p_show_key: key, p_seat_ids: seatIds });
  if (!error) return "claimed";
  if (error.code === "23505" || /seat_taken/.test(error.message ?? "")) throw new SeatTakenError();
  if (isMissingBackend(error)) return "skipped";
  throw new Error(error.message ?? "Could not reserve seats");
}

/** How long a hold lasts, in seconds (the database caps it at 15 minutes). */
export const HOLD_SECONDS = 480;

/**
 * Reserves the seats for this user while they pay. Resolves to the time the hold ends (ms since epoch),
 * or null when there is no backend or the user is a guest (no hold, as before). Throws SeatTakenError on a clash.
 */
export async function holdSeats(key: string, seatIds: string[]): Promise<number | null> {
  let result: Awaited<ReturnType<Rpc>>;
  try {
    result = await rpc("hold_seats", { p_show_key: key, p_seat_ids: seatIds, p_ttl_seconds: HOLD_SECONDS });
  } catch {
    return null; // offline: carry on without a hold; the sale itself is still checked at payment
  }
  const { data, error } = result;
  if (!error) return typeof data === "string" ? Date.parse(data) : Date.now() + HOLD_SECONDS * 1000;
  if (error.code === "23505" || /seat_taken/.test(error.message ?? "")) throw new SeatTakenError();
  // Guests (permission denied), a missing backend or a network error: no hold, but do not block the booking.
  return null;
}

export async function releaseHolds(key: string, seatIds: string[]): Promise<void> {
  try {
    await rpc("release_holds", { p_show_key: key, p_seat_ids: seatIds });
  } catch {
    /* best effort: holds expire by themselves */
  }
}

export async function releaseSeats(key: string, seatIds: string[]): Promise<void> {
  try {
    await rpc("release_seats", { p_show_key: key, p_seat_ids: seatIds });
  } catch {
    /* best effort */
  }
}
