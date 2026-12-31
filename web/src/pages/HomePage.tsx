import React from 'react';
import { ArrowRight, Calendar, Clock, ShieldCheck, Sparkles, Ticket } from 'lucide-react';
import { CounterSnapshot, DigitalTicket, PrizeItem } from '../types';
import { ExactSalesCounter } from '../components/ExactSalesCounter';
import { PrizeSection } from '../components/PrizeSection';
import { DigitalTicketCard } from '../components/DigitalTicketCard';
import { DrawStatusBadge } from '../components/BrandMark';
import { formatExactInt } from '../api';

interface HomePageProps {
  counter: CounterSnapshot | null;
  prizes: PrizeItem[];
  streamConnected: boolean;
  sampleTicket: DigitalTicket | null;
  onNavigate: (page: string) => void;
  onOpenReserveModal: () => void;
}

export function HomePage({
  counter,
  prizes,
  streamConnected,
  sampleTicket,
  onNavigate,
  onOpenReserveModal
}: HomePageProps) {
  if (!counter) {
    return (
      <div className="space-y-8 sm:space-y-10">
        <section className="relative rounded-3xl bg-[#15161B] border border-[#D8B66D]/20 p-6 sm:p-10 lg:p-12 overflow-hidden">
          <div
            className="pointer-events-none absolute -top-32 -left-32 w-96 h-96 rounded-full opacity-15"
            style={{ background: 'radial-gradient(circle, #D8B66D 0%, transparent 70%)' }}
          />
          <div className="relative z-10 max-w-3xl space-y-6">
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#D8B66D]/15 border border-[#D8B66D]/40 text-[#F2D99B] text-[11px] font-bold tracking-[0.2em] uppercase">
              LUCKORA Account Services
            </span>
            <div>
              <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-wide text-[#F5F2EA] leading-tight">
                We&apos;re preparing for launch.
              </h1>
              <p className="mt-4 text-sm sm:text-base text-[#A6A39B] max-w-2xl leading-relaxed">
                Create an account or contact our support team. Draws, tickets, payments, and prizes will appear only after the required licences and approvals are in place.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="px-6 py-3.5 rounded-xl bg-[#D8B66D] hover:bg-[#F2D99B] text-[#0B0C10] font-bold text-sm tracking-wide transition cursor-pointer"
              >
                Create or access account
              </button>
              <button
                type="button"
                onClick={() => onNavigate('support')}
                className="px-5 py-3.5 rounded-xl bg-[#1D1E24] hover:bg-[#1D1E24]/80 border border-[#D8B66D]/30 text-[#F5F2EA] font-semibold text-sm transition cursor-pointer"
              >
                Contact support
              </button>
            </div>
          </div>
        </section>
        <section className="luxury-panel rounded-2xl p-5 sm:p-7">
          <h2 className="font-display text-xl font-bold text-[#F5F2EA]">What&apos;s available now</h2>
          <p className="mt-2 text-sm text-[#A6A39B] leading-relaxed">
            Account registration, email verification, password recovery, profile settings, and support are available. Ticket and prize activity will start only after licensing.
          </p>
        </section>
      </div>
    );
  }

  const previewTicket: DigitalTicket = sampleTicket || {
    id: 'tkt_demo_01',
    drawId: counter?.drawId || 'draw_2026_12_05',
    drawCode: counter?.drawCode || 'LK-2026-1205',
    ticketCode: 'A7K294',
    status: 'ISSUED_DEMO',
    price: 40,
    qrPayload: JSON.stringify({
      brand: 'LUCKORA',
      mode: 'DEMO_ONLY',
      ticketId: 'tkt_demo_01',
      drawId: counter?.drawId || 'draw_2026_12_05',
      code: 'A7K294'
    }),
    verificationHash: '8F2A91D4C03E7B11',
    isDemo: true,
    issuedAt: new Date().toISOString(),
    createdAt: new Date().toISOString()
  };

  return (
    <div className="space-y-12 md:space-y-16">
      {/* Hero Section */}
      <section className="relative rounded-3xl bg-[#15161B] border border-[#D8B66D]/20 p-6 sm:p-10 lg:p-12 overflow-hidden">
        <div
          className="pointer-events-none absolute -top-32 -left-32 w-96 h-96 rounded-full opacity-15"
          style={{ background: 'radial-gradient(circle, #D8B66D 0%, transparent 70%)' }}
        />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center relative z-10">
          <div className="lg:col-span-7 space-y-6">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#D8B66D]/15 border border-[#D8B66D]/40 text-[#F2D99B] text-[11px] font-bold tracking-[0.2em] uppercase">
                <Sparkles className="w-3.5 h-3.5" />
                Development Preview
              </span>
              {counter && <DrawStatusBadge status={counter.status} />}
            </div>

            <div>
              <h1 className="font-display text-3xl sm:text-5xl lg:text-6xl font-bold tracking-wide text-[#F5F2EA] leading-[1.08]">
                TODAY&apos;S DAILY DRAW
              </h1>
              <p className="mt-3 text-lg sm:text-xl font-medium tracking-[0.14em] uppercase text-[#D8B66D]">
                Your Day. Your Chance.
              </p>
              <p className="mt-4 text-sm sm:text-base text-[#A6A39B] max-w-2xl leading-relaxed">
                Precision-engineered daily draw architecture combining verifiable inventory accounting, atomic 6-character ticket allocation, and immutable audit trails—presented for Sri Lankan regulatory and legal review.
              </p>
            </div>

            {/* Key Specifications Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <div className="luxury-card rounded-xl p-3.5">
                <div className="text-[10px] uppercase tracking-[0.16em] text-[#A6A39B]">Starting Price</div>
                <div className="mt-1 text-lg font-bold text-[#F2D99B] tabular-nums">
                  Rs. {counter?.ticketPrice ?? 40}
                </div>
              </div>
              <div className="luxury-card rounded-xl p-3.5">
                <div className="text-[10px] uppercase tracking-[0.16em] text-[#A6A39B]">Daily Capacity</div>
                <div className="mt-1 text-lg font-bold text-[#F5F2EA] tabular-nums">
                  {counter ? formatExactInt(counter.totalCapacity) : '500,000'}
                </div>
              </div>
              <div className="luxury-card rounded-xl p-3.5">
                <div className="text-[10px] uppercase tracking-[0.16em] text-[#A6A39B] flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-[#D8B66D]" /> Draw Date
                </div>
                <div className="mt-1 text-sm font-semibold text-[#F5F2EA] tabular-nums">
                  {counter?.drawDate || '2026-12-05'}
                </div>
              </div>
              <div className="luxury-card rounded-xl p-3.5">
                <div className="text-[10px] uppercase tracking-[0.16em] text-[#A6A39B] flex items-center gap-1">
                  <Clock className="w-3 h-3 text-[#D8B66D]" /> Draw Time
                </div>
                <div className="mt-1 text-sm font-semibold text-[#F5F2EA] tabular-nums">
                  {counter?.drawTime || '20:30 SLST'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={onOpenReserveModal}
                className="px-6 py-3.5 rounded-xl bg-[#D8B66D] hover:bg-[#F2D99B] text-[#0B0C10] font-bold text-sm tracking-wide transition cursor-pointer inline-flex items-center gap-2 shadow-lg shadow-[#D8B66D]/15"
              >
                <Ticket className="w-4 h-4" />
                Simulate Demo Ticket
              </button>
              <button
                type="button"
                onClick={() => onNavigate('daily-draw')}
                className="px-5 py-3.5 rounded-xl bg-[#1D1E24] hover:bg-[#1D1E24]/80 border border-[#D8B66D]/30 text-[#F5F2EA] font-semibold text-sm transition cursor-pointer inline-flex items-center gap-2"
              >
                Inspect Daily Draw
                <ArrowRight className="w-4 h-4 text-[#D8B66D]" />
              </button>
            </div>
          </div>

          {/* Digital Ticket Showcase */}
          <div className="lg:col-span-5">
            <div className="mb-2.5 flex items-center justify-between text-xs text-[#A6A39B]">
              <span className="uppercase tracking-[0.18em] text-[#D8B66D] font-semibold">
                Digital Ticket Standard
              </span>
              <span className="flex items-center gap-1 text-[#35B879]">
                <ShieldCheck className="w-3.5 h-3.5" /> DB Unique 6-Char
              </span>
            </div>
            <DigitalTicketCard ticket={previewTicket} onVerify={() => onNavigate('results')} />
          </div>
        </div>
      </section>

      {/* Centerpiece Exact Ticket Sales Counter */}
      <ExactSalesCounter
        counter={counter}
        streamConnected={streamConnected}
        onSimulateAction={onOpenReserveModal}
      />

      {/* Three Luxury Prize Cards */}
      <PrizeSection prizes={prizes} />
    </div>
  );
}
