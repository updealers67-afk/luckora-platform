import React, { useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, Minus, Plus, ShieldCheck, Ticket, X } from 'lucide-react';
import { apiFetch, createIdempotencyKey } from '../api';
import { CounterSnapshot, DigitalTicket, UserProfile } from '../types';
import { DigitalTicketCard } from './DigitalTicketCard';

interface ReserveDemoModalProps {
  open: boolean;
  onClose: () => void;
  counter: CounterSnapshot | null;
  user: UserProfile | null;
  onRequireLogin: () => void;
  onCounterUpdated: (c: CounterSnapshot) => void;
  onTicketsChanged: () => void;
}

export function ReserveDemoModal({
  open,
  onClose,
  counter,
  user,
  onRequireLogin,
  onCounterUpdated,
  onTicketsChanged
}: ReserveDemoModalProps) {
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reservationId, setReservationId] = useState<string | null>(null);
  const [tickets, setTickets] = useState<DigitalTicket[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [ackChecked, setAckChecked] = useState(false);
  const [realPayBlockedMsg, setRealPayBlockedMsg] = useState<string | null>(null);

  const reserveIdemKeyRef = useRef<string>(createIdempotencyKey());
  const confirmIdemKeyRef = useRef<string>(createIdempotencyKey());

  if (!open || !counter) return null;

  const resetModal = () => {
    setQuantity(1);
    setReservationId(null);
    setTickets([]);
    setConfirmed(false);
    setAckChecked(false);
    setError(null);
    setRealPayBlockedMsg(null);
    reserveIdemKeyRef.current = createIdempotencyKey();
    confirmIdemKeyRef.current = createIdempotencyKey();
    onClose();
  };

  const handleQuantityChange = (next: number) => {
    const clamped = Math.min(10, Math.max(1, next));
    setQuantity(clamped);
    reserveIdemKeyRef.current = createIdempotencyKey();
  };

  const handleReserve = async () => {
    if (busy) return;
    if (!user) {
      onClose();
      onRequireLogin();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{
        reservation: { id: string };
        tickets: DigitalTicket[];
        counter: CounterSnapshot;
      }>('/api/tickets/reserve', {
        method: 'POST',
        headers: { 'Idempotency-Key': reserveIdemKeyRef.current },
        body: JSON.stringify({ drawId: counter.drawId, quantity })
      });
      setReservationId(res.reservation.id);
      setTickets(res.tickets);
      confirmIdemKeyRef.current = createIdempotencyKey();
      onCounterUpdated(res.counter);
      onTicketsChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reservation failed');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmSimulated = async () => {
    if (busy || !reservationId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{
        tickets: any[];
        counter: CounterSnapshot;
      }>('/api/tickets/confirm-simulated', {
        method: 'POST',
        headers: { 'Idempotency-Key': confirmIdemKeyRef.current },
        body: JSON.stringify({
          reservationId,
          simulatedAcknowledgement: ackChecked
        })
      });
      setTickets(
        res.tickets.map((t: any) => ({
          id: t.id,
          drawId: t.draw_id,
          drawCode: counter.drawCode,
          reservationId: t.reservation_id,
          ticketCode: t.ticket_code,
          status: t.status,
          price: t.price,
          qrPayload: t.qr_payload,
          verificationHash: t.verification_hash,
          isDemo: Boolean(t.is_demo),
          issuedAt: t.issued_at,
          createdAt: t.created_at
        }))
      );
      setConfirmed(true);
      onCounterUpdated(res.counter);
      onTicketsChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Confirmation failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRelease = async () => {
    if (busy || !reservationId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ counter: CounterSnapshot }>('/api/tickets/release', {
        method: 'POST',
        body: JSON.stringify({ reservationId })
      });
      onCounterUpdated(res.counter);
      onTicketsChanged();
      resetModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to release reservation');
    } finally {
      setBusy(false);
    }
  };

  const testRealPaymentBlocked = async () => {
    setRealPayBlockedMsg(null);
    try {
      await apiFetch('/api/payments/live-checkout', { method: 'POST' });
    } catch (err) {
      setRealPayBlockedMsg(err instanceof Error ? err.message : 'Blocked by prototype safeguard.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Reserve Demo Tickets"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm"
    >
      <div className="luxury-card w-full max-w-2xl rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <span className="text-[10px] font-bold tracking-[0.22em] uppercase text-[#D8B66D]">
              Prototype Atomic Allocation
            </span>
            <h3 className="font-display text-lg sm:text-xl font-bold text-[#F5F2EA] mt-0.5">
              {confirmed
                ? 'Simulated Tickets Confirmed (DEMO ONLY)'
                : reservationId
                  ? 'Atomic Reservation Held (Unpaid)'
                  : `Reserve Demo Tickets — ${counter.drawCode}`}
            </h3>
          </div>
          <button
            type="button"
            onClick={resetModal}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#15161B] text-[#A6A39B] hover:text-[#F5F2EA] cursor-pointer shrink-0"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4 p-3 rounded-xl bg-[#15161B] border border-[#D8B66D]/25 text-xs text-[#A6A39B] flex items-start gap-2.5">
          <Lock className="w-4 h-4 text-[#D8B66D] shrink-0 mt-0.5" />
          <div>
            <strong className="text-[#F2D99B]">Legal Safeguard:</strong> Real-money payments and live ticket issuance are disabled. Duplicate taps and slow-network retries are protected by an idempotency key.
          </div>
        </div>

        {error && (
          <div className="mt-4 p-3 rounded-xl bg-red-500/10 border border-red-500/35 text-xs text-red-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {!reservationId && (
          <div className="mt-5 space-y-5">
            {!user && (
              <div className="p-3.5 rounded-xl bg-[#D8B66D]/10 border border-[#D8B66D]/30 text-xs text-[#F2D99B]">
                Sign in to your demo customer account to allocate unique 6-character simulated tickets.
              </div>
            )}
            <div className="luxury-panel rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs text-[#A6A39B]">Quantity (1–10 demo tickets)</div>
                  <div className="text-lg font-bold text-[#F5F2EA] tabular-nums mt-0.5">
                    Total: Rs. {(quantity * counter.ticketPrice).toLocaleString()} (Simulated)
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleQuantityChange(quantity - 1)}
                    aria-label="Decrease quantity"
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-[#0B0C10] border border-[#D8B66D]/25 flex items-center justify-center text-[#F5F2EA] cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="w-10 text-center font-mono-code font-bold text-base tabular-nums">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleQuantityChange(quantity + 1)}
                    aria-label="Increase quantity"
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-[#0B0C10] border border-[#D8B66D]/25 flex items-center justify-center text-[#F5F2EA] cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {[1, 2, 3, 5, 10].map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => handleQuantityChange(q)}
                    className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold tabular-nums transition cursor-pointer ${
                      quantity === q
                        ? 'bg-[#D8B66D] text-[#0B0C10]'
                        : 'bg-[#0B0C10] text-[#F5F2EA] border border-[#D8B66D]/20 hover:border-[#D8B66D]/50'
                    }`}
                  >
                    {q} {q === 1 ? 'Ticket' : 'Tickets'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-3">
              <button
                type="button"
                onClick={resetModal}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#15161B] text-[#A6A39B] hover:text-[#F5F2EA] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleReserve}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#D8B66D] hover:bg-[#F2D99B] text-[#0B0C10] text-xs font-bold tracking-wide transition cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                <Ticket className="w-4 h-4" />
                {user ? (busy ? 'Allocating...' : 'Create Atomic Reservation') : 'Sign In to Reserve'}
              </button>
            </div>
          </div>
        )}

        {reservationId && !confirmed && (
          <div className="mt-5 space-y-4">
            <div className="p-3 rounded-xl bg-[#15161B] border border-[#D8B66D]/20 text-xs text-[#A6A39B]">
              Notice: These {tickets.length} ticket(s) are currently counted under <strong className="text-[#F2D99B]">Unpaid Reservations</strong> and have NOT been added to <strong className="text-[#35B879]">Confirmed Tickets Sold</strong> yet.
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {tickets.map((t) => (
                <DigitalTicketCard key={t.id} ticket={{ ...t, drawCode: counter.drawCode }} />
              ))}
            </div>

            <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/25 text-xs text-[#F5F2EA] cursor-pointer">
              <input
                type="checkbox"
                checked={ackChecked}
                onChange={(e) => setAckChecked(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#D8B66D]"
              />
              <span>
                I acknowledge this is a <strong>DEMO ONLY</strong> simulation for legal review. No real money is charged and no statutory lottery ticket is issued.
              </span>
            </label>

            {realPayBlockedMsg && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200">
                {realPayBlockedMsg}
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleRelease}
                  className="min-h-[44px] px-3.5 rounded-xl bg-[#15161B] border border-white/10 text-xs text-[#A6A39B] hover:text-[#F5F2EA] cursor-pointer"
                >
                  Release Hold
                </button>
                <button
                  type="button"
                  onClick={testRealPaymentBlocked}
                  className="min-h-[44px] px-3.5 rounded-xl bg-[#15161B] border border-amber-500/30 text-xs text-amber-300/90 hover:bg-amber-500/10 cursor-pointer"
                >
                  Live Pay (Disabled)
                </button>
              </div>
              <button
                type="button"
                disabled={busy || !ackChecked}
                onClick={handleConfirmSimulated}
                className="min-h-[44px] px-5 rounded-xl bg-[#35B879] hover:bg-[#35B879]/90 text-[#0B0C10] text-xs font-bold tracking-wide transition cursor-pointer disabled:opacity-40 inline-flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                {busy ? 'Confirming...' : 'Simulate Confirmation & Issue Demo'}
              </button>
            </div>
          </div>
        )}

        {confirmed && (
          <div className="mt-5 space-y-4">
            <div className="p-3.5 rounded-xl bg-[#35B879]/15 border border-[#35B879]/35 text-xs text-[#35B879] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                Simulated issuance confirmed! Exact backend counter updated to{' '}
                <strong className="tabular-nums">{counter.ticketsSold.toLocaleString()}</strong> sold ({counter.percentageSoldFormatted}).
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {tickets.map((t) => (
                <DigitalTicketCard key={t.id} ticket={t} />
              ))}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={resetModal}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#D8B66D] text-[#0B0C10] text-xs font-bold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
