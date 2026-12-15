import { getClubDb, sql } from '@titan/database'
import { buildClubConnString } from '../../lib/clubResolver.js'
import { getSharedRedis } from '../../lib/redis.js'
import { readHubIdConfig } from './config.js'
import { runHubIdMigrations } from './migrations.js'
import { HubIdPasskeys, type ChallengeStore } from './passkeys.js'
import { PgHubIdRepo } from './pgRepo.js'
import { createHubIdRouter, type RateLimiter, type RuntimeResolver, type HubIdRuntime } from './router.js'
import { HubIdService } from './service.js'
import type { Contour } from './catalog.js'
import { HubIdLinks } from './links.js'
import { PgPeopleDirectory } from './people.js'
import { HubIdOwners } from './owner.js'
import type { HubIdBotDeps, HubIdBotPort } from './bot.js'

// ─────────────────────────────────────────────────────────────────────────────
// Сборка HUB ID для прода. Подключение:
//   app.ts   → app.route('/api/hub-id', hubIdRouter)
//   index.ts → startHubId() после старта сервера (миграции control-БД, не бросает).
// Без CONTROL_DATABASE_URL / HUB_ID_JWT_SECRET модуль выключен: ручки отвечают 503,
// остальной API работает как раньше. Боты контуров зовут getHubIdService().
// ─────────────────────────────────────────────────────────────────────────────

type Row = Record<string, unknown>
const rows = (res: unknown): Row[] => (Array.isArray(res) ? res : ((res as { rows?: Row[] }).rows ?? [])) as Row[]

const redisLimiter: RateLimiter = {
  async hit(key, limit, windowSec, options) {
    try {
      // Атомарно: окно создаётся вместе со счётчиком (SET NX EX), ключ без срока не появится.
      const results = await getSharedRedis().multi().set(key, '0', 'EX', windowSec, 'NX').incr(key).exec()
      const count = Number(results?.[1]?.[1])
      if (!Number.isFinite(count)) throw new Error('пустой ответ Redis')
      return count <= limit
    } catch {
      // Как MafBoard: без Redis не блокируем — кроме защиты от подбора паролей.
      return !options?.failClosed
    }
  },
}

const redisChallenges: ChallengeStore = {
  async put(key, value, ttlSec) {
    await getSharedRedis().set(key, value, 'EX', ttlSec)
  },
  async take(key) {
    const results = await getSharedRedis().multi().get(key).del(key).exec()
    const value = results?.[0]?.[1]
    return typeof value === 'string' ? value : null
  },
}

let runtime: HubIdRuntime | null = null
let links: HubIdLinks | null = null
let owners: HubIdOwners | null = null

const resolveRuntime: RuntimeResolver = () => {
  if (runtime) return runtime
  const result = readHubIdConfig()
  if (!result.ok) return { error: result.error }
  const { config } = result
  try {
    const control = getClubDb(config.controlDatabaseUrl)
    const repo = new PgHubIdRepo(control)
    const now = () => new Date()
    const service = new HubIdService({
      repo,
      config,
      now,
      // Права сотрудника — в его профиле клуба, связанном с HUB ID при склейке (hub_id_links).
      async staffPermissions(clubId, accountId) {
        const link = rows(
          await control.execute(sql`
            SELECT c.db_name, l.external_id FROM hub_id_links l JOIN clubs c ON c.id = l.club_id
            WHERE l.kind = 'club_profile' AND l.account_id = ${accountId}::uuid AND l.club_id = ${clubId}::uuid
            LIMIT 1
          `),
        )[0]
        if (!link) return null
        const clubDb = getClubDb(buildClubConnString(String(link['db_name'])))
        const profile = rows(
          await clubDb.execute(sql`SELECT permissions FROM profiles WHERE id = ${String(link['external_id'])}::uuid AND deleted_at IS NULL`),
        )[0]
        return (profile?.['permissions'] as Record<string, boolean> | null | undefined) ?? null
      },
    })
    owners = new HubIdOwners(repo, service, now)
    links = new HubIdLinks(repo, new PgPeopleDirectory(control, process.env['MAFBOARD_DATABASE_URL']?.trim() || null), now)
    runtime = {
      service,
      passkeys: new HubIdPasskeys(service, repo, config, redisChallenges, now),
      config,
      limiter: redisLimiter,
    }
    return runtime
  } catch (error) {
    return { error: `не удалось подключить control-БД: ${error instanceof Error ? error.message : String(error)}` }
  }
}

export const hubIdRouter = createHubIdRouter(resolveRuntime)

/** Сервис для ботов контуров (подтверждение номера, вход через Telegram, сброс пароля). null — модуль выключен. */
export function getHubIdService(): HubIdService | null {
  const rt = resolveRuntime()
  return 'error' in rt ? null : rt.service
}

/** Склейка профилей (боты, ручки обмена). null — модуль выключен. */
export function getHubIdLinks(): HubIdLinks | null {
  const rt = resolveRuntime()
  return 'error' in rt ? null : links
}

/** Вход владельца платформы в панель по HUB ID. null — модуль выключен. */
export function getHubIdOwners(): HubIdOwners | null {
  const rt = resolveRuntime()
  return 'error' in rt ? null : owners
}

/** Всё, что нужно боту контура для HUB ID. null — модуль выключен (бот работает как раньше). */
export function hubIdBotDeps(contour: Contour, port: HubIdBotPort): HubIdBotDeps | null {
  const service = getHubIdService()
  return service ? { service, links: getHubIdLinks(), contour, port } : null
}

/** Старт: таблицы HUB ID в control-БД. Никогда не бросает — сбой HUB ID не мешает HUB. */
export async function startHubId(): Promise<void> {
  const result = readHubIdConfig()
  if (!result.ok) {
    console.log(`[hub-id] модуль выключен: ${result.error}`)
    return
  }
  try {
    await runHubIdMigrations(getClubDb(result.config.controlDatabaseUrl))
    console.log('🪪 HUB ID: таблицы готовы')
  } catch (error) {
    console.error('[hub-id] старт не удался — ручки HUB ID могут отвечать ошибкой', error)
  }
}
