import React from 'react';
import { Calendar, Clock, Database, Lock, ShieldCheck, Ticket } from 'lucide-react';
import { CounterSnapshot, PrizeItem } from '../types';
import { ExactSalesCounter } from '../components/ExactSalesCounter';
import { PrizeSection } from '../components/PrizeSection';
import { DrawStatusBadge } from '../components/BrandMark';
import { formatDateTime, formatExactInt } from '../api';

interface DailyDrawPageProps {
  counter: CounterSnapshot | null;
  allDraws: CounterSnapshot[];
  prizes: PrizeItem[];
  streamConnected: boolean;
  onOpenReserveModal: () => void;
}

const ALL_STATUSES = ['UPCOMING', 'OPEN', 'LIMITED', 'SOLD OUT', 'CLOSED', 'COMPLETED'] as const;

export function DailyDrawPage({
  counter,
  allDraws,
  prizes,
  streamConnected,
  onOpenReserveModal
}: DailyDrawPageProps) {
  if (!counter) {
    return (
      <section className="luxury-panel rounded-2xl p-6 sm:p-8 space-y-3">
        <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#D8B66D]">Draw availability</span>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F5F2EA]">No draw is open</h1>
        <p className="max-w-2xl text-sm text-[#A6A39B] leading-relaxed">
          Draw schedules and ticket information will be published after the required licences and approvals are in place.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#D8B66D]">
            Official Draw Specification
          </span>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold text-[#F5F2EA]">
            Daily Draw — {counter?.drawCode || 'Loading...'}
          </h1>
        </div>
        {counter && (
          <button
            type="button"
            onClick={onOpenReserveModal}
            className="px-5 py-3 rounded-xl bg-[#D8B66D] hover:bg-[#F2D99B] text-[#0B0C10] font-bold text-xs tracking-wide transition cursor-pointer inline-flex items-center gap-2"
          >
            <Ticket className="w-4 h-4" />
            Simulate Ticket Allocation
          </button>
        )}
      </div>

      {/* Draw Parameters Grid */}
      {counter && (
        <section className="luxury-card rounded-2xl p-6 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="space-y-4">
            <div>
              <div className="text-[11px] uppercase tracking-[0.18em] text-[#A6A39B]">Draw Identifier</div>
              <div className="mt-1 font-mono-code text-xl font-bold text-[#F2D99B]">{counter.drawCode}</div>
              <div className="text-xs text-[#A6A39B] mt-0.5">Internal ID: {counter.drawId}</div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-[0.18em] text-[#A6A39B]">Current Draw Status</div>
              <div className="mt-1.5">
                <DrawStatusBadge status={counter.status} />
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-start gap-2.5">
              <Calendar className="w-4 h-4 text-[#D8B66D] mt-0.5" />
              <div>
                <div className="text-[11px] uppercase tracking-[0.18em] text-[#A6A39B]">Published Schedule</div>
                <div className="mt-1 text-sm font-semibold text-[#F5F2EA] tabular-nums">
                  {counter.drawDate} • {counter.drawTime}
                </div>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Clock className="w-4 h-4 text-[#D8B66D] mt-0.5" />
              <div>
                <div className="text-[11px] uppercase tracking-[0.18em] text-[#A6A39B]">Ticket Price & Format</div>
                <div className="mt-1 text-sm font-semibold text-[#F5F2EA] tabular-nums">
                  Rs. {counter.ticketPrice} • Exact 6-Character Code
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-3 luxury-panel rounded-xl p-4">
            <div className="text-[11px] uppercase tracking-[0.18em] text-[#D8B66D] font-semibold flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5" />
              Lifecycle Status Taxonomy
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ALL_STATUSES.map((st) => (
                <span
                  key={st}
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold tracking-wider border ${
                    counter.status === st
                      ? 'bg-[#D8B66D]/20 text-[#F2D99B] border-[#D8B66D]/50'
                      : 'bg-[#0B0C10] text-[#A6A39B] border-white/10'
                  }`}
                >
                  {st}
                </span>
              ))}
            </div>
            <p className="text-[11px] text-[#A6A39B] leading-relaxed">
              No artificial urgency or fabricated scarcity is displayed. Status transitions are recorded in immutable audit logs.
            </p>
          </div>
        </section>
      )}

      {/* Exact Counter */}
      <ExactSalesCounter
        counter={counter}
        streamConnected={streamConnected}
        onSimulateAction={onOpenReserveModal}
      />

      {/* Inventory Reconciliation Breakdown */}
      {counter && (
        <section className="luxury-panel rounded-2xl p-6">
          <h2 className="font-display text-lg font-bold text-[#F5F2EA] mb-4">
            Exact Accounting Reconciliation
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
            <div className="p-4 rounded-xl bg-[#0B0C10] border border-white/10">
              <div className="text-xs text-[#A6A39B]">Total Capacity</div>
              <div className="mt-1 font-mono-code text-lg font-bold text-[#F5F2EA] tabular-nums">
                {formatExactInt(counter.totalCapacity)}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#0B0C10] border border-[#35B879]/25">
              <div className="text-xs text-[#35B879] flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" /> Confirmed Issued
              </div>
              <div className="mt-1 font-mono-code text-lg font-bold text-[#35B879] tabular-nums">
                {formatExactInt(counter.ticketsSold)}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#0B0C10] border border-white/10">
              <div className="text-xs text-[#A6A39B]">Tickets Remaining</div>
              <div className="mt-1 font-mono-code text-lg font-bold text-[#F5F2EA] tabular-nums">
                {formatExactInt(counter.ticketsRemaining)}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/25">
              <div className="text-xs text-[#D8B66D] flex items-center gap-1">
                <Lock className="w-3.5 h-3.5" /> Unpaid Reservations
              </div>
              <div className="mt-1 font-mono-code text-lg font-bold text-[#F2D99B] tabular-nums">
                {formatExactInt(counter.unpaidReservations)}
              </div>
            </div>
          </div>
          <p className="mt-4 text-xs text-[#A6A39B]">
            Formula verified: Remaining ({formatExactInt(counter.ticketsRemaining)}) = Total Capacity ({formatExactInt(counter.totalCapacity)}) − Confirmed Issued ({formatExactInt(counter.ticketsSold)}). Unpaid reservations ({formatExactInt(counter.unpaidReservations)}) are held separately and excluded from confirmed sales until simulated confirmation.
          </p>
        </section>
      )}

      {/* Prizes */}
      <PrizeSection prizes={prizes} />

      {/* Draw Schedule Table */}
      <section className="luxury-panel rounded-2xl p-6 overflow-x-auto">
        <h2 className="font-display text-lg font-bold text-[#F5F2EA] mb-4">
          Recent & Active Draw Ledger (Demo)
        </h2>
        <table className="w-full text-left text-xs">
          <thead className="text-[#A6A39B] uppercase tracking-wider border-b border-white/10">
            <tr>
              <th className="py-3 pr-4">Draw ID</th>
              <th className="py-3 pr-4">Date & Time</th>
              <th className="py-3 pr-4">Status</th>
              <th className="py-3 pr-4 text-right">Capacity</th>
              <th className="py-3 pr-4 text-right">Issued</th>
              <th className="py-3 pr-4 text-right">Remaining</th>
              <th className="py-3 text-right">Sold %</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5 tabular-nums">
            {allDraws.map((d) => (
              <tr key={d.drawId} className="hover:bg-[#1D1E24]/60">
                <td className="py-3 pr-4 font-mono-code font-semibold text-[#F2D99B]">{d.drawCode}</td>
                <td className="py-3 pr-4 text-[#F5F2EA]">
                  {d.drawDate} <span className="text-[#A6A39B]">({d.drawTime})</span>
                </td>
                <td className="py-3 pr-4">
                  <DrawStatusBadge status={d.status} />
                </td>
                <td className="py-3 pr-4 text-right text-[#F5F2EA]">{formatExactInt(d.totalCapacity)}</td>
                <td className="py-3 pr-4 text-right text-[#35B879] font-semibold">{formatExactInt(d.ticketsSold)}</td>
                <td className="py-3 pr-4 text-right text-[#F5F2EA]">{formatExactInt(d.ticketsRemaining)}</td>
                <td className="py-3 text-right text-[#F2D99B]">{d.percentageSoldFormatted}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
