import { getClubDb, sql, type Database } from '@titan/database'
import { buildClubConnString } from '../../lib/clubResolver.js'
import type { PeopleDirectory, PersonCandidate } from './links.js'

// ─────────────────────────────────────────────────────────────────────────────
// Где искать профили человека для склейки: базы всех действующих клубов (profiles) и база
// MafBoard (mb_users). Свой профиль клуба — с тем же Telegram или с тем же номером без
// чужого Telegram; в MafBoard вход только через Telegram — там ищем по нему.
// Устройства клуба (роль tablet) — не люди, их не склеиваем.
// ─────────────────────────────────────────────────────────────────────────────

type Row = Record<string, unknown>
const rows = (res: unknown): Row[] => (Array.isArray(res) ? res : ((res as { rows?: Row[] }).rows ?? [])) as Row[]

export class PgPeopleDirectory implements PeopleDirectory {
  constructor(
    private readonly control: Database,
    private readonly mafboardDatabaseUrl: string | null,
  ) {}

  async find(person: { tgId: number | null; phoneKey: string }): Promise<PersonCandidate[]> {
    const [clubs, mafboard] = await Promise.all([this.inClubs(person), this.inMafboard(person.tgId)])
    return [...clubs, ...mafboard]
  }

  private async inClubs(person: { tgId: number | null; phoneKey: string }): Promise<PersonCandidate[]> {
    const clubs = rows(await this.control.execute(sql`SELECT id, name, db_name FROM clubs WHERE status = 'active' ORDER BY created_at`))
    const tg = person.tgId === null ? null : String(person.tgId)
    const found: PersonCandidate[] = []
    for (const club of clubs) {
      try {
        const db = getClubDb(buildClubConnString(String(club['db_name'])))
        const profiles = rows(
          await db.execute(sql`
            SELECT id, nickname, role, tg_id FROM profiles
            WHERE deleted_at IS NULL AND role <> 'tablet'
              AND ((${tg}::text IS NOT NULL AND tg_id = ${tg}::text)
                OR (length(${person.phoneKey}) = 10 AND right(regexp_replace(coalesce(phone, ''), '\\D', '', 'g'), 10) = ${person.phoneKey}))
          `),
        )
        for (const p of profiles) {
          const holder = p['tg_id'] == null ? null : String(p['tg_id'])
          if (holder !== null && holder !== tg) continue
          found.push({
            kind: 'club_profile',
            clubId: String(club['id']),
            externalId: String(p['id']),
            place: String(club['name']),
            name: String(p['nickname'] ?? ''),
            role: p['role'] == null ? null : String(p['role']),
          })
        }
      } catch (error) {
        console.error(`[hub-id] профили клуба ${String(club['name'])} не прочитались:`, error)
      }
    }
    return found
  }

  private async inMafboard(tgId: number | null): Promise<PersonCandidate[]> {
    if (!this.mafboardDatabaseUrl || tgId === null) return []
    try {
      const db = getClubDb(this.mafboardDatabaseUrl)
      const users = rows(await db.execute(sql`SELECT id, tg_first_name, tg_username FROM mb_users WHERE tg_id = ${tgId}::bigint`))
      return users.map((u) => ({
        kind: 'mafboard_user' as const,
        clubId: null,
        externalId: String(u['id']),
        place: 'MafBoard',
        name: String(u['tg_first_name'] || (u['tg_username'] ? `@${String(u['tg_username'])}` : 'профиль')),
        role: null,
      }))
    } catch (error) {
      console.error('[hub-id] профили MafBoard не прочитались:', error)
      return []
    }
  }
}
