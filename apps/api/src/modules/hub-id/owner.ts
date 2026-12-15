import type { HubIdRepo } from './repo.js'
import { HubIdError, type HubIdService } from './service.js'

// ─────────────────────────────────────────────────────────────────────────────
// Владелец платформы входит в панель admin.mafhub.pro своим HUB ID (контур mafhub).
//   1. Один раз HUB ID привязывается к суперадмину — только пока владелец вошёл старым
//      входом (пароль + passkey суперадмина): так чужой HUB ID стать владельцем не может.
//   2. Дальше вход по HUB ID выдаёт обычный токен суперадмина — панель, /api/superadmin/*
//      и /api/hub-id/v1/admin/* принимают его как раньше.
//   3. После первого входа по HUB ID старый вход суперадмина выключается (legacyEnabled).
// ─────────────────────────────────────────────────────────────────────────────

export interface OwnerStatus {
  /** HUB ID владельца уже привязан. */
  ownerBound: boolean
  /** Старый вход суперадмина ещё работает: владелец ни разу не вошёл по HUB ID. */
  legacyEnabled: boolean
}

export class HubIdOwners {
  constructor(
    private readonly repo: HubIdRepo,
    private readonly service: HubIdService,
    private readonly now: () => Date,
  ) {}

  async status(): Promise<OwnerStatus> {
    const owners = await this.repo.platformOwners()
    return { ownerBound: owners.length > 0, legacyEnabled: !owners.some((o) => o.lastLoginAt !== null) }
  }

  /** Вход в панель по access-токену HUB ID. Возвращает суперадмина, от имени которого работает панель. */
  async login(accessToken: string): Promise<{ superadminId: string; accountId: string }> {
    const { account } = await this.service.accountForAccessToken(accessToken, 'mafhub')
    const owner = (await this.repo.platformOwners()).find((o) => o.accountId === account.id)
    if (!owner) throw new HubIdError('not_owner')
    const at = this.now()
    await this.repo.touchPlatformOwner(account.id, at)
    await this.repo.audit({ accountId: account.id, actor: account.id, action: 'owner_login' }, at)
    return { superadminId: owner.superadminId, accountId: account.id }
  }

  /** Привязать HUB ID к суперадмину, вошедшему старым входом, — и сразу войти. */
  async bind(accessToken: string, superadminId: string): Promise<{ superadminId: string; accountId: string }> {
    const { account } = await this.service.accountForAccessToken(accessToken, 'mafhub')
    const at = this.now()
    await this.repo.bindPlatformOwner(account.id, superadminId, at)
    await this.repo.audit({ accountId: account.id, actor: `sa:${superadminId}`, action: 'owner_bound' }, at)
    return this.login(accessToken)
  }
}
