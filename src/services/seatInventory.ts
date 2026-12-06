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

export async function releaseSeats(key: string, seatIds: string[]): Promise<void> {
  try {
    await rpc("release_seats", { p_show_key: key, p_seat_ids: seatIds });
  } catch {
    /* best effort */
  }
}
