import { useQuery } from '@tanstack/react-query';

import { api } from './api';
import { useClubKey } from './queries';

/**
 * Тайный Санта в Telegram (сервер — /api/telegram/santa): кто участвует, кто отказался,
 * кто не ответил и кто ещё не писал боту. Кто кому дарит, сервер не отдаёт никому.
 */

/** in — участвует, out — отказался, silent — писал боту, но не ответил, unreached — не писал боту. */
export type SantaGroup = 'in' | 'out' | 'silent' | 'unreached';

export type SantaPerson = {
  key: string;
  group: SantaGroup;
  /** null — участвует человек, чей Telegram не привязан к карточке клиента. */
  profileId: string | null;
  name: string;
  photoUrl: string | null;
  phone: string | null;
  username: string | null;
  hasWish: boolean;
  dmOpen: boolean;
  ready: boolean;
  lastVisitAt: string | null;
};

export type SantaOverview = {
  game: { status: 'open' | 'review' | 'drawn'; minPrice: number; drawAt: string } | null;
  /** Ссылка на бота: открывает сразу карточку Тайного Санты. */
  link: string | null;
  people: SantaPerson[];
};

const REFRESH_MS = 30_000;

export function useSanta() {
  const club = useClubKey();
  return useQuery({
    queryKey: [club, 'telegram', 'santa'],
    queryFn: () => api.get<SantaOverview>('/telegram/santa'),
    refetchInterval: REFRESH_MS,
  });
}
