// ─── Типы ответов панели владельца (/api/superadmin/panel/*) и HUB ID (/api/hub-id/v1/admin/*) ───

export interface AuditRecord {
  at: string
  actor: string
  area: string
  action: string
  details: Record<string, unknown>
}

export interface PanelOverview {
  mafboard: { users: number; clubs: number; gamesDay: number; gamesWeek: number } | null
  hubId: { accounts: number; blocked: number } | null
  audit: AuditRecord[]
}

export interface MafboardApplication {
  id: string
  name: string
  city: string | null
  createdAt: string
  applicant: { name: string; username: string | null } | null
}

export interface PanelInbox {
  mafboard: { available: boolean; applications: MafboardApplication[] }
}

export type GameModeId = 'classic' | 'kids' | 'teens' | 'adult'

export interface GameSettings { enabled: boolean; paid: boolean; modes: Record<GameModeId, boolean> }
export interface TrackSettings { enabled: boolean; lessons: boolean[] }

export interface MafboardCatalog {
  games: Record<string, GameSettings>
  academy: { enabled: boolean; tracks: Record<string, TrackSettings> }
}

export interface CatalogResponse {
  catalog: MafboardCatalog
  revision: number
  updatedAt: string | null
  updatedBy: string | null
  changes?: number
  meta: {
    games: Array<{ id: string; title: string; blurb: string; content: string }>
    modes: Array<{ id: GameModeId; title: string }>
    tracks: Array<{ id: string; title: string; lessons: string[] }>
  }
}

// ── Люди клубов MafHUB ───────────────────────────────────────────────────────

export type HubRole = 'owner' | 'staff' | 'client' | 'tablet'

export interface HubPerson {
  clubId: string
  clubName: string
  id: string
  nickname: string
  fullName: string | null
  role: HubRole
  phone: string | null
  tgUsername: string | null
  photoUrl: string | null
  balance: number
  bonusPoints: number
  isResident: boolean
  registrationStatus: string | null
  createdAt: string
}

export interface HubPersonDetail extends HubPerson {
  permissions: Record<string, boolean>
  permissionsSet: Record<string, boolean>
  lastCheckAt: string | null
  checks: number
}

export interface HubPeopleResponse {
  people: HubPerson[]
  clubs: Array<{ id: string; name: string; available: boolean }>
  truncated: boolean
}

export interface HubPersonResponse {
  person: HubPersonDetail
  permissions: Array<{ key: string; label: string; byDefault: boolean }>
}

// ── Пользователи MafBoard ────────────────────────────────────────────────────

export interface MafboardPanelUser {
  id: string
  name: string
  username: string | null
  phone: string | null
  gomafia: { id: number; nickname: string; club: string | null } | null
  gomafiaRole: 'president' | 'host' | null
  clubs: Array<{ id: string; name: string; role: 'owner' | 'judge' }>
  gamesHosted: number
  lastGameAt: string | null
  lastSeenAt: string | null
  createdAt: string
  overrides?: number
}

export interface UserAccess {
  games: Partial<Record<string, { enabled?: boolean; modes?: Partial<Record<GameModeId, boolean>> }>>
  academy: { enabled?: boolean }
  note?: string
}

export interface MafboardUserCard {
  user: MafboardPanelUser
  access: UserAccess
  revision: number
  updatedAt: string | null
  updatedBy: string | null
  catalog: MafboardCatalog
  effective: { games: Array<{ id: string; modes: GameModeId[] }>; academy: { enabled: boolean } }
  clubs: Array<{ id: string; name: string; city: string | null }>
  meta: CatalogResponse['meta']
}

// ── HUB ID ────────────────────────────────────────────────────────────────────

export interface HubIdPublicAccount {
  id: string
  phone: string
  displayName: string | null
  telegram: { linked: boolean; username: string | null }
  hasPassword: boolean
  needsProfile: boolean
}

export interface HubIdAccess {
  id: string
  clubId: string
  role: 'owner' | 'staff'
  grantedBy: string
  grantedAt: string
  revokedAt: string | null
}

export interface HubIdEntitlement {
  id: string
  product: 'mafboard' | 'studio'
  feature: string
  kind: 'subscription' | 'lifetime'
  endsAt: string | null
  revokedAt: string | null
  paymentMethod: 'cash' | 'invoice' | 'gift'
  amount: number | null
  note: string | null
  grantedAt: string
}

export interface HubIdAccountDetail {
  account: HubIdPublicAccount & { status: 'pending' | 'active' | 'blocked'; createdAt: string }
  sessions: Array<{ id: string; app: string; deviceName: string; method: string; lastUsedAt: string }>
  hubAccess: HubIdAccess[]
  entitlements: HubIdEntitlement[]
  passkeys: { mafhub: number; mafboard: number }
  audit: Array<{ id: number; at: string; actor: string; action: string; details: Record<string, unknown> }>
}

/** Платные разделы HUB ID — те же ключи, что в apps/api/src/modules/hub-id/catalog.ts (PAID_FEATURES). */
export const PAID_FEATURES: Array<{ product: 'mafboard' | 'studio'; feature: string; label: string; app: string }> = [
  { product: 'mafboard', feature: 'party_games', label: '«Другие игры»', app: 'MafBoard' },
  { product: 'mafboard', feature: 'academy', label: '«Академия мафии»', app: 'MafBoard' },
  { product: 'studio', feature: 'pro', label: 'Studio Pro', app: 'MafBoard Studio' },
]
