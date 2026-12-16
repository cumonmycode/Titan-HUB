import type { ClubState, Entitlement } from './can.js'
import type { AppKey, ClubRole, Contour, PaymentMethod } from './catalog.js'

// Хранилище HUB ID: интерфейс и записи. Прод — pgRepo.ts (control-БД),
// тесты — test/hub-id/memoryRepo.ts. Сервис работает только через этот интерфейс.

/**
 * unclaimed — заведён по профилю клуба (номер ввёл персонал): без пароля и Telegram, войти нельзя,
 * пока человек не подтвердит номер в боте (вход через Telegram или регистрация на этот номер).
 */
export type AccountStatus = 'pending' | 'active' | 'blocked' | 'unclaimed'

export interface Account {
  id: string
  /** E.164: «+79991234567». */
  phone: string
  /** Последние 10 цифр — по ним ищем и не даём завести номер дважды. */
  phoneKey: string
  displayName: string | null
  passwordHash: string | null
  tgId: number | null
  tgUsername: string | null
  status: AccountStatus
  phoneConfirmedAt: Date | null
  consentAt: Date | null
  /** Домашний клуб: где человек зарегистрировался или где его завели первым. */
  homeClubId: string | null
  createdAt: Date
  updatedAt: Date
}

export type AccountPatch = Partial<
  Pick<Account, 'displayName' | 'passwordHash' | 'tgId' | 'tgUsername' | 'status' | 'phoneConfirmedAt' | 'consentAt' | 'homeClubId'>
>

/** Как человек вошёл в этой сессии — для журнала и списка устройств. */
export type LoginMethod = 'password' | 'passkey' | 'telegram' | 'register' | 'reset'

export interface Session {
  id: string
  accountId: string
  contour: Contour
  app: AppKey
  deviceName: string
  method: LoginMethod
  createdAt: Date
  lastUsedAt: Date
  expiresAt: Date
  revokedAt: Date | null
}

export type TicketKind = 'register' | 'telegram' | 'reset'
export type TicketStatus = 'pending' | 'confirmed' | 'rejected' | 'claimed'

/** Подтверждение в боте контура. Страница, которая его ждёт, знает только id и секрет (poll). */
export interface Ticket {
  id: string
  code: string
  pollHash: string
  kind: TicketKind
  contour: Contour
  app: AppKey
  deviceName: string
  accountId: string | null
  status: TicketStatus
  tgId: number | null
  createdAt: Date
  expiresAt: Date
  confirmedAt: Date | null
  claimedAt: Date | null
}

export type TicketPatch = Partial<Pick<Ticket, 'status' | 'accountId' | 'tgId' | 'confirmedAt' | 'claimedAt'>>

/** Ключ из другой системы входа, ещё не перенесённый в HUB ID. */
export interface LegacyPasskey {
  accountId: string
  credentialId: string
  publicKey: string
  counter: number
  transports: string[]
}

export interface StoredPasskey {
  id: string
  accountId: string
  /** Где ключ создан — для подписи в списке. Входить им можно в любом контуре. */
  contour: Contour
  /** Домен ключа. Не совпадает с общим (mafhub.pro) — старый ключ mafboard.com, вход им не проходит. */
  rpId: string
  credentialId: string
  /** base64url COSE-ключ. */
  publicKey: string
  counter: number
  transports: string[]
  name: string
  createdAt: Date
  lastUsedAt: Date | null
}

export interface StoredHubAccess {
  id: string
  accountId: string
  clubId: string
  role: ClubRole
  grantedBy: string
  grantedAt: Date
  revokedAt: Date | null
}

export interface StoredEntitlement extends Entitlement {
  id: string
  accountId: string
  paymentMethod: PaymentMethod
  amount: number | null
  note: string | null
  grantedBy: string
  grantedAt: Date
  revokedBy: string | null
}

export type LinkKind = 'club_profile' | 'mafboard_user'

/** Склейка: профиль человека в клубе или в MafBoard, привязанный к HUB ID с его согласия. */
export interface StoredLink {
  id: string
  accountId: string
  kind: LinkKind
  /** Клуб профиля (для club_profile), у MafBoard — null. */
  clubId: string | null
  /** profiles.id клуба или mb_users.id. */
  externalId: string
  consentAt: Date
  createdAt: Date
}

/** Владелец платформы: вход в панель admin.mafhub.pro по HUB ID. */
export interface PlatformOwner {
  accountId: string
  /** Суперадмин (superadmins.id), от имени которого работает панель. */
  superadminId: string
  boundAt: Date
  lastLoginAt: Date | null
}

export interface AuditEntry {
  accountId: string | null
  actor: string
  action: string
  details?: Record<string, unknown>
}

export interface StoredAuditEntry extends Required<AuditEntry> {
  id: number
  at: Date
}

/** Номер уже занят другим аккаунтом (уникальность phone_key). */
export class PhoneTakenError extends Error {
  constructor() {
    super('phone_taken')
  }
}

/** Telegram уже привязан к другому аккаунту (уникальность tg_id). */
export class TelegramTakenError extends Error {
  constructor() {
    super('telegram_taken')
  }
}

