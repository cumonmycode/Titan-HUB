import { hashPassword as bcryptHash, verifyPassword as bcryptVerify } from '@titan/auth'
import { normalizePhone, phoneKey } from './phone.js'
import { activeFeatures, can, type CanResult } from './can.js'
import {
  appInContour,
  isPaidFeature,
  type AppKey,
  type ClubRole,
  type Contour,
  type EntitlementKind,
  type PaymentMethod,
} from './catalog.js'
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  REFRESH_TOKEN_TTL_DAYS,
  TICKET_TTL_MIN,
  type HubIdConfig,
} from './config.js'
import {
  PhoneTakenError,
  TelegramTakenError,
  type Account,
  type LoginMethod,
  type Session,
  type StoredEntitlement,
  type StoredHubAccess,
  type Ticket,
  type TicketKind,
  type HubIdRepo,
} from './repo.js'
import { issueAccessToken, newSecret, newTicketCode, sha256, verifyAccessToken } from './tokens.js'

// ─────────────────────────────────────────────────────────────────────────────
// Сервис HUB ID — вся логика входа и прав без HTTP. Его зовут ручки (router.ts),
// passkey (passkeys.ts) и боты контуров (подтверждение номера, вход через Telegram,
// сброс пароля). Старые входы HUB, My Titan и MafBoard он не трогает.
// ─────────────────────────────────────────────────────────────────────────────

export type HubIdErrorCode =
  | 'invalid_phone'
  | 'passkey_outdated'
  | 'weak_password'
  | 'consent_required'
  | 'phone_taken'
  | 'bot_unavailable'
  | 'invalid_credentials'
  | 'not_confirmed'
  | 'blocked'
  | 'app_contour_mismatch'
  | 'ticket_not_found'
  | 'ticket_expired'
  | 'ticket_used'
  | 'phone_mismatch'
  | 'telegram_taken'
  | 'not_linked'
  | 'session_expired'
  | 'wrong_password'
  | 'not_found'
  | 'invalid_entitlement'
  | 'not_owner'

const ERRORS: Record<HubIdErrorCode, { status: number; message: string }> = {
  invalid_phone: { status: 400, message: 'Проверьте номер телефона' },
  weak_password: { status: 400, message: `Пароль — от ${PASSWORD_MIN_LENGTH} до ${PASSWORD_MAX_LENGTH} символов` },
  consent_required: { status: 400, message: 'Нужно согласие на обработку персональных данных' },
  phone_taken: { status: 409, message: 'Этот номер уже зарегистрирован — войдите или восстановите пароль' },
  bot_unavailable: { status: 503, message: 'Бот подтверждения сейчас недоступен. Попробуйте позже' },
  invalid_credentials: { status: 401, message: 'Неверный номер или пароль' },
  passkey_outdated: { status: 401, message: 'Ключ устарел — войдите другим способом и создайте новый' },
  not_confirmed: { status: 403, message: 'Номер ещё не подтверждён — откройте бота и поделитесь номером' },
  blocked: { status: 403, message: 'Аккаунт заблокирован. Напишите владельцу' },
  app_contour_mismatch: { status: 400, message: 'Приложение не относится к этому входу' },
  ticket_not_found: { status: 404, message: 'Ссылка не найдена — начните заново' },
  ticket_expired: { status: 410, message: 'Ссылка устарела — начните заново' },
  ticket_used: { status: 409, message: 'Эта ссылка уже использована' },
  phone_mismatch: { status: 409, message: 'Номер в Telegram не совпадает с номером при регистрации' },
  telegram_taken: { status: 409, message: 'Этот Telegram уже привязан к другому аккаунту' },
  not_linked: { status: 403, message: 'Сбросить пароль можно только из Telegram, привязанного к аккаунту' },
  session_expired: { status: 401, message: 'Сессия истекла — войдите снова' },
  wrong_password: { status: 403, message: 'Текущий пароль указан неверно' },
  not_found: { status: 404, message: 'Не найдено' },
  invalid_entitlement: { status: 400, message: 'Такого платного раздела нет' },
  not_owner: { status: 403, message: 'Этот HUB ID не владелец платформы' },
}

export class HubIdError extends Error {
  readonly status: number
  constructor(readonly code: HubIdErrorCode, message?: string) {
    super(message ?? ERRORS[code].message)
    this.status = ERRORS[code].status
  }
}

