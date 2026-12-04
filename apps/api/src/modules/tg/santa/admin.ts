/**
 * Тайный Санта в HUB («Маркетинг → Тайный Санта»):
 *   GET /api/telegram/santa       — владельцы: игра и люди по группам (участвуют, отказались,
 *                                   не ответили, не писали боту); без пар;
 *   GET /api/telegram/santa/pairs — только управляющий: кто кому дарит;
 *   PUT /api/telegram/santa/pairs — отдать Санте другого подопечного;
 *   POST …/pairs/draw, …/pairs/send — провести (перемешать) жеребьёвку и разослать пары.
 */
import type { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { sql, type Database } from '@titan/database'
import type { AppEnv } from '../../../types.js'
import { clubForDb, taiUsername } from '../club.js'
import { activeGame, drawPairs, isManager, players, setPair, type DrawResult } from './repo.js'
import { approveAndSend, notifyChanged } from './service.js'
import { botLink } from './text.js'

export type SantaGroup = 'in' | 'out' | 'silent' | 'unreached'

export interface SantaPerson {
  key: string
  group: SantaGroup
  profileId: string | null
  name: string
  photoUrl: string | null
  phone: string | null
  username: string | null
  /** Бот может написать человеку в личку. */
  dmOpen: boolean
  ready: boolean
  lastVisitAt: string | null
}

type Row = Record<string, unknown>
const rowsOf = (res: unknown): Row[] => ((res as { rows?: Row[] }).rows ?? (res as Row[]))
const str = (v: unknown): string | null => (v == null || v === '' ? null : String(v))

/**
 * Все клиенты и сотрудники клуба плюс участники без карточки. Писал боту — значит есть
 * открытый диалог с Tai или вход в приложение через бота (по профилю, основному или
 * дополнительному Telegram).
 */
async function people(db: Database, gameId: string | null): Promise<SantaPerson[]> {
  const res = await db.execute(sql`
    WITH accounts AS (
      SELECT id AS profile_id, tg_id FROM profiles WHERE tg_id IS NOT NULL
      UNION
      SELECT (a.value->>'profileId')::uuid, a.key
      FROM app_settings s, jsonb_each(s.value::jsonb) a WHERE s.key = 'tg_aliases'
    ), reached AS (
      SELECT profile_id, dm_open FROM tai_contacts WHERE profile_id IS NOT NULL
      UNION ALL
      SELECT a.profile_id, c.dm_open FROM accounts a JOIN tai_contacts c ON c.tg_id = a.tg_id
      UNION ALL
      SELECT w.profile_id, true FROM wallet_login_codes w
      WHERE w.status = 'claimed' AND w.tg_id IS NOT NULL AND w.profile_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM tai_contacts c WHERE c.tg_id = w.tg_id)
    ), open_dm AS (
      SELECT profile_id, bool_or(dm_open) AS dm_open FROM reached GROUP BY profile_id
    ), players AS (
      -- Участвует с двух аккаунтов: «да» важнее «нет».
      SELECT DISTINCT ON (COALESCE(sp.profile_id, a.profile_id)::text, CASE WHEN COALESCE(sp.profile_id, a.profile_id) IS NULL THEN sp.tg_id END)
             sp.*, COALESCE(sp.profile_id, a.profile_id) AS pid
      FROM secret_santa_participants sp LEFT JOIN accounts a ON a.tg_id = sp.tg_id
      WHERE sp.game_id = ${gameId}::uuid
      ORDER BY COALESCE(sp.profile_id, a.profile_id)::text, CASE WHEN COALESCE(sp.profile_id, a.profile_id) IS NULL THEN sp.tg_id END, sp.status
    ), visits AS (
      SELECT player_id, max(closed_at) AS last_at FROM checks WHERE status = 'closed' AND player_id IS NOT NULL GROUP BY player_id
    ), base AS (
      SELECT * FROM profiles
      WHERE deleted_at IS NULL AND role <> 'tablet' AND registration_status IS DISTINCT FROM 'pending'
    )
    SELECT p.id AS profile_id, pl.id AS participant_id, COALESCE(p.nickname, pl.name) AS name, p.phone,
           COALESCE(p.tg_username, tc.username) AS username,
           COALESCE(p.photo_url, p.tg_photo_url, p.gomafia_photo_url) AS photo_url,
           pl.status, pl.ready_at IS NOT NULL AS ready,
           CASE WHEN pl.status = 'in' THEN pl.dm_open ELSE COALESCE(o.dm_open, false) END AS dm_open, v.last_at
    FROM base p
    FULL JOIN players pl ON pl.pid = p.id
    LEFT JOIN open_dm o ON o.profile_id = p.id
    LEFT JOIN tai_contacts tc ON tc.tg_id = COALESCE(p.tg_id, pl.tg_id)
    LEFT JOIN visits v ON v.player_id = p.id
    ORDER BY v.last_at DESC NULLS LAST, lower(COALESCE(p.nickname, pl.name))
  `)
  return rowsOf(res).map((r) => {
    const dmOpen = r['dm_open'] === true
    const group: SantaGroup = r['status'] === 'in' ? 'in' : r['status'] === 'out' ? 'out' : dmOpen ? 'silent' : 'unreached'
    return {
      key: String(r['participant_id'] ?? r['profile_id']),
      group,
      profileId: str(r['profile_id']),
      name: String(r['name']),
      photoUrl: str(r['photo_url']),
      phone: str(r['phone']),
      username: str(r['username']),
      dmOpen,
      ready: r['ready'] === true,
      lastVisitAt: r['last_at'] ? new Date(r['last_at'] as string).toISOString() : null,
    }
  })
}

const DRAW_ERROR: Record<Exclude<DrawResult, 'ok'>, string> = {
  state: 'Список изменился — обновите экран',
  few: 'Сначала нужна жеребьёвка и минимум трое участников',
}

export function registerSantaRoutes(router: Hono<AppEnv>): void {
  router.get('/santa', async (c) => {
    const game = await activeGame(c.var.db)
    const [list, username, manager] = await Promise.all([people(c.var.db, game?.id ?? null), taiUsername(c.var.db), isManager(c.var.db, c.get('user').sub)])
    return c.json({
      game: game ? { status: game.status, minPrice: game.minPrice, drawAt: game.drawAt.toISOString() } : null,
      link: username ? botLink(username) : null,
      people: list,
      manager,
    })
  })

  // Второй владелец пары не видит и не меняет: он тоже может играть. «/*» закрывает и сам /pairs.
  router.use('/santa/pairs/*', async (c, next) => {
    if (!(await isManager(c.var.db, c.get('user').sub))) return c.json({ error: 'Пары видит только организатор' }, 403)
    return next()
  })

  router.get('/santa/pairs', async (c) => {
    const game = await activeGame(c.var.db)
    const list = game && game.status !== 'open' ? await players(c.var.db, game.id) : []
    return c.json({
      status: game?.status ?? null,
      players: list.length,
      pairs: list.filter((p) => p.recipientId).map((p) => ({ id: p.id, name: p.name, recipientId: p.recipientId, delivered: !!p.deliveredAt, ready: !!p.readyAt })),
    })
  })

  router.put('/santa/pairs', zValidator('json', z.object({ santaId: z.string().uuid(), recipientId: z.string().uuid() })), async (c) => {
    const { santaId, recipientId } = c.req.valid('json')
    const game = await activeGame(c.var.db)
    const r = game ? await setPair(c.var.db, game.id, santaId, recipientId) : null
    if (!r?.ok) return c.json({ error: 'Список изменился — обновите экран' }, 409)
    // Рассылка идёт в фоне: сорвётся — повторит минутный тик.
    const club = await clubForDb(c.var.db, c.var.club?.id ?? null)
    if (club) void notifyChanged(club, r.game, r.changed).catch((e) => console.error('[santa] новые пары не разосланы', e))
    return c.json({ ok: true, changed: r.changed.length })
  })

  router.post('/santa/pairs/draw', async (c) => {
    const game = await activeGame(c.var.db)
    const r = game ? await drawPairs(c.var.db, game.id) : 'state'
    return r === 'ok' ? c.json({ ok: true }) : c.json({ error: DRAW_ERROR[r] }, 409)
  })

  router.post('/santa/pairs/send', async (c) => {
    const [game, club] = [await activeGame(c.var.db), await clubForDb(c.var.db, c.var.club?.id ?? null)]
    if (!club) return c.json({ error: 'Бот клуба не подключён' }, 409)
    const r = game ? await approveAndSend(club, game.id) : 'state'
    return r === 'ok' ? c.json({ ok: true }) : c.json({ error: DRAW_ERROR[r] }, 409)
  })
}
