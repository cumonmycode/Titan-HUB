import { getClubDb, sql } from '@titan/database'
import { buildClubConnString } from '../../lib/clubResolver.js'
import { rootDomainOf } from '../../lib/rootDomains.js'
import { getSharedRedis } from '../../lib/redis.js'
import { readHubIdConfig } from './config.js'
import { runHubIdMigrations } from './migrations.js'
import { HubIdPasskeys, type ChallengeStore } from './passkeys.js'
import { PgHubIdRepo } from './pgRepo.js'
import { createHubIdRouter, type RateLimiter, type RuntimeResolver, type HubIdRuntime } from './router.js'
import { HubIdService } from './service.js'
import type { Contour } from './catalog.js'
import { HubIdLinks } from './links.js'
import { PgClubProfileReader, PgClubProfileSource, PgPeopleDirectory } from './people.js'
import { HubIdCrossClub } from './crossClub.js'
import { HubIdClubSync } from './clubSync.js'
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
let clubSync: HubIdClubSync | null = null
let crossClub: HubIdCrossClub | null = null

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
    clubSync = new HubIdClubSync(repo, links, new PgClubProfileSource(control), now)
    crossClub = new HubIdCrossClub(repo, links, new PgClubProfileReader(control))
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

/** Домен общего passkey (mafhub.pro) — чтобы отличать рабочие ключи от устаревших. */
export function hubIdPasskeyRpId(): string | null {
  const rt = resolveRuntime()
  return 'error' in rt ? null : rt.config.passkey.rpId
}

/** Склейка профилей (боты, ручки обмена). null — модуль выключен. */
export function getHubIdLinks(): HubIdLinks | null {
  const rt = resolveRuntime()
  return 'error' in rt ? null : links
}

/** Человек из другого клуба: поиск по номеру и перенос в этот клуб. null — модуль выключен. */
export function getHubIdCrossClub(): HubIdCrossClub | null {
  const rt = resolveRuntime()
  return 'error' in rt ? null : crossClub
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
    return
  }
  // Сквозные клиенты: профили всех клубов → HUB ID. Сразу после старта и дальше по расписанию
  // (страховка для профилей, заведённых мимо HUB: бот, сайт, импорт).
  setTimeout(() => void runClubSync(), CLUB_SYNC_FIRST_DELAY_MS)
  setInterval(() => void runClubSync(), CLUB_SYNC_EVERY_MS)
}

const CLUB_SYNC_FIRST_DELAY_MS = 30_000
const CLUB_SYNC_EVERY_MS = 15 * 60_000
/** Ключ блокировки в control-БД: синхронизацию ведёт один процесс за раз. */
const CLUB_SYNC_LOCK = 72_014_001

async function runClubSync(): Promise<void> {
  const result = readHubIdConfig()
  if (!result.ok) return
  resolveRuntime()
  if (!clubSync) return
  const control = getClubDb(result.config.controlDatabaseUrl)
  try {
    const [lock] = rows(await control.execute(sql`SELECT pg_try_advisory_lock(${CLUB_SYNC_LOCK}) AS ok`))
    if (!lock?.['ok']) return
    try {
      const done = await clubSync.syncAll()
      if (done.accountsCreated || done.linked) {
        console.log(`🪪 HUB ID: новых учётных записей ${done.accountsCreated}, привязано профилей клубов ${done.linked}`)
      }
    } finally {
      await control.execute(sql`SELECT pg_advisory_unlock(${CLUB_SYNC_LOCK})`)
    }
  } catch (error) {
    console.error('[hub-id] синхронизация профилей клубов не удалась:', error)
  }
}

/** Профиль клуба только что завели — сразу связываем с HUB ID (тот же номер → тот же человек). Не бросает. */
export async function syncClubProfileToHubId(clubId: string | null, profileId: string): Promise<void> {
  if (!getHubIdService() || !clubSync) return
  try {
    const id = clubId ?? (await mainClubId())
    if (id) await clubSync.syncProfile(id, profileId)
  } catch (error) {
    console.error('[hub-id] профиль клуба не связался с HUB ID:', error)
  }
}

let mainClub: { id: string | null; at: number } | null = null
const MAIN_CLUB_TTL_MS = 5 * 60_000

/** Клуб основного домена (club = null) — тот, чья база указана в DATABASE_URL. */
export async function mainClubId(): Promise<string | null> {
  if (mainClub && Date.now() - mainClub.at < MAIN_CLUB_TTL_MS) return mainClub.id
  const result = readHubIdConfig()
  if (!result.ok) return null
  const dbName = new URL(process.env['DATABASE_URL'] ?? 'postgres://x/none').pathname.replace(/^\//, '')
  const [row] = rows(await getClubDb(result.config.controlDatabaseUrl).execute(sql`SELECT id FROM clubs WHERE db_name = ${dbName} LIMIT 1`))
  mainClub = { id: row ? String(row['id']) : null, at: Date.now() }
  return mainClub.id
}

/** Клубы, которые не показываем в приложении клиента (демо для показа HUB). */
const HIDDEN_APP_CLUBS = new Set(['demo'])

export interface AppClub {
  id: string
  name: string
  /** Адрес API клуба для приложения: клуб основного домена — сам домен (mafhub.pro). */
  host: string
}

/** Клубы для выбора при регистрации в приложении клиента. Пусто — HUB ID выключен. */
export async function listAppClubs(): Promise<AppClub[]> {
  const result = readHubIdConfig()
  if (!result.ok) return []
  const [found, main] = await Promise.all([
    getClubDb(result.config.controlDatabaseUrl).execute(sql`SELECT id, name, slug, subdomain FROM clubs WHERE status = 'active' ORDER BY created_at`),
    mainClubId(),
  ])
  return rows(found)
    .filter((c) => !HIDDEN_APP_CLUBS.has(String(c['slug'])))
    .map((c) => {
      const sub = String(c['subdomain'] ?? '')
      const host = sub.includes('.') ? sub : `${String(c['slug'])}.mafhub.pro`
      return { id: String(c['id']), name: String(c['name']), host: String(c['id']) === main ? (rootDomainOf(host) ?? host) : host }
    })
}
