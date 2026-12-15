import { randomBytes } from 'node:crypto'

// ─────────────────────────────────────────────────────────────────────────────
// Вход гостя на планшете кабинки (доска Tablet, HUB ID 2026-12-15).
//
// Планшет показывает QR «Кто за столом?» → гость сканирует телефоном, открывается
// My HUB: «Войти на планшете «Кабинка 3»?» → «Войти». На планшете не вводят ни номер,
// ни пароль, ни Passkey. Несколько гостей — каждый сканирует сам, их аватары в шапке.
//
// Выход: закрыли чек кабинки — сразу; чека нет 15 минут с последнего входа или
// последнего открытого чека — тоже. Планшет возвращается к «Кто за столом?».
// Бонусы и баланс на общем экране не показываем — только имя и любимое.
// Хранится в общем Redis с префиксом клуба: это состояние кабинки, не запись в БД.
// ─────────────────────────────────────────────────────────────────────────────

export const GUEST_TICKET_TTL_SEC = 5 * 60
export const GUEST_IDLE_MS = 15 * 60_000
/** Сколько держим стол без чека в Redis — с запасом к правилу 15 минут. */
const TABLE_TTL_SEC = 24 * 60 * 60
const MAX_GUESTS = 12

export interface GuestStore {
  get(key: string): Promise<string | null>
  set(key: string, value: string, ttlSec: number): Promise<void>
  del(key: string): Promise<void>
}

export interface TableGuest {
  profileId: string
  nickname: string
  photoUrl: string | null
  since: number
}

export interface GuestTicket {
  id: string
  spaceId: string
  spaceName: string
  status: 'pending' | 'approved' | 'rejected'
  guest: TableGuest | null
  expiresAt: number
}

interface TableState {
  guests: TableGuest[]
  /** Последний вход гостя или последний раз, когда у кабинки был открытый чек. */
  busyAt: number
  /** Чек был открыт при прошлой проверке: закрылся — гости выходят сразу. */
  hadCheck: boolean
}

const ticketKey = (club: string, id: string) => `${club}:tablet:guest-ticket:${id}`
const tableKey = (club: string, spaceId: string) => `${club}:tablet:table:${spaceId}`

const TICKET_ID = /^[A-Za-z0-9_-]{16,64}$/

async function read<T>(store: GuestStore, key: string): Promise<T | null> {
  const raw = await store.get(key)
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

/** Ссылка в QR: открывает My HUB. Адрес клуба — чтобы приложение другого клуба не приняло чужой билет. */
export function guestQrUrl(host: string, ticketId: string): string {
  return `titanresident://tablet-login?t=${encodeURIComponent(ticketId)}&h=${encodeURIComponent(host.replace(/^https?:\/\//, ''))}`
}

/** Планшет: новый QR. Старый просто сгорит. */
export async function startGuestTicket(store: GuestStore, club: string, space: { id: string; name: string }, now = Date.now()) {
  const ticket: GuestTicket = {
    id: randomBytes(18).toString('base64url'),
    spaceId: space.id,
    spaceName: space.name,
    status: 'pending',
    guest: null,
    expiresAt: now + GUEST_TICKET_TTL_SEC * 1000,
  }
  await store.set(ticketKey(club, ticket.id), JSON.stringify(ticket), GUEST_TICKET_TTL_SEC)
  return { ticketId: ticket.id, expiresAt: new Date(ticket.expiresAt).toISOString() }
}

export async function guestTicket(store: GuestStore, club: string, id: string, now = Date.now()): Promise<GuestTicket | null> {
  if (!TICKET_ID.test(id)) return null
  const ticket = await read<GuestTicket>(store, ticketKey(club, id))
  return ticket && ticket.expiresAt > now ? ticket : null
}

/** Гость в My HUB нажал «Войти» или «Это не я». Билет одноразовый. */
export async function answerGuestTicket(
  store: GuestStore,
  club: string,
  id: string,
  answer: { approve: true; guest: Omit<TableGuest, 'since'> } | { approve: false },
  now = Date.now(),
): Promise<GuestTicket | null> {
  const ticket = await guestTicket(store, club, id, now)
  if (!ticket || ticket.status !== 'pending') return null
  const left = Math.max(Math.ceil((ticket.expiresAt - now) / 1000), 1)
  if (!answer.approve) {
    const rejected: GuestTicket = { ...ticket, status: 'rejected' }
    await store.set(ticketKey(club, id), JSON.stringify(rejected), left)
    return rejected
  }
  const guest: TableGuest = { ...answer.guest, since: now }
  const table = (await read<TableState>(store, tableKey(club, ticket.spaceId))) ?? { guests: [], busyAt: now, hadCheck: false }
  const others = table.guests.filter((g) => g.profileId !== guest.profileId)
  const next: TableState = { ...table, guests: [...others, guest].slice(-MAX_GUESTS), busyAt: now }
  await store.set(tableKey(club, ticket.spaceId), JSON.stringify(next), TABLE_TTL_SEC)
  const approved: GuestTicket = { ...ticket, status: 'approved', guest }
  await store.set(ticketKey(club, id), JSON.stringify(approved), left)
  return approved
}

/**
 * Кто за столом сейчас. Правила выхода применяются при каждом запросе планшета:
 * чек закрылся — все выходят; чека нет 15 минут — тоже.
 */
export async function tableGuests(store: GuestStore, club: string, spaceId: string, hasOpenCheck: boolean, now = Date.now()): Promise<TableGuest[]> {
  const key = tableKey(club, spaceId)
  const table = await read<TableState>(store, key)
  if (!table || !table.guests.length) return []
  const checkClosed = table.hadCheck && !hasOpenCheck
  const idle = !hasOpenCheck && now - table.busyAt > GUEST_IDLE_MS
  if (checkClosed || idle) {
    await store.del(key)
    return []
  }
  if (hasOpenCheck) await store.set(key, JSON.stringify({ ...table, busyAt: now, hadCheck: true }), TABLE_TTL_SEC)
  return table.guests
}

/** Сотрудник или сам планшет: «Все ушли». */
export async function clearTable(store: GuestStore, club: string, spaceId: string): Promise<void> {
  await store.del(tableKey(club, spaceId))
}
