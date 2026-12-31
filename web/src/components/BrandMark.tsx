import React from 'react';
import { DrawStatus } from '../types';

export function BrandLogo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const iconSize = size === 'sm' ? 28 : size === 'lg' ? 42 : 34;
  return (
    <div className="flex items-center gap-3 select-none">
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <rect x="2" y="2" width="36" height="36" rx="9" fill="#15161B" stroke="#D8B66D" strokeWidth="1.5" />
        <path
          d="M14 11V26.5H27"
          stroke="#F2D99B"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="26.5" cy="14" r="3" fill="#D8B66D" />
        <path d="M26.5 8.5V10.5M26.5 17.5V19.5M21 14H23M30 14H32" stroke="#D8B66D" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
      <div className="leading-tight">
        <div className="font-display text-lg md:text-xl font-bold tracking-[0.22em] text-[#F5F2EA]">
          LUCKORA
        </div>
        <div className="text-[10px] tracking-[0.26em] uppercase text-[#D8B66D] font-medium">
          Your Day. Your Chance.
        </div>
      </div>
    </div>
  );
}

export function DrawStatusBadge({ status }: { status: DrawStatus | string }) {
  const palette: Record<string, string> = {
    OPEN: 'bg-[#35B879]/15 text-[#35B879] border-[#35B879]/35',
    LIMITED: 'bg-[#D8B66D]/15 text-[#F2D99B] border-[#D8B66D]/40',
    UPCOMING: 'bg-[#A6A39B]/15 text-[#F5F2EA] border-[#A6A39B]/30',
    'SOLD OUT': 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    CLOSED: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30',
    COMPLETED: 'bg-[#D8B66D]/10 text-[#D8B66D] border-[#D8B66D]/30'
  };
  const cls = palette[status] || palette.UPCOMING;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-wider uppercase border ${cls}`}>
      {status === 'OPEN' && <span className="w-1.5 h-1.5 rounded-full bg-[#35B879] live-dot" />}
      {status}
    </span>
  );
}

export function PrototypeDisclaimerBanner() {
  const productionPrelaunch = import.meta.env.PROD;
  return (
    <div className="bg-[#15161B] border-b border-[#D8B66D]/20 text-[11px] md:text-xs text-[#A6A39B]">
      <div className="max-w-7xl mx-auto px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded bg-[#D8B66D]/15 border border-[#D8B66D]/40 text-[#F2D99B] font-semibold tracking-wider uppercase text-[10px]">
            {productionPrelaunch ? 'PRE-LAUNCH' : 'DEVELOPMENT PREVIEW'}
          </span>
          <span>
            {productionPrelaunch
              ? 'Account services are available. Draws, ticket sales, ticket issuance, and prize claims are not available before licensing.'
              : 'Local development data is simulated. Do not use it for real transactions, tickets, or results.'}
          </span>
        </div>
        <span className="text-[#D8B66D] font-medium tracking-wide hidden sm:inline">
          {productionPrelaunch ? 'ACCOUNT SERVICES ONLY' : 'LOCAL SIMULATION'}
        </span>
      </div>
    </div>
  );
}
