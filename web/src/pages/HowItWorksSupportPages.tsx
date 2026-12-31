import React, { useState } from 'react';
import { Database, HelpCircle, KeyRound, Lock, QrCode, Scale, Send, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../api';
import { SupportTicketItem, UserProfile } from '../types';

export function HowItWorksPage() {
  if (import.meta.env.PROD) {
    return (
      <section className="luxury-panel rounded-2xl p-6 sm:p-8 space-y-3">
        <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#D8B66D]">Launch information</span>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F5F2EA]">How LUCKORA works</h1>
        <p className="max-w-2xl text-sm text-[#A6A39B] leading-relaxed">
          LUCKORA account services are available now. Draw schedules, ticket purchases, results, and prizes will be published only after the required licences and approvals are confirmed.
        </p>
      </section>
    );
  }

  const pillars = [
    {
      icon: Database,
      title: '1. Exact Capacity & Inventory Ledger',
      body: 'Every daily draw has an explicit capacity of 500,000 tickets starting at Rs. 40. Confirmed issued tickets and unpaid reservations are accounted for separately. Remaining tickets equal Total Capacity minus Confirmed Issued Tickets.'
    },
    {
      icon: KeyRound,
      title: '2. Atomic Reservation & 6-Char Allocation',
      body: 'Tickets use an exact 6-character alphanumeric code enforced with a database-level UNIQUE(draw_id, ticket_code) constraint. Reservations execute inside atomic transactions to prevent duplicate allocation or overselling.'
    },
    {
      icon: QrCode,
      title: '3. QR Integrity & Verifiable Results',
      body: 'Each digital pass embeds its Draw ID, Ticket ID, 6-character code, and cryptographic verification hash in a scannable QR code. Only verified results are published with immutable audit timestamps.'
    },
    {
      icon: Scale,
      title: '4. Sri Lankan Legal & Prototype Safeguards',
      body: 'Until statutory Sri Lankan lottery authorizations and payment-acquirer approvals are obtained, real-money checkout, live ticket issuance, and real prize claims are disabled across backend, web, and Android.'
    }
  ];

  return (
    <div className="space-y-10">
      <div>
        <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#D8B66D]">
          Architecture &amp; Compliance
        </span>
        <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold text-[#F5F2EA]">
          How LUCKORA Works
        </h1>
        <p className="mt-2 text-sm text-[#A6A39B] max-w-2xl">
          Designed with institutional fintech controls—zero rounded approximations, strict separation of unpaid holds, and immutable draw auditability.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {pillars.map((p) => {
          const Icon = p.icon;
          return (
            <div key={p.title} className="luxury-card rounded-2xl p-6 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-[#15161B] border border-[#D8B66D]/30 flex items-center justify-center text-[#D8B66D]">
                <Icon className="w-5 h-5" />
              </div>
              <h2 className="font-display text-lg font-bold text-[#F5F2EA]">{p.title}</h2>
              <p className="text-xs sm:text-sm text-[#A6A39B] leading-relaxed">{p.body}</p>
            </div>
          );
        })}
      </div>

      <div className="luxury-panel rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Lock className="w-5 h-5 text-[#D8B66D] shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-semibold text-[#F5F2EA]">Production Readiness Gate</div>
            <p className="text-xs text-[#A6A39B] mt-0.5">
              Payment verification before ticket issuance is architecturally wired and locked in prototype mode until regulatory clearance.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#35B879]/15 border border-[#35B879]/30 text-[#35B879] text-xs font-semibold">
          <ShieldCheck className="w-4 h-4" /> Audit Integrity Active
        </span>
      </div>
    </div>
  );
}

export function SupportPage({
  user,
  supportTickets,
  onSubmitted,
  onRequireLogin
}: {
  user: UserProfile | null;
  supportTickets: SupportTicketItem[];
  onSubmitted: () => void;
  onRequireLogin: () => void;
}) {
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireLogin();
      return;
    }
    setBusy(true);
    setStatusMsg(null);
    try {
      await apiFetch('/api/account/support', {
        method: 'POST',
        body: JSON.stringify({ subject, message })
      });
      setSubject('');
      setMessage('');
      setStatusMsg('Your support request was received.');
      onSubmitted();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to submit inquiry.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#D8B66D]">
          Customer &amp; Compliance Desk
        </span>
        <h1 className="mt-1 font-display text-3xl font-bold text-[#F5F2EA]">Support Centre</h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleSubmit} className="lg:col-span-7 luxury-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F5F2EA]">
            <HelpCircle className="w-4 h-4 text-[#D8B66D]" />
            <span>Submit Inquiry</span>
          </div>
          {!user && (
            <div className="p-3 rounded-xl bg-[#D8B66D]/10 border border-[#D8B66D]/30 text-xs text-[#F2D99B]">
              Sign in to submit and track support requests in your account.
            </div>
          )}
          <div>
            <label className="block text-xs text-[#A6A39B] mb-1.5">Subject</label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Tell us how we can help"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/25 text-sm text-[#F5F2EA] focus:outline-none focus:border-[#D8B66D]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A6A39B] mb-1.5">Message</label>
            <textarea
              required
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe your inquiry..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/25 text-sm text-[#F5F2EA] focus:outline-none focus:border-[#D8B66D]"
            />
          </div>
          {statusMsg && <div className="text-xs text-[#35B879]">{statusMsg}</div>}
          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2.5 rounded-xl bg-[#D8B66D] hover:bg-[#F2D99B] text-[#0B0C10] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            {user ? (busy ? 'Submitting...' : 'Send Support Request') : 'Sign In to Submit'}
          </button>
        </form>

        <div className="lg:col-span-5 luxury-panel rounded-2xl p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-[#F5F2EA]">Your Support Threads</h2>
          {supportTickets.length === 0 ? (
            <p className="text-xs text-[#A6A39B]">No support requests recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {supportTickets.map((t) => (
                <div key={t.id} className="p-3.5 rounded-xl bg-[#0B0C10] border border-white/10 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#F5F2EA]">{t.subject}</span>
                    <span className="px-2 py-0.5 rounded bg-[#D8B66D]/15 text-[#F2D99B] text-[10px] font-semibold">
                      {t.status}
                    </span>
                  </div>
                  <p className="text-xs text-[#A6A39B]">{t.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
