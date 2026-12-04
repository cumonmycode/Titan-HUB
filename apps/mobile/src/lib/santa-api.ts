import { useQuery } from '@tanstack/react-query';

import { api } from './api';
import { queryClient } from './query';
import { useClubKey } from './queries';
import { useSession } from './session';

/**
 * Тайный Санта в Telegram (сервер — /api/telegram/santa): кто участвует, кто отказался,
 * кто не ответил и кто ещё не писал боту. Пары — отдельным запросом и только организатору.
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
  dmOpen: boolean;
  ready: boolean;
  lastVisitAt: string | null;
};

export type SantaOverview = {
  game: { status: 'open' | 'review' | 'drawn'; minPrice: number; drawAt: string } | null;
  /** Ссылка на бота: открывает сразу карточку Тайного Санты. */
  link: string | null;
  people: SantaPerson[];
  /** Организатор: видит и переставляет пары. Остальные владельцы — нет. */
  manager: boolean;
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

export type SantaPair = { id: string; name: string; recipientId: string; delivered: boolean; ready: boolean };
export type SantaPairs = { status: 'open' | 'review' | 'drawn' | null; players: number; pairs: SantaPair[] };

const pairsKey = (club: string, userId: string | undefined) => [club, 'telegram', 'santa-pairs', userId];

/** Кто кому дарит. Ключ — с сотрудником, без хранения: на общем телефоне пары не увидит другой. */
export function useSantaPairs() {
  const club = useClubKey();
  const userId = useSession((s) => s.user?.id);
  return useQuery({ queryKey: pairsKey(club, userId), queryFn: () => api.get<SantaPairs>('/telegram/santa/pairs'), gcTime: 0, staleTime: 0 });
}

export async function setSantaPair(club: string, santaId: string, recipientId: string): Promise<void> {
  await api.put('/telegram/santa/pairs', { santaId, recipientId });
  await queryClient.invalidateQueries({ queryKey: [club, 'telegram', 'santa-pairs'] });
}

const refreshAll = (club: string) =>
  Promise.all([queryClient.invalidateQueries({ queryKey: [club, 'telegram', 'santa-pairs'] }), queryClient.invalidateQueries({ queryKey: [club, 'telegram', 'santa'] })]);

/** Провести жеребьёвку или перемешать заново — участники ничего не получают. */
export async function drawSantaPairs(club: string): Promise<void> {
  await api.post('/telegram/santa/pairs/draw');
  await refreshAll(club);
}

/** Разослать всем участникам, кому они дарят. */
export async function sendSantaPairs(club: string): Promise<void> {
  await api.post('/telegram/santa/pairs/send');
  await refreshAll(club);
}