export interface HubIdDeps {
  repo: HubIdRepo
  config: HubIdConfig
  now(): Date
  hashPassword?(password: string): Promise<string>
  verifyPassword?(password: string, hash: string): Promise<boolean>
  /** Права сотрудника в клуб-БД (profiles.permissions) для can('hub.perm:…'). null — не знаем. */
  staffPermissions?(clubId: string, accountId: string): Promise<Record<string, boolean> | null>
}

export interface TelegramUser {
  id: number
  username?: string | null
  firstName?: string | null
}

export interface IssuedSession {
  sessionId: string
  accessToken: string
  accessExpiresAt: string
  refreshToken: string
  refreshExpiresAt: string
  account: PublicAccount
}

export interface PublicAccount {
  id: string
  phone: string
  displayName: string | null
  telegram: { linked: boolean; username: string | null }
  hasPassword: boolean
  /** Пришёл через Telegram и ещё не задал имя или пароль — приложение просит дозаполнить. */
  needsProfile: boolean
}

export interface StartedTicket {
  ticketId: string
  /** Секрет ожидания: только у того, кто начал. */
  pollSecret: string
  botUrl: string
  expiresAt: string
}

export type PollResult =
  | { status: 'pending' | 'rejected' | 'expired' | 'claimed' }
  | { status: 'confirmed'; kind: 'reset' }
  | { status: 'confirmed'; kind: 'register' | 'telegram'; session: IssuedSession }

/** Что бот показывает, открыв ссылку ?start=hid_<код>. */
export interface BotOpenedTicket {
  kind: TicketKind
  contour: Contour
  app: AppKey
  deviceName: string
  /** Нужен номер кнопкой «Поделиться» (регистрация; вход через ещё не привязанный Telegram). */
  needsContact: boolean
  /** Номер аккаунта для сброса пароля — показать «Сбросить пароль для +7…?». */
  phone: string | null
}

export interface BotConfirmResult {
  kind: TicketKind
  account: PublicAccount
  /** Аккаунт создан только что (вход через Telegram без регистрации). */
  created: boolean
}

const DAY_MS = 86_400_000
const ADMIN_LIST_LIMIT = 50

export function publicAccount(a: Account): PublicAccount {
  return {
    id: a.id,
    phone: a.phone,
    displayName: a.displayName,
    telegram: { linked: a.tgId !== null, username: a.tgUsername },
    hasPassword: a.passwordHash !== null,
    needsProfile: a.passwordHash === null || !a.displayName,
  }
}

function checkPassword(password: string): void {
  if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) throw new HubIdError('weak_password')
}

function parsePhone(raw: string): { phone: string; key: string } {
  const phone = normalizePhone(raw)
  if (!phone) throw new HubIdError('invalid_phone')
  return { phone, key: phoneKey(phone) }
}

const cleanName = (name: string | null | undefined): string | null => name?.trim().slice(0, 80) || null

export class HubIdService {
  private readonly hash: (password: string) => Promise<string>
  private readonly verify: (password: string, hash: string) => Promise<boolean>

  constructor(private readonly deps: HubIdDeps) {
    this.hash = deps.hashPassword ?? bcryptHash
    this.verify = deps.verifyPassword ?? bcryptVerify
  }

  private get repo(): HubIdRepo {
    return this.deps.repo
  }

  private now(): Date {
    return this.deps.now()
  }

  private requireAppInContour(app: AppKey, contour: Contour): void {
    if (!appInContour(app, contour)) throw new HubIdError('app_contour_mismatch')
  }

  // ── Сессии ────────────────────────────────────────────────────────────────

