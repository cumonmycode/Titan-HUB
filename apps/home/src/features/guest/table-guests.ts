// Гости за столом (HUB ID, доска Tablet): гость входит своим HUB ID с телефона по QR,
// планшет показывает только имя и любимое — бонусы и баланс остаются в My HUB.
// Выходит гость сам: закрыли чек или 15 минут без гостей — это решает сервер.
import { useQuery } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useState } from 'react';

import { api } from '@/data/api';
import { invalidate, useHost, useSignedIn } from '@/data/query';

export type TableGuest = { nickname: string; photoUrl: string | null; since: string; favorites: string[] };

type GuestsResponse = { space?: string; guests: TableGuest[] };

type TicketStart = { ticketId: string; expiresAt: string; qr: string; qrDataUrl: string; space: string; club: string | null };

type TicketState = { status: 'pending' | 'approved' | 'rejected' | 'expired'; guest: { nickname: string } | null };

/** Сколько ждать между проверками билета и списка гостей. */
const TICKET_POLL_MS = 2_500;
const GUESTS_REFRESH_MS = 20_000;

export function useTableGuests(): TableGuest[] {
  const host = useHost();
  const signedIn = useSignedIn();
  const query = useQuery({
    queryKey: [host, 'table-guests'],
    queryFn: () => api.get<GuestsResponse>('/tablet/guests'),
    enabled: signedIn,
    refetchInterval: GUESTS_REFRESH_MS,
    staleTime: 5_000,
  });
  return query.data?.guests ?? [];
}

/**
 * QR для входа гостя: билет живёт 5 минут и обновляется сам; гость вошёл — список гостей
 * перечитывается, и сразу готов новый билет для следующего гостя за этим же столом.
 */
export function useGuestTicket(active: boolean): { qrDataUrl: string | null; welcome: string | null } {
  const signedIn = useSignedIn();
  const [ticket, setTicket] = useState<TicketStart | null>(null);
  const [welcome, setWelcome] = useState<string | null>(null);

  const issue = useEffectEvent(async () => {
    try {
      setTicket(await api.post<TicketStart>('/tablet/guest/start', {}));
    } catch {
      setTicket(null);
    }
  });

  const check = useEffectEvent(async () => {
    if (!ticket) return issue();
    if (Date.parse(ticket.expiresAt) <= Date.now()) return issue();
    try {
      const state = await api.get<TicketState>(`/tablet/guest/ticket/${encodeURIComponent(ticket.ticketId)}`);
      if (state.status === 'pending') return;
      if (state.status === 'approved') {
        setWelcome(state.guest?.nickname ?? null);
        void invalidate('table-guests');
      }
      await issue();
    } catch {
      /* нет связи — проверим в следующий раз */
    }
  });

  useEffect(() => {
    if (!active || !signedIn) return;
    const first = setTimeout(() => void check(), 0);
    const id = setInterval(() => void check(), TICKET_POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [active, signedIn]);

  return { qrDataUrl: active ? ticket?.qrDataUrl ?? null : null, welcome };
}
