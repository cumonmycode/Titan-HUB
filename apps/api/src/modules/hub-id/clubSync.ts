// ─────────────────────────────────────────────────────────────────────────────
// Сквозные клиенты: у каждого человека с номером в любом клубе — один HUB ID.
// Профиль клуба (клиент, сотрудник, президент) привязывается к HUB ID по номеру телефона;
// нет HUB ID с таким номером — заводим «незабранный» (без пароля и Telegram), домашний клуб —
// тот, где человека завели первым. Человек забирает HUB ID, подтвердив номер в боте.
// Синхронизация идемпотентна: уже привязанные профили пропускаются, повторный запуск ничего не меняет.
// ─────────────────────────────────────────────────────────────────────────────
import type { HubIdLinks } from './links.js'
import { normalizePhone, phoneKey } from './phone.js'
import { PhoneTakenError, type Account, type HubIdRepo } from './repo.js'

/** Профиль клуба, который может стать частью HUB ID. */
export interface ClubProfileRow {
  clubId: string
  profileId: string
  nickname: string
  phone: string | null
  /** Telegram профиля в клубе, если его привязал бот клуба. */
  tgId: string | null
  role: string
  isResident: boolean
  createdAt: Date
}

export interface ClubProfileSource {
  /** Живые клубы в порядке создания: первый клуб человека становится домашним. */
  clubIds(): Promise<string[]>
  /** Профили клуба с номером: клиенты, сотрудники и президенты, без удалённых и неподтверждённых. */
  profiles(clubId: string): Promise<ClubProfileRow[]>
  profile(clubId: string, profileId: string): Promise<ClubProfileRow | null>
}

export interface ClubSyncResult {
  accountsCreated: number
  linked: number
  skipped: number
}

const SYNCED_ROLES = new Set(['client', 'staff', 'owner'])
const ROLE_RANK: Record<string, number> = { owner: 0, staff: 1, client: 2 }

/** Кого из нескольких профилей одного номера в клубе привязать: президент, сотрудник, резидент, старший. */
function byPriority(a: ClubProfileRow, b: ClubProfileRow): number {
  return (ROLE_RANK[a.role] ?? 9) - (ROLE_RANK[b.role] ?? 9)
    || Number(b.isResident) - Number(a.isResident)
    || a.createdAt.getTime() - b.createdAt.getTime()
}

/** Российский номер с кодом на 0 — заглушка (демо-клуб, «+7 000 …»): HUB ID на неё не заводим. */
function looksReal(phone: string): boolean {
  return !(phone.startsWith('+7') && phoneKey(phone).startsWith('0'))
}

export class HubIdClubSync {
  constructor(
    private readonly repo: HubIdRepo,
    private readonly links: HubIdLinks,
    private readonly source: ClubProfileSource,
    private readonly now: () => Date,
  ) {}

  async syncAll(): Promise<ClubSyncResult> {
    const total: ClubSyncResult = { accountsCreated: 0, linked: 0, skipped: 0 }
    for (const clubId of await this.source.clubIds()) {
      const rows = (await this.source.profiles(clubId)).sort(byPriority)
      for (const row of rows) {
        const result = await this.syncRow(row)
        total.accountsCreated += result.accountsCreated
        total.linked += result.linked
        total.skipped += result.skipped
      }
    }
    return total
  }

  /** Один профиль — сразу после того, как его завели в HUB клуба. */
  async syncProfile(clubId: string, profileId: string): Promise<ClubSyncResult> {
    const row = await this.source.profile(clubId, profileId)
    return row ? this.syncRow(row) : { accountsCreated: 0, linked: 0, skipped: 1 }
  }

  private async syncRow(row: ClubProfileRow): Promise<ClubSyncResult> {
    const skipped: ClubSyncResult = { accountsCreated: 0, linked: 0, skipped: 1 }
    if (!SYNCED_ROLES.has(row.role)) return skipped
    const phone = normalizePhone(row.phone ?? '')
    if (!phone || !looksReal(phone)) return skipped
    if (await this.repo.linkByTarget('club_profile', row.clubId, row.profileId)) return skipped

    const { account, created } = await this.accountFor(phone, row)
    // Номер совпал, а Telegram у профиля чужой: скорее всего, номер в клубе ввели с ошибкой — не склеиваем.
    if (row.tgId !== null && account.tgId !== null && String(account.tgId) !== row.tgId) return { ...skipped, accountsCreated: Number(created) }
    // В клубе у человека уже есть привязанный профиль (дубль номера в одной базе) — второй не трогаем.
    if (await this.links.linkFor(account.id, 'club_profile', row.clubId)) return { ...skipped, accountsCreated: Number(created) }

    const attached = await this.links.attach(account, { kind: 'club_profile', clubId: row.clubId, externalId: row.profileId, role: row.role }, 'sync')
    if (account.homeClubId === null) await this.repo.updateAccount(account.id, { homeClubId: row.clubId }, this.now())
    return { accountsCreated: Number(created), linked: Number(attached), skipped: Number(!attached) }
  }

  private async accountFor(phone: string, row: ClubProfileRow): Promise<{ account: Account; created: boolean }> {
    const key = phoneKey(phone)
    const existing = await this.repo.accountByPhoneKey(key)
    if (existing) return { account: existing, created: false }
    const at = this.now()
    try {
      const account = await this.repo.createAccount({
        phone,
        phoneKey: key,
        displayName: row.nickname,
        passwordHash: null,
        status: 'unclaimed',
        consentAt: null,
        homeClubId: row.clubId,
        at,
      })
      await this.repo.audit({ accountId: account.id, actor: 'sync', action: 'account_from_club', details: { clubId: row.clubId } }, at)
      return { account, created: true }
    } catch (error) {
      // Тот же номер завели параллельно (вход в бот, другая синхронизация) — берём готовый.
      if (!(error instanceof PhoneTakenError)) throw error
      const raced = await this.repo.accountByPhoneKey(key)
      if (!raced) throw error
      return { account: raced, created: false }
    }
  }
}
