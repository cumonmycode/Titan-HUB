import type { ClubRole } from './catalog.js'
import type { Account, HubIdRepo, LinkKind, StoredLink } from './repo.js'

// ─────────────────────────────────────────────────────────────────────────────
// Склейка: у человека уже есть профили — в базах клубов MafHUB (profiles) и в MafBoard
// (mb_users). С его согласия в боте они привязываются к HUB ID (hub_id_links), и вход
// по HUB ID открывает те же клубы, роли, бонусы и историю.
//
// Свой профиль — тот, где тот же Telegram или тот же номер (номер HUB ID подтверждён
// контактом в боте). Профиль, к которому привязан другой Telegram, — чужой, его не трогаем.
// Сотрудник и владелец клуба сохраняют доступ к HUB: он у них уже был, склейка его переносит.
// ─────────────────────────────────────────────────────────────────────────────

export interface PersonCandidate {
  kind: LinkKind
  clubId: string | null
  externalId: string
  /** Где профиль: название клуба или «MafBoard». */
  place: string
  /** Ник или имя в профиле. */
  name: string
  /** Роль в клубе (owner, staff, client); у MafBoard — null. */
  role: string | null
}

export interface PeopleDirectory {
  /** Профили этого человека во всех клубах и в MafBoard. */
  find(person: { tgId: number | null; phoneKey: string }): Promise<PersonCandidate[]>
}

const STAFF_ROLES: Record<string, ClubRole> = { owner: 'owner', staff: 'staff', admin: 'staff' }

/** Роль HUB для роли профиля клуба. null — гость, доступа к HUB у него нет. */
export function hubRoleFor(profileRole: string | null): ClubRole | null {
  return (profileRole && STAFF_ROLES[profileRole]) || null
}

export class HubIdLinks {
  constructor(
    private readonly repo: HubIdRepo,
    private readonly directory: PeopleDirectory,
    private readonly now: () => Date,
  ) {}

  /** Свои профили человека, ещё не привязанные ни к кому. */
  async candidates(account: Account): Promise<PersonCandidate[]> {
    const found = await this.directory.find({ tgId: account.tgId, phoneKey: account.phoneKey })
    const free: PersonCandidate[] = []
    for (const candidate of found) {
      if (!(await this.repo.linkByTarget(candidate.kind, candidate.clubId, candidate.externalId))) free.push(candidate)
    }
    return free
  }

  /** Человек согласился в боте: привязать все свои профили. Возвращает привязанные. */
  async linkAll(account: Account, actor: string): Promise<PersonCandidate[]> {
    const linked: PersonCandidate[] = []
    for (const candidate of await this.candidates(account)) {
      if (await this.attach(account, candidate, actor)) linked.push(candidate)
    }
    return linked
  }

  /** Привязать один профиль (новый, созданный самим человеком в приложении, — без отдельного вопроса). */
  async attach(account: Account, candidate: Pick<PersonCandidate, 'kind' | 'clubId' | 'externalId' | 'role'>, actor: string): Promise<boolean> {
    const at = this.now()
    const link = await this.repo.addLink({
      accountId: account.id,
      kind: candidate.kind,
      clubId: candidate.clubId,
      externalId: candidate.externalId,
      consentAt: at,
    })
    if (!link) return false
    const role = candidate.kind === 'club_profile' && candidate.clubId ? hubRoleFor(candidate.role) : null
    if (role && candidate.clubId) {
      const access = await this.repo.hubAccessFor(account.id)
      if (!access.some((a) => a.clubId === candidate.clubId)) {
        await this.repo.grantHubAccess({ accountId: account.id, clubId: candidate.clubId, role, grantedBy: `link:${actor}`, at })
      }
    }
    await this.repo.audit(
      { accountId: account.id, actor, action: 'profile_linked', details: { kind: candidate.kind, clubId: candidate.clubId, externalId: candidate.externalId, hubRole: role } },
      at,
    )
    return true
  }

  /** Доступ к HUB клуба (выдаёт владелец платформы или перенесла склейка). */
  async hubAccess(accountId: string, clubId: string): Promise<ClubRole | null> {
    return (await this.repo.hubAccessFor(accountId)).find((a) => a.clubId === clubId)?.role ?? null
  }

  /**
   * Дозаполнение («Один HUB ID»): чей HUB ID у профиля клуба и чего ему не хватает.
   * null — профиль ещё не связан, приложение предложит связать.
   */
  async upgradeStatus(kind: LinkKind, clubId: string | null, externalId: string, passkeyRpId: string) {
    const link = await this.repo.linkByTarget(kind, clubId, externalId)
    if (!link) return null
    const account = await this.repo.accountById(link.accountId)
    if (!account) return null
    const [keys, free] = await Promise.all([this.repo.passkeysFor(account.id), this.candidates(account)])
    return {
      phone: !!account.phoneConfirmedAt,
      password: !!account.passwordHash,
      passkey: keys.some((k) => k.rpId === passkeyRpId),
      /** Ещё не связанные свои профили в других клубах и MafBoard. */
      unlinked: free.map((p) => ({ place: p.place, name: p.name, kind: p.kind })),
    }
  }

  /**
   * Человек вошёл и в клуб (старым входом), и в HUB ID — связать этот профиль клуба.
   * Профиль должен быть его (тот же номер или Telegram): чужой не привяжем.
   */
  async linkSignedIn(account: Account, target: { kind: LinkKind; clubId: string | null; externalId: string }): Promise<'linked' | 'already' | 'other_account' | 'not_own'> {
    const existing = await this.repo.linkByTarget(target.kind, target.clubId, target.externalId)
    if (existing) return existing.accountId === account.id ? 'already' : 'other_account'
    const own = (await this.candidates(account)).find((p) => p.kind === target.kind && p.clubId === target.clubId && p.externalId === target.externalId)
    if (!own) return 'not_own'
    return (await this.attach(account, own, account.id)) ? 'linked' : 'already'
  }

  /** Привязанный профиль человека в клубе (или в MafBoard — clubId null). */
  async linkFor(accountId: string, kind: LinkKind, clubId: string | null): Promise<StoredLink | null> {
    return (await this.repo.linksFor(accountId)).find((l) => l.kind === kind && l.clubId === clubId) ?? null
  }
}
