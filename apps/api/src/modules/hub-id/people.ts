import { getClubDb, sql, type Database } from '@titan/database'
import { buildClubConnString } from '../../lib/clubResolver.js'
import type { ClubProfileRow, ClubProfileSource } from './clubSync.js'
import type { ClubProfileReader, SourceProfile } from './crossClub.js'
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

/** Профили клубов для сквозных HUB ID: клиенты, сотрудники и президенты с номером. */
export class PgClubProfileSource implements ClubProfileSource {
  private dbNames = new Map<string, string>()

  constructor(private readonly control: Database) {}

  async clubIds(): Promise<string[]> {
    const clubs = rows(await this.control.execute(sql`SELECT id, db_name FROM clubs WHERE status = 'active' ORDER BY created_at`))
    for (const c of clubs) this.dbNames.set(String(c['id']), String(c['db_name']))
    return clubs.map((c) => String(c['id']))
  }

  private async clubDb(clubId: string): Promise<Database | null> {
    if (!this.dbNames.has(clubId)) await this.clubIds()
    const name = this.dbNames.get(clubId)
    return name ? getClubDb(buildClubConnString(name)) : null
  }

  private toRow(clubId: string, r: Row): ClubProfileRow {
    return {
      clubId,
      profileId: String(r['id']),
      nickname: String(r['nickname'] ?? ''),
      phone: r['phone'] == null ? null : String(r['phone']),
      tgId: r['tg_id'] == null || r['tg_id'] === '' ? null : String(r['tg_id']),
      role: String(r['role']),
      isResident: Boolean(r['is_resident']),
      createdAt: new Date(String(r['created_at'])),
    }
  }

  async profiles(clubId: string): Promise<ClubProfileRow[]> {
    const db = await this.clubDb(clubId)
    if (!db) return []
    try {
      const found = rows(await db.execute(sql`
        SELECT id, nickname, phone, tg_id, role::text AS role, is_resident, created_at FROM profiles
        WHERE deleted_at IS NULL AND role::text IN ('client', 'staff', 'owner')
          AND coalesce(phone, '') <> '' AND coalesce(registration_status, '') <> 'pending'
      `))
      return found.map((r) => this.toRow(clubId, r))
    } catch (error) {
      console.error(`[hub-id] профили клуба ${clubId} не прочитались:`, error)
      return []
    }
  }

  async profile(clubId: string, profileId: string): Promise<ClubProfileRow | null> {
    const db = await this.clubDb(clubId)
    if (!db) return null
    const [r] = rows(await db.execute(sql`
      SELECT id, nickname, phone, tg_id, role::text AS role, is_resident, created_at FROM profiles
      WHERE id = ${profileId}::uuid AND deleted_at IS NULL AND coalesce(registration_status, '') <> 'pending'
    `))
    return r ? this.toRow(clubId, r) : null
  }
}

/** Данные человека в другом клубе — для карточки поиска и нового профиля в этом клубе. */
export class PgClubProfileReader implements ClubProfileReader {
  constructor(private readonly control: Database) {}

  private async club(clubId: string): Promise<Row | null> {
    const [club] = rows(await this.control.execute(sql`SELECT name, db_name FROM clubs WHERE id = ${clubId}::uuid`))
    return club ?? null
  }

  async clubName(clubId: string): Promise<string | null> {
    const club = await this.club(clubId)
    return club ? String(club['name']) : null
  }

  async read(clubId: string, profileId: string): Promise<SourceProfile | null> {
    const club = await this.club(clubId)
    if (!club) return null
    try {
      const db = getClubDb(buildClubConnString(String(club['db_name'])))
      const [p] = rows(await db.execute(sql`
        SELECT nickname, full_name, birthday, tg_id, tg_username,
               coalesce(nullif(photo_url, ''), nullif(tg_photo_url, ''), nullif(gomafia_photo_url, '')) AS photo
        FROM profiles WHERE id = ${profileId}::uuid AND deleted_at IS NULL
      `))
      if (!p) return null
      const text = (v: unknown): string | null => (v == null || v === '' ? null : String(v))
      return {
        nickname: String(p['nickname'] ?? ''),
        fullName: text(p['full_name']),
        birthday: text(p['birthday']),
        photoUrl: text(p['photo']),
        tgId: text(p['tg_id']),
        tgUsername: text(p['tg_username']),
      }
    } catch (error) {
      console.error(`[hub-id] профиль в клубе ${String(club['name'])} не прочитался:`, error)
      return null
    }
  }
}
