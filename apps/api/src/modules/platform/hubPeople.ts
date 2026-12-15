import { getClubDb, sql as csql } from '@titan/database'
import { getControlDb, sql } from '../../../../../packages/database/dist/control/index.js'
import { buildClubConnString } from '../../lib/clubResolver.js'
import { DEFAULT_PERMISSIONS } from '../../lib/permissions.js'
import { invalidateProfileAuthCache } from '../../middleware/auth.js'
import type { HubPeopleFilter, HubPeopleGateway, HubPeopleResult, HubPerson, HubPersonDetail, HubPersonPatch, HubPersonUpdate, HubRole } from './hubPeopleTypes.js'

// ─────────────────────────────────────────────────────────────────────────────
// Люди всех клубов MafHUB для панели владельца: у каждого клуба своя база, панель обходит их все.
// Права меняются так же, как в «Управлении → Персонал» клуба: роль и profiles.permissions,
// последнего владельца клуба не понизить, кэш входа сбрасывается — права действуют сразу.
// ─────────────────────────────────────────────────────────────────────────────

type Row = Record<string, unknown>
const rows = (res: unknown): Row[] => (Array.isArray(res) ? res : ((res as { rows?: Row[] }).rows ?? [])) as Row[]
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

interface ClubRow { id: string; name: string; dbName: string }

async function liveClubs(): Promise<ClubRow[]> {
  const found = rows(await getControlDb().execute(sql`
    SELECT id, name, db_name FROM clubs WHERE status <> 'deleted' ORDER BY created_at`))
  return found.map((r) => ({ id: String(r['id']), name: String(r['name']), dbName: String(r['db_name']) }))
}

const clubDb = (club: ClubRow) => getClubDb(buildClubConnString(club.dbName))

const PERSON_COLUMNS = csql`
  id, nickname, full_name, role::text AS role, phone, tg_username,
  coalesce(photo_url, tg_photo_url, gomafia_photo_url) AS photo,
  balance, bonus_points, is_resident, registration_status, created_at, permissions`

function toPerson(club: ClubRow, r: Row): HubPerson {
  return {
    clubId: club.id,
    clubName: club.name,
    id: String(r['id']),
    nickname: String(r['nickname']),
    fullName: (r['full_name'] as string | null) ?? null,
    role: String(r['role']) as HubRole,
    phone: (r['phone'] as string | null) ?? null,
    tgUsername: (r['tg_username'] as string | null) ?? null,
    photoUrl: (r['photo'] as string | null) ?? null,
    balance: Number(r['balance'] ?? 0),
    bonusPoints: Number(r['bonus_points'] ?? 0),
    isResident: Boolean(r['is_resident']),
    registrationStatus: (r['registration_status'] as string | null) ?? null,
    createdAt: new Date(r['created_at'] as string).toISOString(),
  }
}

const ROLE_ORDER: Record<HubRole, number> = { owner: 0, staff: 1, client: 2, tablet: 3 }

async function list(filter: HubPeopleFilter, limit: number): Promise<HubPeopleResult> {
  const all = await liveClubs()
  const targets = filter.clubId ? all.filter((c) => c.id === filter.clubId) : all
  const q = filter.query.trim().replace(/^@/, '')
  const like = `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`
  const digits = q.replace(/\D/g, '')
  const availability = new Map<string, boolean>()
  const people: HubPerson[] = []
  let truncated = false
  await Promise.all(targets.map(async (club) => {
    try {
      const found = rows(await clubDb(club).execute(csql`
        SELECT ${PERSON_COLUMNS} FROM profiles
        WHERE deleted_at IS NULL
          AND (${filter.role}::text IS NULL OR role::text = ${filter.role})
          AND (${q} = '' OR nickname ILIKE ${like} OR full_name ILIKE ${like} OR tg_username ILIKE ${like}
               OR (${digits.length >= 3} AND regexp_replace(coalesce(phone, ''), '\\D', '', 'g') LIKE ${`%${digits}%`}))
        ORDER BY CASE role::text WHEN 'owner' THEN 0 WHEN 'staff' THEN 1 WHEN 'client' THEN 2 ELSE 3 END, lower(nickname)
        LIMIT ${limit + 1}`))
      if (found.length > limit) truncated = true
      people.push(...found.slice(0, limit).map((r) => toPerson(club, r)))
      availability.set(club.id, true)
    } catch (error) {
      console.error(`[panel] люди клуба ${club.name} не прочитались`, error)
      availability.set(club.id, false)
    }
  }))
  people.sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.nickname.localeCompare(b.nickname, 'ru') || a.clubName.localeCompare(b.clubName, 'ru'))
  if (people.length > limit) truncated = true
  return {
    people: people.slice(0, limit),
    clubs: all.map((c) => ({ id: c.id, name: c.name, available: availability.get(c.id) ?? true })),
    truncated,
  }
}

async function get(clubId: string, profileId: string): Promise<HubPersonDetail | null> {
  if (!UUID.test(clubId) || !UUID.test(profileId)) return null
  const club = (await liveClubs()).find((c) => c.id === clubId)
  if (!club) return null
  const db = clubDb(club)
  const r = rows(await db.execute(csql`SELECT ${PERSON_COLUMNS} FROM profiles WHERE id = ${profileId}::uuid AND deleted_at IS NULL`))[0]
  if (!r) return null
  const stats = rows(await db.execute(csql`
    SELECT count(*)::int AS n, max(created_at) AS last FROM checks WHERE player_id = ${profileId}::uuid`).catch(() => []))[0]
  const set = (r['permissions'] as Record<string, boolean> | null) ?? {}
  return {
    ...toPerson(club, r),
    permissionsSet: set,
    permissions: { ...DEFAULT_PERMISSIONS, ...set },
    checks: Number(stats?.['n'] ?? 0),
    lastCheckAt: stats?.['last'] ? new Date(stats['last'] as string).toISOString() : null,
  }
}

async function update(clubId: string, profileId: string, patch: HubPersonPatch): Promise<HubPersonUpdate> {
  const person = await get(clubId, profileId)
  if (!person) return { ok: false, status: 404, message: 'Человек не найден' }
  if (person.role === 'tablet') return { ok: false, status: 400, message: 'Это устройство клуба, а не человек' }
  const club = (await liveClubs()).find((c) => c.id === clubId)!
  const db = clubDb(club)
  if (patch.role && patch.role !== 'owner' && person.role === 'owner') {
    const owners = rows(await db.execute(csql`SELECT count(*)::int AS n FROM profiles WHERE role = 'owner' AND deleted_at IS NULL`))[0]
    if (Number(owners?.['n'] ?? 0) <= 1) return { ok: false, status: 409, message: 'Нельзя убрать последнего владельца клуба' }
  }
  const permissions = patch.permissions
    ? Object.fromEntries(Object.entries(patch.permissions).filter(([key]) => key in DEFAULT_PERMISSIONS))
    : undefined
  await db.execute(csql`
    UPDATE profiles SET
      role = coalesce(${patch.role ?? null}::role, role),
      permissions = coalesce(${permissions ? JSON.stringify(permissions) : null}::jsonb, permissions)
    WHERE id = ${profileId}::uuid`)
  // Токен держит роль в кэше: сбрасываем для домена клуба и для основного домена.
  await Promise.all([invalidateProfileAuthCache(clubId, profileId), invalidateProfileAuthCache(null, profileId)])
  const fresh = await get(clubId, profileId)
  return fresh ? { ok: true, person: fresh } : { ok: false, status: 404, message: 'Человек не найден' }
}

export const liveHubPeople: HubPeopleGateway = { list, get, update }
