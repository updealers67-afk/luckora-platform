import React from 'react';
import { Award, Crown, Medal, Shield } from 'lucide-react';
import { PrizeItem } from '../types';

export function PrizeSection({ prizes }: { prizes: PrizeItem[] }) {
  if (prizes.length === 0) {
    return (
      <section aria-label="Prize Information" className="luxury-panel rounded-2xl p-5 sm:p-7">
        <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#D8B66D]">Prize information</span>
        <h2 className="mt-1 font-display text-xl font-bold text-[#F5F2EA]">Not published yet</h2>
        <p className="mt-2 text-sm text-[#A6A39B] leading-relaxed">
          Prize details will be published only after required licences, terms, and approvals are confirmed.
        </p>
      </section>
    );
  }

  const getTierStyle = (tier: PrizeItem['tier']) => {
    if (tier === 'FIRST') {
      return {
        border: 'border-[#D8B66D]/50',
        badge: 'bg-[#D8B66D]/15 text-[#F2D99B] border-[#D8B66D]/40',
        accent: 'text-[#F2D99B]',
        glow: 'radial-gradient(circle at top right, rgba(216,182,109,0.22), transparent 60%)',
        Icon: Crown
      };
    }
    if (tier === 'SECOND') {
      return {
        border: 'border-slate-300/35',
        badge: 'bg-slate-300/10 text-slate-200 border-slate-300/30',
        accent: 'text-slate-200',
        glow: 'radial-gradient(circle at top right, rgba(203,213,225,0.14), transparent 60%)',
        Icon: Award
      };
    }
    return {
      border: 'border-[#CD8C52]/40',
      badge: 'bg-[#CD8C52]/15 text-[#E5AD79] border-[#CD8C52]/35',
      accent: 'text-[#E5AD79]',
      glow: 'radial-gradient(circle at top right, rgba(205,140,82,0.16), transparent 60%)',
      Icon: Medal
    };
  };

  return (
    <section aria-label="Prize Tiers" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#D8B66D]">
            Prize Architecture
          </span>
          <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#F5F2EA]">
            Three Distinguished Draw Tiers
          </h2>
        </div>
        <div className="flex items-center gap-2 text-xs text-[#A6A39B] bg-[#15161B] border border-[#D8B66D]/15 px-3 py-2 rounded-xl">
          <Shield className="w-4 h-4 text-[#D8B66D] shrink-0" />
          <span>Actual prize gifts & values require legal approval before publication.</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {prizes.map((prize) => {
          const style = getTierStyle(prize.tier);
          const Icon = style.Icon;
          return (
            <div
              key={prize.id}
              className={`rounded-2xl bg-[#1D1E24] border ${style.border} p-6 relative overflow-hidden shadow-xl transition hover:-translate-y-0.5`}
              style={{ backgroundImage: style.glow }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold tracking-[0.2em] border ${style.badge}`}>
                  {prize.tierLabel}
                </span>
                <Icon className={`w-6 h-6 ${style.accent}`} />
              </div>

              <h3 className={`mt-5 font-display text-2xl font-bold ${style.accent}`}>
                {prize.title}
              </h3>
              <p className="mt-1 text-sm font-medium text-[#F5F2EA]">{prize.subtitle}</p>
              <p className="mt-3 text-xs leading-relaxed text-[#A6A39B]">
                {prize.description}
              </p>

              <div className="mt-5 pt-4 border-t border-white/10">
                <div className="text-[10px] uppercase tracking-[0.18em] text-[#A6A39B]">
                  Valuation & Approval Status
                </div>
                <div className="mt-1 text-xs font-semibold text-[#F2D99B]">
                  {prize.displayValue}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
