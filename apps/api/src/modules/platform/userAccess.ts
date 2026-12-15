import { z } from 'zod'
import { GAME_MODES, MAFBOARD_GAMES, publicCatalog, type GameId, type GameModeId, type MafboardCatalog } from './mafboardCatalog.js'
import { readCatalog } from './catalogService.js'
import type { PlatformStore } from './store.js'

// ─────────────────────────────────────────────────────────────────────────────
// Личный доступ пользователя MafBoard поверх общего каталога.
//   Не задано — как у всех (общий каталог). Задано — решение владельца для этого человека:
//   открыть игру или режим, даже если у всех выключено, или закрыть только ему.
//   Платная игра у всех скрыта, пока владелец не откроет её человеку лично.
// Хранится в настройках платформы под ключом mafboard.access.<userId>.
// ─────────────────────────────────────────────────────────────────────────────

export const ACCESS_PREFIX = 'mafboard.access.'
export const accessKey = (userId: string) => `${ACCESS_PREFIX}${userId}`

const choice = z.boolean().optional()
const gameIds = MAFBOARD_GAMES.map((g) => g.id) as [GameId, ...GameId[]]
const modeIds = GAME_MODES.map((m) => m.id) as [GameModeId, ...GameModeId[]]

export const userAccessSchema = z.object({
  games: z.record(z.enum(gameIds), z.object({
    enabled: choice,
    modes: z.record(z.enum(modeIds), z.boolean()).optional(),
  })).default({}),
  academy: z.object({ enabled: choice }).default({}),
  note: z.string().trim().max(500).optional(),
})

export type UserAccess = z.infer<typeof userAccessSchema>

export const EMPTY_ACCESS: UserAccess = { games: {}, academy: {} }

/** Сохранённое значение → доступ; мусор и незнакомые ключи отбрасываются. */
export function normalizeAccess(raw: unknown): UserAccess {
  const parsed = userAccessSchema.safeParse(raw ?? {})
  if (!parsed.success) return EMPTY_ACCESS
  // Пустые записи игр не храним: «как у всех».
  const games: UserAccess['games'] = {}
  for (const [id, game] of Object.entries(parsed.data.games) as Array<[GameId, UserAccess['games'][GameId]]>) {
    const modes = game?.modes && Object.keys(game.modes).length ? game.modes : undefined
    if (game?.enabled === undefined && !modes) continue
    games[id] = { ...(game?.enabled === undefined ? {} : { enabled: game.enabled }), ...(modes ? { modes } : {}) }
  }
  return { games, academy: parsed.data.academy, ...(parsed.data.note ? { note: parsed.data.note } : {}) }
}

/** Сколько личных решений у человека — для списка пользователей. */
export function accessOverrides(access: UserAccess): number {
  let n = access.academy.enabled === undefined ? 0 : 1
  for (const game of Object.values(access.games)) {
    if (game?.enabled !== undefined) n++
    n += Object.keys(game?.modes ?? {}).length
  }
  return n
}

/**
 * Что видит человек: общий каталог + его личные решения. Без личного доступа (`null`) — гость:
 * платные игры скрыты. Результат — каталог без платности: всё видимое ему доступно.
 */
export function effectiveCatalog(catalog: MafboardCatalog, access: UserAccess | null): MafboardCatalog {
  const games = {} as MafboardCatalog['games']
  for (const { id } of MAFBOARD_GAMES) {
    const base = catalog.games[id]
    const own = access?.games[id]
    const modes = { ...base.modes }
    for (const [mode, on] of Object.entries(own?.modes ?? {}) as Array<[GameModeId, boolean]>) modes[mode] = on
    games[id] = { enabled: own?.enabled ?? (base.enabled && !base.paid), paid: false, modes }
  }
  return {
    games,
    academy: { ...catalog.academy, enabled: access?.academy.enabled ?? catalog.academy.enabled },
  }
}

export interface UserAccessState {
  access: UserAccess
  revision: number
  updatedAt: Date | null
  updatedBy: string | null
}

export async function readUserAccess(store: PlatformStore, userId: string): Promise<UserAccessState> {
  const saved = await store.getSetting(accessKey(userId))
  return { access: normalizeAccess(saved.value), revision: saved.revision, updatedAt: saved.updatedAt, updatedBy: saved.updatedBy }
}

export async function saveUserAccess(
  store: PlatformStore, userId: string, input: unknown, revision: number, actor: string, label: string,
): Promise<{ ok: true; state: UserAccessState } | { ok: false; conflict: UserAccessState }> {
  const next = normalizeAccess(input)
  const saved = await store.putSetting(accessKey(userId), next, revision, actor)
  if (saved === 'conflict') return { ok: false, conflict: await readUserAccess(store, userId) }
  await store.audit({ actor, area: 'mafboard', action: 'user_access_changed', details: { userId, name: label, overrides: accessOverrides(next) } })
  return { ok: true, state: { access: next, revision: saved.revision, updatedAt: saved.updatedAt, updatedBy: saved.updatedBy } }
}

/** Личные доступы всех, у кого они есть: userId → доступ. */
export async function allUserAccess(store: PlatformStore): Promise<Map<string, UserAccess>> {
  const found = await store.listSettings(ACCESS_PREFIX)
  return new Map(found.map(({ key, value }) => [key.slice(ACCESS_PREFIX.length), normalizeAccess(value)]))
}

/** Каталог для приложения вошедшего пользователя. */
export async function readPersonalCatalog(store: PlatformStore, userId: string) {
  const [state, own] = await Promise.all([readCatalog(store), readUserAccess(store, userId)])
  return publicCatalog(effectiveCatalog(state.catalog, own.access), state.revision)
}
