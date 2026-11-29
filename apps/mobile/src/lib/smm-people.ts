import { useQuery } from '@tanstack/react-query';

import { api } from './api';
import { queryClient } from './query';
import { useClubKey } from './queries';

/**
 * Раздел «Люди» фотоархива (сервер: apps/api/src/modules/smm/people.router.ts): папка на
 * человека, имя пишете вы, согласие на генерацию — отметка владельца. Без отметки фото
 * человека в генерацию картинок не идут.
 */

/** Рамка лица в долях кадра; ar — ширина/высота всего фото. */
export interface FaceBox {
  x: number;
  y: number;
  w: number;
  h: number;
  ar?: number;
}

export interface SmmPerson {
  id: string;
  /** Ник клиента из карточки, если папка привязана; иначе имя, подписанное вручную. */
  name: string;
  client: { id: string; nickname: string } | null;
  consent: boolean;
  note: string;
  photos: number;
  cover: { id: string; url: string; face: FaceBox | null } | null;
}

export interface SmmPersonPhoto {
  id: string;
  thumb: string;
  url: string;
  face: FaceBox | null;
  description: string;
}

const peopleKey = (club: string) => [club, 'smm', 'people'];
const personKey = (club: string, id: string) => [club, 'smm', 'person', id];

export function useSmmPeople() {
  const club = useClubKey();
  return useQuery({ queryKey: peopleKey(club), queryFn: () => api.get<{ people: SmmPerson[] }>('/smm/people') });
}

export function useSmmPerson(id: string) {
  const club = useClubKey();
  return useQuery({ queryKey: personKey(club, id), queryFn: () => api.get<{ person: SmmPerson; photos: SmmPersonPhoto[] }>(`/smm/people/${id}`), enabled: !!id });
}

/** Имя, согласие, заметка, обложка — ответ сервера сразу в кэш списка. */
export async function patchPerson(club: string, id: string, patch: Partial<Pick<SmmPerson, 'name' | 'consent' | 'note'>> & { cover?: string }): Promise<void> {
  const data = await api.patch<{ id: string; people: SmmPerson[] }>(`/smm/people/${id}`, patch);
  queryClient.setQueryData(peopleKey(club), { people: data.people });
  await queryClient.invalidateQueries({ queryKey: personKey(club, id) });
}

/**
 * Какой это клиент клуба (null — отвязать). Если у клиента уже есть папка, сервер
 * переносит фото туда — возвращается id итоговой папки.
 */
export async function linkPersonClient(club: string, id: string, profileId: string | null): Promise<string> {
  const data = await api.patch<{ id: string; people: SmmPerson[] }>(`/smm/people/${id}`, { profileId });
  queryClient.setQueryData(peopleKey(club), { people: data.people });
  if (data.id !== id) queryClient.removeQueries({ queryKey: personKey(club, id) });
  await queryClient.invalidateQueries({ queryKey: personKey(club, data.id) });
  return data.id;
}

/** Папка `from` — тот же человек, что `into`: фото переезжают, папка `from` исчезает. */
export async function mergePerson(club: string, from: string, into: string): Promise<void> {
  const data = await api.post<{ people: SmmPerson[] }>(`/smm/people/${from}/merge`, { into });
  queryClient.setQueryData(peopleKey(club), data);
  queryClient.removeQueries({ queryKey: personKey(club, from) });
  await queryClient.invalidateQueries({ queryKey: personKey(club, into) });
}

/** Фото попало не в ту папку — убрать отсюда (в архиве оно остаётся). */
export async function removePersonPhoto(club: string, id: string, photoId: string): Promise<void> {
  const data = await api.delete<{ person: SmmPerson; photos: SmmPersonPhoto[] }>(`/smm/people/${id}/photos/${photoId}`);
  queryClient.setQueryData(personKey(club, id), data);
  await queryClient.invalidateQueries({ queryKey: peopleKey(club) });
}

export async function deletePerson(club: string, id: string): Promise<void> {
  const data = await api.delete<{ people: SmmPerson[] }>(`/smm/people/${id}`);
  queryClient.setQueryData(peopleKey(club), data);
  queryClient.removeQueries({ queryKey: personKey(club, id) });
}

/** Сколько места лицо занимает в обложке: лицо ≈ 40 % стороны. */
const FACE_SHARE = 0.4;

/**
 * Где и какого размера рисовать фото, чтобы в квадрате `size` по центру было лицо.
 * Без рамки (или без пропорций фото) — обычная обложка на весь квадрат.
 */
export function faceFrame(face: FaceBox | null | undefined, size: number): { width: number; height: number; left: number; top: number } | null {
  if (!face?.ar || face.w <= 0) return null;
  const width = (size * FACE_SHARE) / face.w;
  const height = width / face.ar;
  const clamp = (v: number, min: number) => Math.min(0, Math.max(min, v));
  return {
    width,
    height,
    left: clamp(size / 2 - (face.x + face.w / 2) * width, size - width),
    top: clamp(size / 2 - (face.y + face.h / 2) * height, size - height),
  };
}
