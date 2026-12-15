// Люди клубов MafHUB для панели владельца платформы: типы без доступа к базам (их берёт и тест панели).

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
  /** Права сотрудника как они действуют: заданные + умолчания. */
  permissions: Record<string, boolean>
  /** Только явно заданные права (остальные — по умолчанию). */
  permissionsSet: Record<string, boolean>
  /** Последний чек в клубе. */
  lastCheckAt: string | null
  checks: number
}

export interface HubPeopleFilter {
  query: string
  clubId: string | null
  role: HubRole | null
}

export interface HubPeopleResult {
  people: HubPerson[]
  clubs: Array<{ id: string; name: string; available: boolean }>
  /** Совпадений больше, чем показано. */
  truncated: boolean
}

export interface HubPersonPatch {
  role?: 'owner' | 'staff' | 'client'
  permissions?: Record<string, boolean>
}

export type HubPersonUpdate = { ok: true; person: HubPersonDetail } | { ok: false; status: 400 | 404 | 409; message: string }

export interface HubPeopleGateway {
  list(filter: HubPeopleFilter, limit: number): Promise<HubPeopleResult>
  get(clubId: string, profileId: string): Promise<HubPersonDetail | null>
  update(clubId: string, profileId: string, patch: HubPersonPatch): Promise<HubPersonUpdate>
}
