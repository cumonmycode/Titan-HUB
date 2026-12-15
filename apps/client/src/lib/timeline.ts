// Общая лента главной: вечера с чеком, операции с деньгами и бонусами и новости клуба
// в одном списке по дням. Операции одного чека (оплата, начисление и списание бонусов)
// собираются в одну карточку вечера. Уведомления о деньгах и бонусах в ленту не идут —
// это те же операции, что уже есть в ней; остаются новости, эфиры, статус, взносы.
import { dayKey, dayTitle } from './format';
import type { ClientNotification, FeedItem, NotificationKind } from './types';

export interface CheckEntry {
  kind: 'check';
  id: string;
  checkId: string;
  at: string;
  /** Оплачено деньгами, ₽. */
  paid: number;
  bonusEarned: number;
  bonusSpent: number;
  items: FeedItem[];
}

export interface OperationEntry { kind: 'operation'; id: string; at: string; item: FeedItem }
export interface NoticeEntry { kind: 'notice'; id: string; at: string; notice: ClientNotification }

export type TimelineEntry = CheckEntry | OperationEntry | NoticeEntry;

export interface TimelineDay { key: string; title: string; entries: TimelineEntry[] }

/** Уведомления, которых нет среди операций ленты. */
const NOTICE_KINDS: ReadonlySet<NotificationKind> = new Set(['news', 'stream', 'tier', 'fund', 'debt', 'system']);

/** Новые сверху. Время — по разбору даты, а не строкой: форматы ISO у источников могут отличаться. */
const newestFirst = (a: TimelineEntry, b: TimelineEntry) => Date.parse(b.at) - Date.parse(a.at);

export const isTimelineNotice = (n: ClientNotification): boolean => NOTICE_KINDS.has(n.kind);

function checkEntry(checkId: string, items: FeedItem[]): CheckEntry {
  const sum = (pred: (i: FeedItem) => boolean) => items.filter(pred).reduce((s, i) => s + i.amount, 0);
  return {
    kind: 'check',
    id: `check:${checkId}`,
    checkId,
    at: items.reduce((latest, i) => (Date.parse(i.createdAt) > Date.parse(latest) ? i.createdAt : latest), items[0]!.createdAt),
    paid: sum((i) => i.unit === 'rub' && i.sign < 0),
    bonusEarned: sum((i) => i.unit === 'bonus' && i.sign > 0),
    bonusSpent: sum((i) => i.unit === 'bonus' && i.sign < 0),
    items,
  };
}

/**
 * Бонусы на сервере не помнят свой чек (bonus_history без check_id), но касса пишет их
 * в момент закрытия чека. Бонус в пределах этого окна от оплаты чека — часть вечера.
 */
const CHECK_BONUS_WINDOW_MS = 3 * 60_000;

function nearestCheck(item: FeedItem, checks: ReadonlyMap<string, number>): string | null {
  const t = Date.parse(item.createdAt);
  let best: string | null = null;
  let bestGap = CHECK_BONUS_WINDOW_MS;
  for (const [checkId, at] of checks) {
    const gap = Math.abs(at - t);
    if (gap <= bestGap) { best = checkId; bestGap = gap; }
  }
  return best;
}

/** Операции → карточки чеков и одиночные операции, новые сверху. */
export function operationEntries(feed: readonly FeedItem[]): TimelineEntry[] {
  const checkTimes = new Map<string, number>();
  for (const item of feed) {
    if (item.checkId && !checkTimes.has(item.checkId)) checkTimes.set(item.checkId, Date.parse(item.createdAt));
  }
  const byCheck = new Map<string, FeedItem[]>();
  const entries: TimelineEntry[] = [];
  for (const item of feed) {
    const checkId = item.checkId ?? (item.unit === 'bonus' ? nearestCheck(item, checkTimes) : null);
    if (!checkId) {
      entries.push({ kind: 'operation', id: item.id, at: item.createdAt, item });
      continue;
    }
    byCheck.set(checkId, [...(byCheck.get(checkId) ?? []), item]);
  }
  for (const [checkId, items] of byCheck) entries.push(checkEntry(checkId, items));
  return entries.sort(newestFirst);
}

/**
 * Лента главной. complete — у ленты операций нет следующей страницы: тогда новости
 * берутся все, иначе только не старше последней загруженной операции (порядок не врёт).
 */
export function buildTimeline(
  feed: readonly FeedItem[], notices: readonly ClientNotification[], complete: boolean, limit: number,
): TimelineEntry[] {
  const ops = operationEntries(feed);
  const oldest = feed.length ? Date.parse(feed[feed.length - 1]!.createdAt) : null;
  const news: TimelineEntry[] = notices
    .filter((n) => isTimelineNotice(n) && (complete || oldest === null || Date.parse(n.createdAt) >= oldest))
    .map((n) => ({ kind: 'notice', id: `notice:${n.id}`, at: n.createdAt, notice: n }));
  return [...ops, ...news].sort(newestFirst).slice(0, limit);
}

/** По дням: «Сегодня», «Вчера», «12 декабря». */
export function groupTimeline(entries: readonly TimelineEntry[], now = new Date()): TimelineDay[] {
  const days: TimelineDay[] = [];
  for (const e of entries) {
    const k = dayKey(e.at);
    const last = days[days.length - 1];
    if (last && last.key === k) last.entries.push(e);
    else days.push({ key: k, title: dayTitle(e.at, now), entries: [e] });
  }
  return days;
}
