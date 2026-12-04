/**
 * Тайный Санта в HUB («Маркетинг → Тайный Санта»), только владелец:
 *   GET /api/telegram/santa — игра и люди по группам: участвуют, отказались, не ответили,
 *   не писали боту. Пары и тексты пожеланий сюда не попадают никогда.
 */
import type { Hono } from 'hono'
import { sql, type Database } from '@titan/database'
import type { AppEnv } from '../../../types.js'
import { taiUsername } from '../club.js'
import { activeGame } from './repo.js'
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
  hasWish: boolean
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
           pl.status, pl.wish IS NOT NULL AS has_wish, pl.ready_at IS NOT NULL AS ready,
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
      hasWish: r['has_wish'] === true,
      dmOpen,
      ready: r['ready'] === true,
      lastVisitAt: r['last_at'] ? new Date(r['last_at'] as string).toISOString() : null,
    }
  })
}

export function registerSantaRoutes(router: Hono<AppEnv>): void {
  router.get('/santa', async (c) => {
    const game = await activeGame(c.var.db)
    const [list, username] = await Promise.all([people(c.var.db, game?.id ?? null), taiUsername(c.var.db)])
    return c.json({
      game: game ? { status: game.status, minPrice: game.minPrice, drawAt: game.drawAt.toISOString() } : null,
      link: username ? botLink(username) : null,
      people: list,
    })
  })
}
