import { permissionOn } from '../../lib/permissions.js'
import { computeSubscriptionStatus } from '../../lib/subscription.js'
import type { ClubSubscriptionInfo } from '../../types.js'
import { HUB_FEATURES, isPaidFeature, type ClubRole, type EntitlementKind, type Product } from './catalog.js'

// ─────────────────────────────────────────────────────────────────────────────
// can() — одна проверка «можно ли» для всех приложений. Чистая функция: всё нужное
// (доступы человека, состояние клуба, права сотрудника из клуб-БД) передаётся
// снаружи, поэтому её легко проверить тестом и вызвать из любого места.
//
// Права записываются строкой:
//   hub                    — вход в HUB выбранного клуба
//   hub.feature:<ключ>     — функция HUB включена клубу (club_modules)
//   hub.perm:<ключ>        — право сотрудника (profiles.permissions; владелец — всегда)
//   mafboard:<раздел>      — платный раздел MafBoard (Другие игры, Академия)
//   studio:<раздел>        — платная возможность MafBoard Studio
// ─────────────────────────────────────────────────────────────────────────────

export interface HubAccess {
  clubId: string
  role: ClubRole
}

export interface Entitlement {
  product: Product
  feature: string
  kind: EntitlementKind
  endsAt: Date | null
  revokedAt: Date | null
}

/** Клуб глазами HUB ID: статус, оплата и включённые функции. */
export interface ClubState {
  id: string
  /** Статус клуба в реестре: `active` — работает; иное (`pending`, `suspended`) — не пускаем. */
  status: string
  /** Последняя подписка клуба (как в clubResolver). null — подписки нет. */
  subscription: ClubSubscriptionInfo | null
  /** club_modules: явный false — функция выключена, нет записи — включена (кроме платных). */
  modules: Record<string, boolean>
}

export interface CanSubject {
  blocked: boolean
  hubAccess: readonly HubAccess[]
  entitlements: readonly Entitlement[]
}

export interface CanContext {
  /** Клуб, в котором проверяем права HUB. */
  club?: ClubState | null
  /** Права сотрудника в этом клубе (profiles.permissions). */
  staffPermissions?: Record<string, boolean> | null
  now: Date
}

export type CanReason =
  | 'blocked'
  | 'no_club'
  | 'club_inactive'
  | 'club_unpaid'
  | 'no_hub_access'
  | 'feature_off'
  | 'no_permission'
  | 'not_purchased'
  | 'unknown_permission'

export type CanResult = { ok: true } | { ok: false; reason: CanReason }

const allow: CanResult = { ok: true }
const deny = (reason: CanReason): CanResult => ({ ok: false, reason })

/** Доступ к платному разделу действует: не отозван и (навсегда или срок не вышел). */
export function entitlementActive(e: Entitlement, now: Date): boolean {
  if (e.revokedAt && e.revokedAt <= now) return false
  return e.kind === 'lifetime' || (e.endsAt !== null && e.endsAt > now)
}

/**
 * Клуб может работать: активен и оплачен. Оплату считает тот же расчёт, что и HUB
 * (lib/subscription.ts, с грейсом). После срока клуб не удаляется — он «нерабочий с просьбой оплатить».
 */
export function clubWorking(club: ClubState, now: Date): CanResult {
  if (club.status !== 'active') return deny('club_inactive')
  const subscription = computeSubscriptionStatus(
    { id: club.id, slug: '', name: '', dbName: '', subscription: club.subscription, modules: club.modules },
    now.getTime(),
  )
  return subscription.blocked ? deny('club_unpaid') : allow
}

function hubCheck(subject: CanSubject, permission: string, ctx: CanContext): CanResult {
  const club = ctx.club
  if (!club) return deny('no_club')
  const access = subject.hubAccess.find((a) => a.clubId === club.id)
  if (!access) return deny('no_hub_access')
  const working = clubWorking(club, ctx.now)
  if (!working.ok) return working
  if (permission === 'hub') return allow

  const [kind, key] = permission.split(':', 2) as [string, string | undefined]
  if (!key) return deny('unknown_permission')
  if (kind === 'hub.feature') {
    if (!Object.hasOwn(HUB_FEATURES, key)) return deny('unknown_permission')
    // Платные функции выключены, пока их не включили клубу; остальные — включены без записи.
    const paid = HUB_FEATURES[key]?.paid === true
    const flag = club.modules[key]
    return (paid ? flag === true : flag !== false) ? allow : deny('feature_off')
  }
  if (kind === 'hub.perm') {
    if (access.role === 'owner') return allow
    return permissionOn(ctx.staffPermissions, key) ? allow : deny('no_permission')
  }
  return deny('unknown_permission')
}

export function can(subject: CanSubject, permission: string, ctx: CanContext): CanResult {
  if (subject.blocked) return deny('blocked')
  if (permission === 'hub' || permission.startsWith('hub.')) return hubCheck(subject, permission, ctx)

  const [product, feature] = permission.split(':', 2) as [string, string | undefined]
  if (!feature || !isPaidFeature(product, feature)) return deny('unknown_permission')
  const owned = subject.entitlements.some(
    (e) => e.product === product && e.feature === feature && entitlementActive(e, ctx.now),
  )
  return owned ? allow : deny('not_purchased')
}

/** Открытые платные разделы — для /me: приложение по ним снимает замки. */
export function activeFeatures(entitlements: readonly Entitlement[], now: Date): string[] {
  const keys = entitlements.filter((e) => entitlementActive(e, now)).map((e) => `${e.product}:${e.feature}`)
  return [...new Set(keys)].sort()
}
