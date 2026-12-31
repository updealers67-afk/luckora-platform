import React, { useState } from 'react';
import { CheckCircle2, Search, ShieldCheck, Trophy } from 'lucide-react';
import { apiFetch, formatDateTime } from '../api';
import { DrawResultItem } from '../types';

export function ResultsPage({ results }: { results: DrawResultItem[] }) {
  const [lookupCode, setLookupCode] = useState('');
  const [lookupResult, setLookupResult] = useState<any>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);

  const latest = results[0] || null;

  if (import.meta.env.PROD && !latest) {
    return (
      <section className="luxury-panel rounded-2xl p-6 sm:p-8 space-y-3">
        <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#D8B66D]">Results</span>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F5F2EA]">No results published</h1>
        <p className="max-w-2xl text-sm text-[#A6A39B] leading-relaxed">
          Ticket verification and results will be available after licensed draws begin. LUCKORA does not have active tickets or results at this time.
        </p>
      </section>
    );
  }

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = lookupCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(cleaned)) {
      setLookupError('Enter an exact 6-character alphanumeric ticket code (e.g., A7K294).');
      setLookupResult(null);
      return;
    }
    setSearching(true);
    setLookupError(null);
    try {
      const data = await apiFetch<any>(`/api/tickets/verify/${encodeURIComponent(cleaned)}`);
      setLookupResult(data);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Verification failed');
      setLookupResult(null);
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#D8B66D]">
            Verified Draw Outcomes
          </span>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold text-[#F5F2EA]">
            Draw Results &amp; Verification
          </h1>
        </div>
        <div className="px-3 py-1.5 rounded-xl bg-[#15161B] border border-[#D8B66D]/25 text-xs text-[#F2D99B]">
          DEMO ONLY • Verified Simulated Results Only
        </div>
      </div>

      {/* Latest Verified Draw Result */}
      {latest && (
        <section className="luxury-card rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="font-mono-code text-lg font-bold text-[#F2D99B]">{latest.drawCode}</span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#35B879]/15 border border-[#35B879]/35 text-[#35B879] text-[11px] font-semibold">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {latest.verificationStatus}
                </span>
              </div>
              <div className="mt-1 text-xs text-[#A6A39B]">
                Draw Date: <strong className="text-[#F5F2EA]">{latest.drawDate}</strong> • Published:{' '}
                <strong className="text-[#F5F2EA] tabular-nums">{formatDateTime(latest.publishedAt)}</strong> • Verified by:{' '}
                <strong className="text-[#F5F2EA]">{latest.verifiedBy}</strong>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-xl bg-[#0B0C10] border border-[#D8B66D]/50 p-5">
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#D8B66D] flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5" /> First Winning Ticket
              </div>
              <div className="mt-3 font-mono-code text-3xl font-bold tracking-[0.2em] text-[#F2D99B] tabular-nums">
                {latest.firstWinningTicket}
              </div>
              <div className="mt-1 text-[11px] text-[#A6A39B]">Grand Prize Tier (Simulated)</div>
            </div>

            <div className="rounded-xl bg-[#0B0C10] border border-slate-300/35 p-5">
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-300">
                Second Winning Ticket
              </div>
              <div className="mt-3 font-mono-code text-3xl font-bold tracking-[0.2em] text-slate-100 tabular-nums">
                {latest.secondWinningTicket}
              </div>
              <div className="mt-1 text-[11px] text-[#A6A39B]">Special Prize Tier (Simulated)</div>
            </div>

            <div className="rounded-xl bg-[#0B0C10] border border-[#CD8C52]/40 p-5">
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#E5AD79]">
                Third Winning Ticket
              </div>
              <div className="mt-3 font-mono-code text-3xl font-bold tracking-[0.2em] text-[#E5AD79] tabular-nums">
                {latest.thirdWinningTicket}
              </div>
              <div className="mt-1 text-[11px] text-[#A6A39B]">Third Prize Tier (Simulated)</div>
            </div>
          </div>
        </section>
      )}

      {/* 6-Character & QR Verification Lookup */}
      <section className="luxury-panel rounded-2xl p-6">
        <h2 className="font-display text-xl font-bold text-[#F5F2EA]">
          Verify 6-Character Ticket Authenticity
        </h2>
        <p className="mt-1 text-xs text-[#A6A39B]">
          Verify any simulated 6-character code (for example: <code className="text-[#F2D99B]">A7K294</code>,{' '}
          <code className="text-[#F2D99B]">B3M821</code>, <code className="text-[#F2D99B]">X9P416</code>,{' '}
          <code className="text-[#F2D99B]">C5R702</code>).
        </p>

        <form onSubmit={handleVerify} className="mt-4 flex flex-wrap gap-3">
          <input
            type="text"
            maxLength={6}
            value={lookupCode}
            onChange={(e) => setLookupCode(e.target.value.toUpperCase())}
            placeholder="Enter 6-char code (e.g. A7K294)"
            aria-label="6-character ticket code"
            className="flex-1 min-w-[220px] px-4 py-3 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/30 text-[#F5F2EA] font-mono-code tracking-[0.2em] uppercase focus:outline-none focus:border-[#F2D99B]"
          />
          <button
            type="submit"
            disabled={searching}
            className="px-6 py-3 rounded-xl bg-[#D8B66D] hover:bg-[#F2D99B] text-[#0B0C10] font-bold text-xs tracking-wide transition cursor-pointer inline-flex items-center gap-2"
          >
            <Search className="w-4 h-4" />
            {searching ? 'Checking...' : 'Verify Ticket'}
          </button>
        </form>

        {lookupError && (
          <div className="mt-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
            {lookupError}
          </div>
        )}

        {lookupResult && (
          <div className="mt-4 p-4 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/30 text-xs space-y-2">
            {lookupResult.valid ? (
              <>
                <div className="flex items-center gap-2 text-[#35B879] font-semibold">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Valid Simulated Ticket Record ({lookupResult.ticket.ticketCode}) — {lookupResult.ticket.status}
                  </span>
                </div>
                <div className="text-[#A6A39B]">
                  Draw: <strong className="text-[#F5F2EA]">{lookupResult.ticket.drawCode}</strong> ({lookupResult.ticket.drawDate}) • Hash:{' '}
                  <code className="text-[#F2D99B]">{lookupResult.ticket.verificationHash}</code>
                </div>
                {lookupResult.prizeMatch && (
                  <div className="text-[#F2D99B] font-semibold">
                    Simulated Result Match: {lookupResult.prizeMatch} (Claims disabled in prototype mode)
                  </div>
                )}
              </>
            ) : (
              <div className="text-[#A6A39B]">{lookupResult.message}</div>
            )}
          </div>
        )}
      </section>

      {/* Previous Draw History */}
      <section className="luxury-panel rounded-2xl p-6 overflow-x-auto">
        <h2 className="font-display text-lg font-bold text-[#F5F2EA] mb-4">
          Verified Draw History (Simulated Prototype)
        </h2>
        <table className="w-full text-left text-xs">
          <thead className="text-[#A6A39B] uppercase tracking-wider border-b border-white/10">
            <tr>
              <th className="py-3 pr-4">Draw Date</th>
              <th className="py-3 pr-4">Draw ID</th>
              <th className="py-3 pr-4">1st Prize</th>
              <th className="py-3 pr-4">2nd Prize</th>
              <th className="py-3 pr-4">3rd Prize</th>
              <th className="py-3 pr-4">Verification</th>
              <th className="py-3">Published Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5 tabular-nums">
            {results.map((r) => (
              <tr key={r.id} className="hover:bg-[#1D1E24]/60">
                <td className="py-3 pr-4 text-[#F5F2EA]">{r.drawDate}</td>
                <td className="py-3 pr-4 font-mono-code font-semibold text-[#D8B66D]">{r.drawCode}</td>
                <td className="py-3 pr-4 font-mono-code font-bold text-[#F2D99B] tracking-widest">{r.firstWinningTicket}</td>
                <td className="py-3 pr-4 font-mono-code text-slate-200 tracking-widest">{r.secondWinningTicket}</td>
                <td className="py-3 pr-4 font-mono-code text-[#E5AD79] tracking-widest">{r.thirdWinningTicket}</td>
                <td className="py-3 pr-4">
                  <span className="px-2 py-0.5 rounded-full bg-[#35B879]/15 text-[#35B879] border border-[#35B879]/30 text-[10px] font-semibold">
                    {r.verificationStatus}
                  </span>
                </td>
                <td className="py-3 text-[#A6A39B]">{formatDateTime(r.publishedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