export interface HubIdRepo {
  accountById(id: string): Promise<Account | null>
  accountByPhoneKey(phoneKey: string): Promise<Account | null>
  accountByTgId(tgId: number): Promise<Account | null>
  /** Бросает PhoneTakenError / TelegramTakenError. */
  createAccount(input: {
    phone: string
    phoneKey: string
    displayName: string | null
    passwordHash: string | null
    status: AccountStatus
    tgId?: number | null
    tgUsername?: string | null
    phoneConfirmedAt?: Date | null
    consentAt: Date | null
    homeClubId?: string | null
    at: Date
  }): Promise<Account>
  /** Бросает TelegramTakenError. */
  updateAccount(id: string, patch: AccountPatch, at: Date): Promise<Account>
  /** Поиск для панели: по номеру, имени или @username. Пустой запрос — последние. */
  searchAccounts(query: string, limit: number): Promise<Account[]>

  createTicket(input: Omit<Ticket, 'id' | 'status' | 'tgId' | 'confirmedAt' | 'claimedAt'>): Promise<Ticket>
  ticketById(id: string): Promise<Ticket | null>
  ticketByCode(code: string): Promise<Ticket | null>
  /** Меняет билет, только если его статус всё ещё `expected` — иначе null (гонка двух вкладок). */
  updateTicket(id: string, expected: TicketStatus, patch: TicketPatch): Promise<Ticket | null>
  /** Закрепить ждущий билет за Telegram, открывшим ссылку первым. null — его уже открыл другой. */
  bindTicketTelegram(id: string, tgId: number): Promise<Ticket | null>
  /** Последний ждущий билет контура, открытый этим Telegram (ему бот шлёт кнопку номера). */
  pendingTicketForTelegram(tgId: number, contour: Contour, now: Date): Promise<Ticket | null>

  createSession(input: Omit<Session, 'id' | 'lastUsedAt' | 'revokedAt'> & { refreshHash: string }): Promise<Session>
  sessionById(id: string): Promise<Session | null>
  sessionByRefreshHash(hash: string): Promise<Session | null>
  /** Заменить refresh, только если текущий — `oldHash`. false — токен уже использован. */
  rotateRefresh(sessionId: string, oldHash: string, newHash: string, at: Date, expiresAt: Date): Promise<boolean>
  revokeSession(id: string, at: Date): Promise<void>
  /** Отозвать все живые сессии человека (во всех контурах). Возвращает число отозванных. */
  revokeAllSessions(accountId: string, at: Date): Promise<number>
  liveSessions(accountId: string, now: Date): Promise<Session[]>

  addPasskey(input: Omit<StoredPasskey, 'id' | 'lastUsedAt'>): Promise<StoredPasskey>
  /** Все ключи человека, старые первыми. */
  passkeysFor(accountId: string): Promise<StoredPasskey[]>
  passkeyByCredentialId(credentialId: string): Promise<StoredPasskey | null>
  /**
   * Ключ панели владельца (superadmin_passkeys, тот же домен mafhub.pro) того суперадмина,
   * к которому привязан HUB ID. Им входят и в HUB ID: при первом входе ключ переносится в HUB ID.
   */
  ownerPanelPasskey(credentialId: string): Promise<LegacyPasskey | null>
  touchPasskey(id: string, counter: number, at: Date): Promise<void>
  deletePasskey(accountId: string, id: string): Promise<boolean>

  hubAccessFor(accountId: string): Promise<StoredHubAccess[]>
  /** Выдать или сменить роль; прежняя живая запись этого клуба закрывается. */
  grantHubAccess(input: { accountId: string; clubId: string; role: ClubRole; grantedBy: string; at: Date }): Promise<StoredHubAccess>
  revokeHubAccess(accountId: string, clubId: string, at: Date): Promise<boolean>

  entitlementsFor(accountId: string): Promise<StoredEntitlement[]>
  grantEntitlement(input: Omit<StoredEntitlement, 'id' | 'revokedAt' | 'revokedBy'>): Promise<StoredEntitlement>
  revokeEntitlement(id: string, by: string, at: Date): Promise<StoredEntitlement | null>

  linksFor(accountId: string): Promise<StoredLink[]>
  /** Кто уже привязал этот профиль. */
  linkByTarget(kind: LinkKind, clubId: string | null, externalId: string): Promise<StoredLink | null>
  /** Привязать профиль. null — его уже привязал кто-то (гонка). */
  addLink(input: { accountId: string; kind: LinkKind; clubId: string | null; externalId: string; consentAt: Date }): Promise<StoredLink | null>

  platformOwners(): Promise<PlatformOwner[]>
  /** Привязать HUB ID к суперадмину. Повтор — без изменений. */
  bindPlatformOwner(accountId: string, superadminId: string, at: Date): Promise<PlatformOwner>
  touchPlatformOwner(accountId: string, at: Date): Promise<void>

  /** Клуб из реестра: статус, оплата, функции. null — нет такого клуба. */
  clubState(clubId: string): Promise<ClubState | null>

  audit(entry: AuditEntry, at: Date): Promise<void>
  auditFor(accountId: string, limit: number): Promise<StoredAuditEntry[]>
}