  async issueSession(account: Account, contour: Contour, app: AppKey, deviceName: string, method: LoginMethod): Promise<IssuedSession> {
    this.requireAppInContour(app, contour)
    const now = this.now()
    const refreshToken = newSecret(48)
    const refreshExpiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_DAYS * DAY_MS)
    const session = await this.repo.createSession({
      accountId: account.id,
      contour,
      app,
      deviceName: deviceName.slice(0, 80),
      method,
      refreshHash: sha256(refreshToken),
      createdAt: now,
      expiresAt: refreshExpiresAt,
    })
    const access = await issueAccessToken({ accountId: account.id, sessionId: session.id, contour, app }, this.deps.config, now)
    await this.repo.audit({ accountId: account.id, actor: account.id, action: 'login', details: { contour, app, method } }, now)
    return {
      sessionId: session.id,
      accessToken: access.token,
      accessExpiresAt: access.expiresAt.toISOString(),
      refreshToken,
      refreshExpiresAt: refreshExpiresAt.toISOString(),
      account: publicAccount(account),
    }
  }

  /** Живая сессия токена: отзыв с другого устройства действует сразу. */
  async liveSession(sessionId: string, accountId: string): Promise<{ session: Session; account: Account }> {
    const session = await this.repo.sessionById(sessionId)
    const now = this.now()
    if (!session || session.accountId !== accountId || session.revokedAt || session.expiresAt <= now) {
      throw new HubIdError('session_expired')
    }
    const account = await this.repo.accountById(accountId)
    if (!account) throw new HubIdError('session_expired')
    if (account.status === 'blocked') throw new HubIdError('blocked')
    return { session, account }
  }

  async refresh(refreshToken: string): Promise<IssuedSession> {
    const oldHash = sha256(refreshToken)
    const session = await this.repo.sessionByRefreshHash(oldHash)
    const now = this.now()
    if (!session || session.revokedAt || session.expiresAt <= now) throw new HubIdError('session_expired')
    const account = await this.repo.accountById(session.accountId)
    if (!account || account.status !== 'active') throw new HubIdError(account?.status === 'blocked' ? 'blocked' : 'session_expired')
    const next = newSecret(48)
    const expiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_DAYS * DAY_MS)
    if (!(await this.repo.rotateRefresh(session.id, oldHash, sha256(next), now, expiresAt))) {
      throw new HubIdError('session_expired')
    }
    const access = await issueAccessToken(
      { accountId: account.id, sessionId: session.id, contour: session.contour, app: session.app },
      this.deps.config,
      now,
    )
    return {
      sessionId: session.id,
      accessToken: access.token,
      accessExpiresAt: access.expiresAt.toISOString(),
      refreshToken: next,
      refreshExpiresAt: expiresAt.toISOString(),
      account: publicAccount(account),
    }
  }

  async logout(accountId: string, sessionId: string): Promise<void> {
    await this.repo.revokeSession(sessionId, this.now())
    await this.repo.audit({ accountId, actor: accountId, action: 'logout', details: { sessionId } }, this.now())
  }

  async sessions(accountId: string): Promise<Session[]> {
    return this.repo.liveSessions(accountId, this.now())
  }

  async revokeOwnSession(accountId: string, sessionId: string): Promise<void> {
    const session = await this.repo.sessionById(sessionId)
    if (!session || session.accountId !== accountId) throw new HubIdError('not_found')
    await this.repo.revokeSession(sessionId, this.now())
  }

  // ── Вход по паролю ────────────────────────────────────────────────────────

  async loginWithPassword(input: { phone: string; password: string; contour: Contour; app: AppKey; deviceName: string }): Promise<IssuedSession> {
    this.requireAppInContour(input.app, input.contour)
    const phone = normalizePhone(input.phone)
    const account = phone ? await this.repo.accountByPhoneKey(phoneKey(phone)) : null
    const ok = account?.passwordHash ? await this.verify(input.password, account.passwordHash) : false
    if (!account || !ok) {
      if (account) await this.repo.audit({ accountId: account.id, actor: 'anonymous', action: 'login_failed', details: { contour: input.contour } }, this.now())
      throw new HubIdError('invalid_credentials')
    }
    if (account.status === 'blocked') throw new HubIdError('blocked')
    if (account.status === 'pending' || account.status === 'unclaimed') throw new HubIdError('not_confirmed')
    return this.issueSession(account, input.contour, input.app, input.deviceName, 'password')
  }

  // ── Билеты: регистрация, вход через Telegram, сброс пароля ────────────────

  private botUrl(contour: Contour, code: string): string {
    const bot = this.deps.config.contours[contour].botUsername
    if (!bot) throw new HubIdError('bot_unavailable')
    return `https://t.me/${bot}?start=hid_${code}`
  }

  private async startTicket(kind: TicketKind, contour: Contour, app: AppKey, deviceName: string, accountId: string | null): Promise<StartedTicket> {
    this.requireAppInContour(app, contour)
    const code = newTicketCode()
    const botUrl = this.botUrl(contour, code)
    const pollSecret = newSecret()
    const now = this.now()
    const ticket = await this.repo.createTicket({
      code,
      pollHash: sha256(pollSecret),
      kind,
      contour,
      app,
      deviceName: deviceName.slice(0, 80),
      accountId,
      createdAt: now,
      expiresAt: new Date(now.getTime() + TICKET_TTL_MIN * 60_000),
    })
    return { ticketId: ticket.id, pollSecret, botUrl, expiresAt: ticket.expiresAt.toISOString() }
  }

  /**
   * Регистрация в любом приложении: номер, пароль, имя. Аккаунт ждёт подтверждения в боте
   * контура (человек делится номером — он должен совпасть). Неподтверждённую заявку на этот
   * номер можно повторить: войти без подтверждения в боте всё равно нельзя.
   */
  async register(input: {
    phone: string
    password: string
    displayName: string
    consent: boolean
    contour: Contour
    app: AppKey
    deviceName: string
  }): Promise<StartedTicket> {
    this.requireAppInContour(input.app, input.contour)
    const { phone, key } = parsePhone(input.phone)
    checkPassword(input.password)
    if (!input.consent) throw new HubIdError('consent_required')
    const displayName = cleanName(input.displayName)
    const passwordHash = await this.hash(input.password)
    const now = this.now()

    const existing = await this.repo.accountByPhoneKey(key)
    // Незабранный HUB ID (завёл клуб) забирает тот, кто подтвердит номер в боте; до этого он не активен.
    if (existing && existing.status !== 'pending' && existing.status !== 'unclaimed') throw new HubIdError('phone_taken')
    let account: Account
    try {
      account = existing
        ? await this.repo.updateAccount(existing.id, { passwordHash, displayName, consentAt: now }, now)
        : await this.repo.createAccount({ phone, phoneKey: key, displayName, passwordHash, status: 'pending', consentAt: now, at: now })
    } catch (error) {
      if (error instanceof PhoneTakenError) throw new HubIdError('phone_taken')
      throw error
    }
    await this.repo.audit({ accountId: account.id, actor: account.id, action: 'register', details: { contour: input.contour, app: input.app } }, now)
    return this.startTicket('register', input.contour, input.app, input.deviceName, account.id)
  }

  /** Вход или регистрация через Telegram: страница ждёт, пока человек подтвердит в боте. */
  async startTelegramLogin(input: { contour: Contour; app: AppKey; deviceName: string }): Promise<StartedTicket> {
    return this.startTicket('telegram', input.contour, input.app, input.deviceName, null)
  }

  /**
   * Сброс пароля: ссылка в бот. Отвечает одинаково, есть такой номер или нет, — по ответу
   * нельзя узнать, зарегистрирован ли человек. Бот проверит, что пишет привязанный Telegram.
   */
  async startPasswordReset(input: { phone: string; contour: Contour; app: AppKey; deviceName: string }): Promise<StartedTicket> {
    const { key } = parsePhone(input.phone)
    const account = await this.repo.accountByPhoneKey(key)
    return this.startTicket('reset', input.contour, input.app, input.deviceName, account?.id ?? null)
  }

  private async ticketForPoll(ticketId: string, pollSecret: string): Promise<Ticket> {
    const ticket = await this.repo.ticketById(ticketId)
    if (!ticket || ticket.pollHash !== sha256(pollSecret)) throw new HubIdError('ticket_not_found')
    return ticket
  }

  /** Страница спрашивает, подтвердил ли человек. После подтверждения регистрации или входа — выдаёт сессию один раз. */
  async poll(ticketId: string, pollSecret: string): Promise<PollResult> {
    const ticket = await this.ticketForPoll(ticketId, pollSecret)
    const now = this.now()
    if (ticket.status === 'rejected' || ticket.status === 'claimed') return { status: ticket.status }
    if (ticket.expiresAt <= now) return { status: 'expired' }
    if (ticket.status === 'pending') return { status: 'pending' }
    if (ticket.kind === 'reset') return { status: 'confirmed', kind: 'reset' }

    const claimed = await this.repo.updateTicket(ticket.id, 'confirmed', { status: 'claimed', claimedAt: now })
    if (!claimed) return { status: 'claimed' }
    const account = ticket.accountId ? await this.repo.accountById(ticket.accountId) : null
    if (!account) throw new HubIdError('ticket_not_found')
    if (account.status === 'blocked') throw new HubIdError('blocked')
    const method: LoginMethod = ticket.kind === 'register' ? 'register' : 'telegram'
    return { status: 'confirmed', kind: ticket.kind, session: await this.issueSession(account, ticket.contour, ticket.app, ticket.deviceName, method) }
  }

  /** Новый пароль после подтверждения сброса в боте. Все старые входы отзываются. */
  async finishPasswordReset(ticketId: string, pollSecret: string, password: string): Promise<IssuedSession> {
    checkPassword(password)
    const ticket = await this.ticketForPoll(ticketId, pollSecret)
    const now = this.now()
    if (ticket.kind !== 'reset' || !ticket.accountId) throw new HubIdError('ticket_not_found')
    if (ticket.expiresAt <= now) throw new HubIdError('ticket_expired')
    if (ticket.status !== 'confirmed') throw new HubIdError(ticket.status === 'pending' ? 'not_confirmed' : 'ticket_used')
    if (!(await this.repo.updateTicket(ticket.id, 'confirmed', { status: 'claimed', claimedAt: now }))) throw new HubIdError('ticket_used')
    const account = await this.repo.updateAccount(ticket.accountId, { passwordHash: await this.hash(password) }, now)
    await this.repo.revokeAllSessions(account.id, now)
    await this.repo.audit({ accountId: account.id, actor: account.id, action: 'password_reset', details: { via: 'telegram' } }, now)
    if (account.status === 'blocked') throw new HubIdError('blocked')
    return this.issueSession(account, ticket.contour, ticket.app, ticket.deviceName, 'reset')
  }

  private async pendingTicketByCode(code: string): Promise<Ticket> {
    const ticket = await this.repo.ticketByCode(code)
    if (!ticket) throw new HubIdError('ticket_not_found')
    if (ticket.status !== 'pending') throw new HubIdError('ticket_used')
    if (ticket.expiresAt <= this.now()) throw new HubIdError('ticket_expired')
    return ticket
  }

  /** Какой билет открыли в боте — бот решает, спрашивать ли номер. */
  async botTicket(code: string): Promise<{ kind: TicketKind; contour: Contour; needsContact: boolean }> {
    const ticket = await this.pendingTicketByCode(code)
    return { kind: ticket.kind, contour: ticket.contour, needsContact: ticket.kind !== 'reset' }
  }

  /**
   * Бот открыл ссылку: билет закрепляется за этим Telegram (с другого им не подтвердить)
   * и бот узнаёт, что показать. Билет чужого контура бот не видит.
   */
  async botOpen(code: string, tg: TelegramUser, contour: Contour): Promise<BotOpenedTicket> {
    const ticket = await this.pendingTicketByCode(code)
    if (ticket.contour !== contour) throw new HubIdError('ticket_not_found')
    const bound = await this.repo.bindTicketTelegram(ticket.id, tg.id)
    if (!bound) throw new HubIdError('ticket_used', 'Эту ссылку уже открыли в другом Telegram — начните заново')
    const linked = ticket.kind === 'telegram' ? await this.repo.accountByTgId(tg.id) : null
    const target = ticket.kind === 'reset' && ticket.accountId ? await this.repo.accountById(ticket.accountId) : null
    return {
      kind: ticket.kind,
      contour: ticket.contour,
      app: ticket.app,
      deviceName: ticket.deviceName,
      needsContact: ticket.kind === 'register' || (ticket.kind === 'telegram' && !linked),
      phone: target?.phone ?? null,
    }
  }

  /** Аккаунт, к которому привязан этот Telegram (для склейки в боте). */
  async accountByTelegram(tgId: number): Promise<Account | null> {
    return this.repo.accountByTgId(tgId)
  }

  /** Код билета, который этот Telegram открыл и ждёт номер (пришёл контакт — к какому билету он). */
  async botPendingCode(tgId: number, contour: Contour): Promise<string | null> {
    return (await this.repo.pendingTicketForTelegram(tgId, contour, this.now()))?.code ?? null
  }

  /**
   * Человек подтвердил в боте. `contactPhone` — номер из «Поделиться контактом» (бот обязан
   * проверить, что контакт свой: contact.user_id === from.id). Для сброса номер не нужен.
   */
  async botConfirm(code: string, tg: TelegramUser, contactPhone: string | null): Promise<BotConfirmResult> {
    const ticket = await this.pendingTicketByCode(code)
    if (ticket.tgId !== null && ticket.tgId !== tg.id) throw new HubIdError('ticket_used', 'Эту ссылку уже открыли в другом Telegram — начните заново')
    const now = this.now()
    let account: Account
    let created = false
    const linked = ticket.kind === 'telegram' ? await this.repo.accountByTgId(tg.id) : null

    if (linked) {
      // Вход через Telegram, который уже привязан: номер не нужен.
      account = linked
    } else if (ticket.kind === 'reset') {
      const target = ticket.accountId ? await this.repo.accountById(ticket.accountId) : null
      if (!target || target.tgId !== tg.id) throw new HubIdError('not_linked')
      account = target
    } else {
      if (!contactPhone) throw new HubIdError('invalid_phone')
      const { phone, key } = parsePhone(contactPhone)
      const result = ticket.kind === 'register'
        ? await this.confirmRegistration(ticket, tg, key, now)
        : await this.telegramAccount(tg, phone, key, now)
      account = result.account
      created = result.created
    }
    if (account.status === 'blocked') throw new HubIdError('blocked')
    const done = await this.repo.updateTicket(ticket.id, 'pending', { status: 'confirmed', accountId: account.id, tgId: tg.id, confirmedAt: now })
    if (!done) throw new HubIdError('ticket_used')
    await this.repo.audit({ accountId: account.id, actor: `tg:${tg.id}`, action: `bot_${ticket.kind}`, details: { contour: ticket.contour } }, now)
    return { kind: ticket.kind, account: publicAccount(account), created }
  }

  /** «Это не я» в боте: страница увидит отказ. */
  async botReject(code: string, tg: TelegramUser): Promise<void> {
    const ticket = await this.pendingTicketByCode(code)
    if (ticket.tgId !== null && ticket.tgId !== tg.id) throw new HubIdError('ticket_used')
    await this.repo.updateTicket(ticket.id, 'pending', { status: 'rejected', tgId: tg.id })
  }

  private async attachTelegram(account: Account, tg: TelegramUser, now: Date, patch: Parameters<HubIdRepo['updateAccount']>[1] = {}): Promise<Account> {
    try {
      return await this.repo.updateAccount(account.id, { ...patch, tgId: tg.id, tgUsername: tg.username ?? null }, now)
    } catch (error) {
      if (error instanceof TelegramTakenError) throw new HubIdError('telegram_taken')
      throw error
    }
  }

  private async confirmRegistration(ticket: Ticket, tg: TelegramUser, key: string, now: Date): Promise<{ account: Account; created: boolean }> {
    const account = ticket.accountId ? await this.repo.accountById(ticket.accountId) : null
    if (!account) throw new HubIdError('ticket_not_found')
    if (account.phoneKey !== key) throw new HubIdError('phone_mismatch')
    if (account.tgId !== null && account.tgId !== tg.id) throw new HubIdError('telegram_taken')
    const other = await this.repo.accountByTgId(tg.id)
    if (other && other.id !== account.id) throw new HubIdError('telegram_taken')
    const status = account.status === 'blocked' ? 'blocked' : 'active'
    return { account: await this.attachTelegram(account, tg, now, { status, phoneConfirmedAt: now }), created: false }
  }

  /**
   * Вход через Telegram: свой Telegram → свой аккаунт; иначе аккаунт с этим номером без
   * Telegram — привязываем (номер подтверждён контактом); иначе — новый аккаунт без пароля,
   * имя и пароль человек дозаполнит при следующем входе.
   */
  private async telegramAccount(tg: TelegramUser, phone: string, key: string, now: Date): Promise<{ account: Account; created: boolean }> {
    const byTg = await this.repo.accountByTgId(tg.id)
    if (byTg) return { account: byTg, created: false }
    const byPhone = await this.repo.accountByPhoneKey(key)
    if (byPhone) {
      if (byPhone.tgId !== null) throw new HubIdError('telegram_taken')
      if (byPhone.status === 'pending') {
        // Неподтверждённую заявку на этот номер мог оставить кто угодно: её пароль и имя
        // не переходят хозяину номера — он дозаполнит профиль сам.
        await this.repo.audit({ accountId: byPhone.id, actor: `tg:${tg.id}`, action: 'pending_registration_dropped' }, now)
        const patch = { status: 'active' as const, phoneConfirmedAt: now, passwordHash: null, displayName: cleanName(tg.firstName) }
        return { account: await this.attachTelegram(byPhone, tg, now, patch), created: false }
      }
      if (byPhone.status === 'unclaimed') {
        // HUB ID завёл клуб по номеру — хозяин номера забирает его. Пароль, если его успели задать
        // неподтверждённой регистрацией, не переходит: его мог оставить кто угодно.
        await this.repo.audit({ accountId: byPhone.id, actor: `tg:${tg.id}`, action: 'claimed' }, now)
        const patch = { status: 'active' as const, phoneConfirmedAt: now, consentAt: now, passwordHash: null }
        return { account: await this.attachTelegram(byPhone, tg, now, patch), created: false }
      }
      const status = byPhone.status === 'blocked' ? 'blocked' : 'active'
      return { account: await this.attachTelegram(byPhone, tg, now, { status, phoneConfirmedAt: now }), created: false }
    }
    try {
      const account = await this.repo.createAccount({
        phone,
        phoneKey: key,
        displayName: cleanName(tg.firstName),
        passwordHash: null,
        status: 'active',
        tgId: tg.id,
        tgUsername: tg.username ?? null,
        phoneConfirmedAt: now,
        consentAt: now,
        at: now,
      })
      return { account, created: true }
    } catch (error) {
      if (error instanceof TelegramTakenError) throw new HubIdError('telegram_taken')
      if (error instanceof PhoneTakenError) throw new HubIdError('phone_taken')
      throw error
    }
  }

  // ── Токен HUB ID в чужом API (обмен на токен приложения) ────────────────────

  /**
   * Владелец access-токена HUB ID этого контура: ручки обмена в HUB, My Titan и MafBoard
   * меняют его на свой обычный токен. Отзыв сессии и блокировка действуют сразу.
   */
  async accountForAccessToken(token: string, contour: Contour): Promise<{ account: Account; session: Session }> {
    const claims = await verifyAccessToken(token, this.deps.config)
    if (!claims || claims.contour !== contour) throw new HubIdError('session_expired')
    const live = await this.liveSession(claims.sessionId, claims.accountId)
    if (live.account.status !== 'active') throw new HubIdError(live.account.status === 'blocked' ? 'blocked' : 'not_confirmed')
    return live
  }

  // ── Профиль ───────────────────────────────────────────────────────────────

  async me(account: Account, contour: Contour) {
    const now = this.now()
    const [hubAccess, entitlements, passkeys] = await Promise.all([
      contour === 'mafhub' ? this.repo.hubAccessFor(account.id) : Promise.resolve([] as StoredHubAccess[]),
      this.repo.entitlementsFor(account.id),
      this.repo.passkeysFor(account.id),
    ])
    const rpId = this.deps.config.passkey.rpId
    return {
      account: publicAccount(account),
      contour,
      hubClubs: hubAccess.map((a) => ({ clubId: a.clubId, role: a.role })),
      features: contour === 'mafboard' ? activeFeatures(entitlements, now) : [],
      passkeys: passkeys.map((p) => ({
        id: p.id,
        name: p.name,
        createdAt: p.createdAt.toISOString(),
        lastUsedAt: p.lastUsedAt?.toISOString() ?? null,
        // Старый ключ mafboard.com: показать «устарел — создайте новый».
        outdated: p.rpId !== rpId,
      })),
      /** Есть рабочий ключ — предлагать «Создать ключ» не нужно. */
      hasPasskey: passkeys.some((p) => p.rpId === rpId),
    }
  }

  /** Дозаполнение и смена имени и пароля. Первый пароль ставится без старого, смена — только со старым. */
  async updateProfile(account: Account, input: { displayName?: string; password?: string; currentPassword?: string }): Promise<PublicAccount> {
    const now = this.now()
    const patch: Parameters<HubIdRepo['updateAccount']>[1] = {}
    if (input.displayName !== undefined) patch.displayName = cleanName(input.displayName)
    if (input.password !== undefined) {
      checkPassword(input.password)
      if (account.passwordHash && !(input.currentPassword && (await this.verify(input.currentPassword, account.passwordHash)))) {
        throw new HubIdError('wrong_password')
      }
      patch.passwordHash = await this.hash(input.password)
    }
    const updated = await this.repo.updateAccount(account.id, patch, now)
    if (patch.passwordHash) await this.repo.audit({ accountId: account.id, actor: account.id, action: 'password_changed' }, now)
    return publicAccount(updated)
  }

  // ── Права ─────────────────────────────────────────────────────────────────

  async check(account: Account, permission: string, clubId: string | null): Promise<CanResult> {
    const [hubAccess, entitlements, club] = await Promise.all([
      this.repo.hubAccessFor(account.id),
      this.repo.entitlementsFor(account.id),
      clubId ? this.repo.clubState(clubId) : Promise.resolve(null),
    ])
    const staffPermissions =
      clubId && permission.startsWith('hub.perm:') && this.deps.staffPermissions
        ? await this.deps.staffPermissions(clubId, account.id)
        : null
    return can(
      { blocked: account.status === 'blocked', hubAccess, entitlements },
      permission,
      { club, staffPermissions, now: this.now() },
    )
  }

  // ── Панель владельца ──────────────────────────────────────────────────────

  async adminSearch(query: string): Promise<PublicAccount[]> {
    return (await this.repo.searchAccounts(query, ADMIN_LIST_LIMIT)).map(publicAccount)
  }

  async adminAccount(accountId: string) {
    const account = await this.repo.accountById(accountId)
    if (!account) throw new HubIdError('not_found')
    const now = this.now()
    const [sessions, hubAccess, entitlements, keys, audit] = await Promise.all([
      this.repo.liveSessions(account.id, now),
      this.repo.hubAccessFor(account.id),
      this.repo.entitlementsFor(account.id),
      this.repo.passkeysFor(account.id),
      this.repo.auditFor(account.id, 50),
    ])
    const rpId = this.deps.config.passkey.rpId
    return {
      account: { ...publicAccount(account), status: account.status, createdAt: account.createdAt.toISOString() },
      sessions,
      hubAccess,
      entitlements,
      features: activeFeatures(entitlements, now),
      passkeys: { active: keys.filter((k) => k.rpId === rpId).length, outdated: keys.filter((k) => k.rpId !== rpId).length },
      audit,
    }
  }

  private async adminTarget(accountId: string): Promise<Account> {
    const account = await this.repo.accountById(accountId)
    if (!account) throw new HubIdError('not_found')
    return account
  }

  async adminGrantEntitlement(
    actor: string,
    input: {
      accountId: string
      product: string
      feature: string
      kind: EntitlementKind
      endsAt: Date | null
      paymentMethod: PaymentMethod
      amount: number | null
      note: string | null
    },
  ): Promise<StoredEntitlement> {
    const { product, feature } = input
    if (!isPaidFeature(product, feature)) throw new HubIdError('invalid_entitlement')
    if (input.kind === 'subscription' && !input.endsAt) throw new HubIdError('invalid_entitlement', 'Для подписки нужна дата окончания')
    await this.adminTarget(input.accountId)
    const now = this.now()
    const granted = await this.repo.grantEntitlement({
      accountId: input.accountId,
      product,
      feature,
      kind: input.kind,
      endsAt: input.kind === 'lifetime' ? null : input.endsAt,
      paymentMethod: input.paymentMethod,
      amount: input.amount,
      note: input.note,
      grantedBy: actor,
      grantedAt: now,
    })
    await this.repo.audit({ accountId: input.accountId, actor, action: 'entitlement_granted', details: { product, feature, kind: input.kind, paymentMethod: input.paymentMethod, amount: input.amount } }, now)
    return granted
  }

  async adminRevokeEntitlement(actor: string, entitlementId: string): Promise<void> {
    const revoked = await this.repo.revokeEntitlement(entitlementId, actor, this.now())
    if (!revoked) throw new HubIdError('not_found')
    await this.repo.audit({ accountId: revoked.accountId, actor, action: 'entitlement_revoked', details: { product: revoked.product, feature: revoked.feature } }, this.now())
  }

  async adminGrantHubAccess(actor: string, accountId: string, clubId: string, role: ClubRole): Promise<StoredHubAccess> {
    const account = await this.adminTarget(accountId)
    if (!(await this.repo.clubState(clubId))) throw new HubIdError('not_found', 'Клуб не найден')
    const now = this.now()
    const access = await this.repo.grantHubAccess({ accountId: account.id, clubId, role, grantedBy: actor, at: now })
    await this.repo.audit({ accountId: account.id, actor, action: 'hub_access_granted', details: { clubId, role } }, now)
    return access
  }

  async adminRevokeHubAccess(actor: string, accountId: string, clubId: string): Promise<void> {
    const now = this.now()
    if (!(await this.repo.revokeHubAccess(accountId, clubId, now))) throw new HubIdError('not_found')
    await this.repo.audit({ accountId, actor, action: 'hub_access_revoked', details: { clubId } }, now)
  }

  /** Сброс пароля «через владельца»: новый пароль, все входы человека отзываются. */
  async adminSetPassword(actor: string, accountId: string, password: string): Promise<void> {
    checkPassword(password)
    await this.adminTarget(accountId)
    const now = this.now()
    await this.repo.updateAccount(accountId, { passwordHash: await this.hash(password) }, now)
    await this.repo.revokeAllSessions(accountId, now)
    await this.repo.audit({ accountId, actor, action: 'password_reset', details: { via: 'owner' } }, now)
  }

  async adminSetBlocked(actor: string, accountId: string, blocked: boolean): Promise<PublicAccount> {
    const account = await this.adminTarget(accountId)
    const now = this.now()
    // Разблокированная учётка, которую завёл клуб и никто не трогал, снова ждёт хозяина номера.
    const untouched = account.passwordHash === null && account.tgId === null
    const status = blocked ? 'blocked' : account.phoneConfirmedAt ? 'active' : untouched ? 'unclaimed' : 'pending'
    const updated = await this.repo.updateAccount(accountId, { status }, now)
    if (blocked) await this.repo.revokeAllSessions(accountId, now)
    await this.repo.audit({ accountId, actor, action: blocked ? 'blocked' : 'unblocked' }, now)
    return publicAccount(updated)
  }
}
