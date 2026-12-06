import { Fragment, useEffect, useRef, useState } from 'react';
import type { Seat } from '@/contexts/BookingContext';
import { GRID, HALL_ROWS, SEAT_CLASSES } from '@/data/hallLayout';
import { cn } from '@/lib/utils';

const CELL = 'h-7 w-7 shrink-0';
const aisleGap = (columnIndex: number) => GRID.aisleAfter.includes(columnIndex) && 'ml-7';

function seatStyle(seat: Seat) {
  if (seat.isBooked) return 'border-slate-200 bg-slate-200 text-slate-400 cursor-not-allowed';
  if (seat.isSelected) return 'border-emerald-600 bg-emerald-600 text-white';
  return 'border-emerald-500 bg-white text-emerald-700 hover:bg-emerald-100';
}

function LegendItem({ label, box }: { label: string; box: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn('h-4 w-4 rounded border', box)} />{label}
    </span>
  );
}

/** Booking-style seat plan: back of the hall at the top, screen at the bottom. */
export function SeatMap2D({ seats, onToggle }: { seats: Seat[]; onToggle: (seat: Seat) => void }) {
  const scroller = useRef<HTMLDivElement>(null);
  const plan = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(1);
  const [zoomedIn, setZoomedIn] = useState(false);

  // Phones: shrink the whole plan to the screen width, like a booking app's overview.
  // "Zoom in" returns to full-size seats that scroll sideways.
  useEffect(() => {
    const measure = () => {
      const box = scroller.current, inner = plan.current;
      if (!box || !inner) return;
      setFit(Math.min(1, Math.max(0.4, (box.clientWidth - 8) / inner.scrollWidth)));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  const scale = zoomedIn ? 1 : fit;

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
  }, [seats.length, zoomedIn]);

  const byPlace = new Map(seats.map(s => [`${s.row}:${s.column ?? s.number}`, s]));
  const columns = Array.from({ length: GRID.columns }, (_, i) => i);

  return (
    <div className="mx-auto max-w-4xl overflow-hidden rounded-2xl bg-white text-slate-700 shadow-2xl">
      <div ref={scroller} className="overflow-x-auto pt-5">
        <div ref={plan} className="mx-auto w-max pr-3" style={scale < 1 ? { zoom: scale } : undefined}>
          {HALL_ROWS.map((hallRow, rowIndex) => {
            const classStarts = HALL_ROWS[rowIndex - 1]?.seatClass !== hallRow.seatClass;
            const price = seats.find(s => s.row === hallRow.row)?.price;
            return (
              <Fragment key={hallRow.row}>
                {classStarts && (
                  <div className="mb-3 border-b border-slate-200 pb-1.5 pt-2 first:pt-0">
                    <p className="text-center text-xs font-semibold uppercase tracking-wide text-slate-500">
                      {price !== undefined && <>₹{price} </>}{SEAT_CLASSES[hallRow.seatClass].label}
                    </p>
                  </div>
                )}
                <div className="mb-1.5 flex items-center gap-1.5">
                  <span className="sticky left-0 z-10 flex h-7 w-9 shrink-0 items-center justify-center bg-white text-xs font-semibold text-slate-400">
                    {hallRow.row}
                  </span>
                  {columns.map(i => {
                    const seat = byPlace.get(`${hallRow.row}:${i + 1}`);
                    if (!seat) return <span key={i} className={cn(CELL, aisleGap(i))} />;
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() => onToggle(seat)}
                        disabled={seat.isBooked}
                        aria-pressed={seat.isSelected}
                        aria-label={`Row ${seat.row} seat ${seat.number}, ₹${seat.price}${seat.isBooked ? ', sold' : ''}`}
                        className={cn(CELL, 'rounded-md border text-[11px] font-medium transition-colors', seatStyle(seat), aisleGap(i))}
                      >
                        {seat.number}
                      </button>
                    );
                  })}
                </div>
                {/* cross aisle on the screen side of this row, unless a class heading already separates it */}
                {hallRow.walkwayInFront && HALL_ROWS[rowIndex + 1]?.seatClass === hallRow.seatClass && <div className="h-6" />}
              </Fragment>
            );
          })}

          <div className="mx-auto mt-8 w-80 pb-3 text-center">
            <svg viewBox="0 0 320 34" className="w-full" aria-hidden="true">
              <path d="M6 6 Q160 40 314 6" fill="none" stroke="#7c5cff" strokeWidth="5" strokeLinecap="round" />
            </svg>
            <p className="mt-1 text-[11px] font-medium uppercase tracking-[0.3em] text-slate-400">Screen this way</p>
          </div>
        </div>
      </div>
      {fit < 1 && (
        <div className="flex justify-center border-t border-slate-200 bg-white py-2">
          <button type="button" onClick={() => setZoomedIn(v => !v)} className="rounded-full border border-slate-300 px-4 py-1.5 text-xs font-semibold text-slate-600">
            {zoomedIn ? 'Fit whole hall' : 'Zoom in for bigger seats'}
          </button>
        </div>
      )}
      <div className="flex flex-wrap justify-center gap-5 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs">
        <LegendItem label="Available" box="border-emerald-500 bg-white" />
        <LegendItem label="Selected" box="border-emerald-600 bg-emerald-600" />
        <LegendItem label="Sold" box="border-slate-200 bg-slate-200" />
      </div>
    </div>
  );
}
