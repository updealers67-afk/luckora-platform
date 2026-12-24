import React from 'react';
import { Activity, Clock, Lock, ShieldCheck } from 'lucide-react';
import { CounterSnapshot } from '../types';
import { formatDateTime, formatExactInt } from '../api';
import { DrawStatusBadge } from './BrandMark';

interface ExactSalesCounterProps {
  counter: CounterSnapshot | null;
  streamConnected: boolean;
  onSimulateAction?: () => void;
  compact?: boolean;
}

export function ExactSalesCounter({
  counter,
  streamConnected,
  onSimulateAction,
  compact = false
}: ExactSalesCounterProps) {
  if (!counter) {
    return (
      <div className="luxury-card rounded-2xl p-6 md:p-8 animate-pulse">
        <div className="h-6 w-48 bg-[#15161B] rounded mb-4" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-[#15161B] rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  const progressWidth = Math.min(100, Math.max(0, counter.percentageSold));

  return (
    <section
      aria-label="Exact Ticket Availability Counter"
      className="luxury-card rounded-2xl p-5 sm:p-7 md:p-8 relative overflow-hidden"
    >
      <div
        className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full opacity-15"
        style={{ background: 'radial-gradient(circle, #D8B66D 0%, transparent 70%)' }}
      />

      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-[11px] font-semibold tracking-[0.2em] uppercase text-[#D8B66D]">
              Verified Exact Inventory Ledger
            </span>
            <DrawStatusBadge status={counter.status} />
            <span className="px-2 py-0.5 rounded bg-[#15161B] border border-[#D8B66D]/25 text-[10px] font-semibold tracking-wider text-[#F2D99B]">
              DEMO DATA
            </span>
          </div>
          <h2 className="mt-1.5 font-display text-xl sm:text-2xl font-bold text-[#F5F2EA] tracking-wide">
            Ticket Availability — {counter.drawCode}
          </h2>
        </div>

        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#15161B] border border-[#D8B66D]/15 text-xs">
          <Activity className={`w-3.5 h-3.5 ${streamConnected ? 'text-[#35B879]' : 'text-[#A6A39B]'}`} />
          <span className="text-[#A6A39B]">Feed:</span>
          <span className={streamConnected ? 'text-[#35B879] font-medium' : 'text-[#F2D99B] font-medium'}>
            {streamConnected ? 'Live SSE / WS' : 'Syncing'}
          </span>
        </div>
      </div>

      {/* Four Exact Statistics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="luxury-panel rounded-xl p-4 sm:p-5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#A6A39B]">
            Total Capacity
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-bold text-[#F5F2EA] tabular-nums tracking-tight">
            {formatExactInt(counter.totalCapacity)}
          </div>
          <div className="mt-1 text-xs text-[#A6A39B]">Maximum daily cap</div>
        </div>

        <div className="luxury-panel rounded-xl p-4 sm:p-5 border-[#D8B66D]/25">
          <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#D8B66D]">
            Tickets Sold
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-bold text-[#F2D99B] tabular-nums tracking-tight">
            {formatExactInt(counter.ticketsSold)}
          </div>
          <div className="mt-1 text-xs text-[#35B879] flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Confirmed issued only (demo)</span>
          </div>
        </div>

        <div className="luxury-panel rounded-xl p-4 sm:p-5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#A6A39B]">
            Tickets Remaining
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-bold text-[#F5F2EA] tabular-nums tracking-tight">
            {formatExactInt(counter.ticketsRemaining)}
          </div>
          <div className="mt-1 text-xs text-[#A6A39B]">Exact unissued balance</div>
        </div>

        <div className="luxury-panel rounded-xl p-4 sm:p-5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#A6A39B]">
            Percentage Sold
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-bold text-[#35B879] tabular-nums tracking-tight">
            {counter.percentageSoldFormatted}
          </div>
          <div className="mt-1 text-xs text-[#A6A39B]">(Issued ÷ Capacity) × 100</div>
        </div>
      </div>

      {/* Smooth Progress Bar */}
      <div className="mt-6">
        <div className="flex items-center justify-between text-xs text-[#A6A39B] mb-2">
          <span>Confirmed Issuance Progress</span>
          <span className="tabular-nums text-[#F2D99B] font-medium">
            {formatExactInt(counter.ticketsSold)} / {formatExactInt(counter.totalCapacity)}
          </span>
        </div>
        <div className="h-3 w-full rounded-full bg-[#0B0C10] border border-[#D8B66D]/20 overflow-hidden p-0.5">
          <div
            className="h-full rounded-full transition-all duration-700 ease-out"
            style={{
              width: `${progressWidth}%`,
              background: 'linear-gradient(90deg, #D8B66D 0%, #F2D99B 100%)'
            }}
          />
        </div>
      </div>

      {/* Separation of Unpaid Reservations & Last Updated */}
      <div className="mt-5 pt-4 border-t border-[#D8B66D]/15 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0B0C10] border border-[#D8B66D]/20">
            <Lock className="w-3.5 h-3.5 text-[#D8B66D]" />
            <span className="text-[#A6A39B]">Unpaid Reservations (Held Separately):</span>
            <span className="font-semibold text-[#F5F2EA] tabular-nums">
              {formatExactInt(counter.unpaidReservations)}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[#A6A39B]">
            <Clock className="w-3.5 h-3.5 text-[#D8B66D]" />
            <span>Last Updated:</span>
            <span className="text-[#F5F2EA] tabular-nums">{formatDateTime(counter.lastUpdatedAt)}</span>
          </div>
        </div>

        {!compact && onSimulateAction && (
          <button
            type="button"
            onClick={onSimulateAction}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#D8B66D] hover:bg-[#F2D99B] text-[#0B0C10] font-semibold text-xs tracking-wide transition cursor-pointer"
          >
            Simulate Demo Reservation (Rs. {counter.ticketPrice})
          </button>
        )}
      </div>
    </section>
  );
}
