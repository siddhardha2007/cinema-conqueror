import { useState, useEffect, useCallback, useRef, lazy, Suspense } from "react";
import { useNavigate } from "react-router-dom";
import { useBooking } from "@/contexts/BookingContext";
import { generateSeats } from "@/data/mockData";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Grid3X3, Box, Eye } from "lucide-react";
import { SeatMap2D } from "@/components/SeatMap2D";
import { toast } from "sonner";
import { fetchTakenSeats, holdSeats, showKey, SeatTakenError } from "@/services/seatInventory";
import type { Seat } from "@/contexts/BookingContext";
import type { Seat as Theater3DSeat } from "@/components/Theater3D";

const Theater3D = lazy(() => import("@/components/Theater3D"));

// Helper to convert BookingContext Seat to Theater3D Seat format
const convertToTheater3DSeat = (seat: Seat): Theater3DSeat => ({
  id: seat.id,
  row: seat.row,
  number: seat.number,
  column: seat.column,
  status: seat.isBooked ? 'booked' : seat.isSelected ? 'selected' : 'available',
  type: seat.type === 'regular' ? 'standard' : seat.type,
  price: seat.price,
  isBooked: seat.isBooked,
  isSelected: seat.isSelected,
});

const MAX_SEATS = 8;

const SeatSelection = () => {
  const navigate = useNavigate();
  const { state, dispatch } = useBooking();
  const [seats, setSeats] = useState<Seat[]>([]);
  const [view3D, setView3D] = useState(false);
  const [viewSeatId, setViewSeatId] = useState<string | null>(null);

  const show = state.selectedShowtime;
  const key = show && state.selectedMovie && state.selectedTheater
    ? showKey(state.selectedMovie.id, state.selectedTheater.id, show.time)
    : 'demo';

  // Seats really sold or held by other people (see supabase/migrations) take priority over the demo data.
  const refreshTaken = useCallback(async () => {
    const taken = new Set(await fetchTakenSeats(key));
    if (taken.size === 0) return;
    setSeats(current => current.map(s => taken.has(s.id) ? { ...s, isBooked: true, isSelected: false } : s));
    const lost = state.selectedSeats.filter(s => taken.has(s.id));
    if (lost.length > 0) {
      lost.forEach(s => dispatch({ type: 'TOGGLE_SEAT', payload: s }));
      toast.error(`Seat ${lost.map(s => s.id).join(', ')} was just taken by someone else`);
    }
  }, [key, state.selectedSeats, dispatch]);
  const refreshRef = useRef(refreshTaken);
  refreshRef.current = refreshTaken;

  useEffect(() => {
    const picked = new Set(state.selectedSeats.map(s => s.id));
    setSeats(generateSeats(show?.availableSeats ?? 150, show?.price, key).map(s =>
      picked.has(s.id) ? { ...s, isBooked: false, isSelected: true } : s));
    refreshRef.current();
    // "Live" seat map: look again every few seconds while the page is open and visible.
    const timer = window.setInterval(() => { if (!document.hidden) refreshRef.current(); }, 5000);
    return () => window.clearInterval(timer);
    // the plan is rebuilt only when the show changes, not on every seat click
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.selectedShowtime]);

  const toggleSeat = (id: string) => {
    const seat = seats.find(s => s.id === id);
    if (!seat || seat.isBooked) return;
    if (!seat.isSelected && state.selectedSeats.length >= MAX_SEATS) {
      toast.error(`You can select up to ${MAX_SEATS} seats`, { position: 'top-center' });
      return;
    }
    const updated = { ...seat, isSelected: !seat.isSelected };
    setSeats(seats.map(s => s.id === id ? updated : s));
    dispatch({ type: 'TOGGLE_SEAT', payload: updated });
  };

  const totalAmount = state.selectedSeats.reduce((total, seat) => total + seat.price, 0);
  const selectedSeatCount = state.selectedSeats.length;
  const lastSelected = state.selectedSeats[selectedSeatCount - 1];

  const [holding, setHolding] = useState(false);

  // Reserve the seats for a few minutes so nobody else can take them while the user pays.
  const handleProceed = async () => {
    if (selectedSeatCount === 0 || holding) return;
    setHolding(true);
    try {
      const until = await holdSeats(key, state.selectedSeats.map(s => s.id));
      dispatch({ type: 'SET_HOLD', payload: until });
      navigate('/payment');
    } catch (err) {
      if (err instanceof SeatTakenError) {
        toast.error('Someone just took one of your seats. Please pick again.');
        await refreshTaken();
      } else {
        toast.error('Could not reserve your seats. Please try again.');
      }
    } finally {
      setHolding(false);
    }
  };

  const showViewFrom = (id: string) => {
    setViewSeatId(id);
    setView3D(true);
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-50 w-full border-b border-border/40 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back
          </Button>
          <div className="min-w-0 text-center">
            <h1 className="truncate font-semibold">
              {state.selectedMovie?.title || "Select Your Seats"}
            </h1>
            <p className="truncate text-sm text-muted-foreground">
              {state.selectedTheater?.name || "Premium Theater"} • {state.selectedShowtime?.time || "Show Time"}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => { setViewSeatId(null); setView3D(!view3D); }}
            className="flex items-center gap-2"
          >
            {view3D ? <Grid3X3 className="h-4 w-4" /> : <Box className="h-4 w-4" />}
            {view3D ? 'Seat Map' : '3D View'}
          </Button>
        </div>
      </header>

      <div className="container mx-auto px-3 py-6 pb-32">
        {view3D ? (
          <Suspense fallback={<div className="h-[60vh] flex items-center justify-center text-muted-foreground">Loading 3D hall…</div>}>
            <Theater3D
              seats={seats.map(convertToTheater3DSeat)}
              onSeatClick={seat => toggleSeat(seat.id)}
              onCheckout={handleProceed}
              movie={state.selectedMovie}
              screenSize={state.selectedTheater?.screenSize}
              initialSeatId={viewSeatId}
              onExit={() => setView3D(false)}
              maxSeats={MAX_SEATS}
            />
          </Suspense>
        ) : (
          <SeatMap2D seats={seats} onToggle={seat => toggleSeat(seat.id)} />
        )}
      </div>

      {/* Pay bar */}
      {!view3D && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border/40 bg-background/95 backdrop-blur">
          <div className="mx-auto max-w-4xl px-4 py-3">
            {selectedSeatCount > 0 && (
              <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0 truncate">
                  {selectedSeatCount} Ticket{selectedSeatCount > 1 ? 's' : ''} · {state.selectedSeats.map(s => `${s.row}${s.number}`).join(', ')}
                </span>
                <button type="button" onClick={() => showViewFrom(lastSelected.id)} className="flex shrink-0 items-center gap-1.5 font-semibold text-cinema-gold hover:underline">
                  <Eye className="h-4 w-4" /> View from {lastSelected.row}{lastSelected.number}
                </button>
              </div>
            )}
            <Button
              size="lg"
              className="w-full cinema-gradient text-white font-semibold rounded-xl"
              onClick={handleProceed}
              disabled={selectedSeatCount === 0 || holding}
            >
              {selectedSeatCount === 0 ? 'Select your seats' : holding ? 'Reserving seats…' : `Pay ₹${totalAmount}`}
            </Button>
            {selectedSeatCount > 0 && <p className="mt-1 text-center text-[11px] text-muted-foreground">Convenience fee and GST are added on the next screen</p>}
          </div>
        </div>
      )}
    </div>
  );
};

export default SeatSelection;
