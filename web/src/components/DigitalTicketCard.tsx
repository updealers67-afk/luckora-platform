import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { CheckCircle2, Clock, ShieldAlert } from 'lucide-react';
import { DigitalTicket } from '../types';
import { formatDateTime } from '../api';

export function DigitalTicketCard({
  ticket,
  onVerify,
  onConfirmReservation,
  onReleaseReservation,
  actionBusy = false
}: {
  ticket: DigitalTicket;
  onVerify?: (code: string, drawId: string) => void;
  onConfirmReservation?: (reservationId: string) => void;
  onReleaseReservation?: (reservationId: string) => void;
  actionBusy?: boolean;
}) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(ticket.qrPayload, {
      width: 180,
      margin: 1,
      color: {
        dark: '#D8B66D',
        light: '#0B0C10'
      }
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [ticket.qrPayload]);

  const isIssued = ticket.status === 'ISSUED_DEMO';
  const isReserved = ticket.status === 'RESERVED';

  return (
    <article className="relative rounded-2xl bg-[#0B0C10] border border-[#D8B66D]/55 p-4 sm:p-5 shadow-[0_18px_45px_-16px_rgba(216,182,109,0.22)] overflow-hidden transition hover:border-[#F2D99B]/80">
      <div className="pointer-events-none absolute top-3 right-3 px-2.5 py-0.5 rounded border border-[#D8B66D]/50 bg-[#15161B]/95 text-[10px] font-bold tracking-[0.22em] text-[#F2D99B]">
        DEMO ONLY
      </div>

      <div className="flex items-center justify-between gap-2 pr-24">
        <div className="min-w-0">
          <div className="text-[10px] tracking-[0.22em] uppercase text-[#D8B66D] font-semibold truncate">
            LUCKORA DIGITAL PASS
          </div>
          <div className="text-xs text-[#A6A39B] mt-0.5 truncate">
            Draw {ticket.drawCode || ticket.drawId} • Rs. {ticket.price}
          </div>
        </div>
      </div>

      <div className="my-4 h-px gold-shimmer-line" />

      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[10px] uppercase tracking-[0.18em] text-[#A6A39B]">
            6-Character Ticket Code
          </div>
          <div className="mt-1 font-mono-code text-2xl sm:text-3xl font-bold tracking-[0.16em] text-[#F2D99B] tabular-nums">
            {ticket.ticketCode}
          </div>

          <div className="mt-3 flex items-center gap-2 flex-wrap">
            {isIssued && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#35B879]/15 border border-[#35B879]/35 text-[#35B879] text-[11px] font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                ISSUED (DEMO)
              </span>
            )}
            {isReserved && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#D8B66D]/15 border border-[#D8B66D]/40 text-[#F2D99B] text-[11px] font-semibold">
                <Clock className="w-3.5 h-3.5" />
                UNPAID RESERVATION
              </span>
            )}
            {!isIssued && !isReserved && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-zinc-700/30 border border-zinc-600/40 text-zinc-300 text-[11px] font-semibold">
                <ShieldAlert className="w-3.5 h-3.5" />
                {ticket.status}
              </span>
            )}
          </div>
        </div>

        <div className="shrink-0 w-20 h-20 sm:w-24 sm:h-24 rounded-xl border border-[#D8B66D]/40 bg-[#0B0C10] p-1.5 flex items-center justify-center">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`QR verification code for simulated ticket ${ticket.ticketCode}`}
              loading="lazy"
              className="w-full h-full object-contain rounded"
            />
          ) : (
            <div className="text-[10px] text-[#A6A39B]">QR</div>
          )}
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-[#D8B66D]/15 grid grid-cols-2 gap-2 text-[11px]">
        <div className="min-w-0">
          <span className="text-[#A6A39B] block">Ticket ID</span>
          <span className="font-mono-code text-[#F5F2EA] block truncate">{ticket.id}</span>
        </div>
        <div className="text-right min-w-0">
          <span className="text-[#A6A39B] block">
            {ticket.issuedAt ? 'Issued At' : 'Reserved At'}
          </span>
          <span className="text-[#F5F2EA] tabular-nums block truncate">
            {formatDateTime(ticket.issuedAt || ticket.createdAt)}
          </span>
        </div>
      </div>

      {isReserved && ticket.reservationId && (onConfirmReservation || onReleaseReservation) && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          {onConfirmReservation && (
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => onConfirmReservation(ticket.reservationId!)}
              className="min-h-[44px] px-3 rounded-xl bg-[#35B879] hover:bg-[#35B879]/90 text-[#0B0C10] text-xs font-bold transition cursor-pointer disabled:opacity-50"
            >
              Confirm Demo
            </button>
          )}
          {onReleaseReservation && (
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => onReleaseReservation(ticket.reservationId!)}
              className="min-h-[44px] px-3 rounded-xl bg-[#15161B] hover:bg-[#1D1E24] border border-white/15 text-[#A6A39B] hover:text-[#F5F2EA] text-xs font-semibold transition cursor-pointer disabled:opacity-50"
            >
              Release Hold
            </button>
          )}
        </div>
      )}

      {onVerify && (
        <button
          type="button"
          onClick={() => onVerify(ticket.ticketCode, ticket.drawId)}
          className="mt-3 w-full min-h-[44px] py-2 rounded-xl bg-[#15161B] hover:bg-[#1D1E24] border border-[#D8B66D]/25 text-[#D8B66D] text-xs font-semibold tracking-wide transition cursor-pointer"
        >
          Verify QR &amp; Hash Integrity
        </button>
      )}
    </article>
  );
}
