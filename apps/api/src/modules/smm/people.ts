/**
 * Люди клуба на фото архива: папка на человека (лица сгруппированы заранее), владелец
 * выбирает, какой это клиент клуба (имя — из карточки клиента) или подписывает вручную. Картинки с конкретным человеком Tai делает только с его
 * согласия (consent) — тогда его фото идут в референсы как «лица и одежда людей».
 */
import { sql, type Database } from '@titan/database'
import { rows } from './db.js'
import { photoUrl } from './library.js'
import { SmmError } from './types.js'

/** Рамка лица в долях кадра. */
export interface FaceBox {
  x: number
  y: number
  w: number
  h: number
}

export interface Person {
  id: string
  /** Ник клиента из карточки, если папка привязана; иначе имя, подписанное вручную. */
  name: string
  client: { id: string; nickname: string } | null
  consent: boolean
  note: string
  photos: number
  cover: { id: string; url: string; face: FaceBox | null } | null
}

export interface PersonPhoto {
  id: string
  thumb: string
  url: string
  face: FaceBox | null
  description: string
}

/** Сколько фото человека идёт в референсы генерации. */
const PERSON_REFS = 2

type Row = Record<string, unknown>

export async function listPeople(db: Database): Promise<Person[]> {
  const found = rows<Row>(await db.execute(sql`
    SELECT p.*, count(pp.drive_id)::int AS photos, pr.nickname AS client_nickname,
      (SELECT face FROM smm_people_photos c WHERE c.person_id = p.id AND c.drive_id = p.cover_drive_id) AS cover_face
    FROM smm_people p
      LEFT JOIN smm_people_photos pp ON pp.person_id = p.id
      LEFT JOIN profiles pr ON pr.id = p.profile_id
    GROUP BY p.id, pr.nickname ORDER BY (p.name = '' AND pr.nickname IS NULL), p.sort, p.created_at
  `))
  return found.map((r) => {
    const cover = r['cover_drive_id'] ? String(r['cover_drive_id']) : null
    return {
      id: String(r['id']),
      name: String(r['client_nickname'] ?? '') || String(r['name'] ?? ''),
      client: r['profile_id'] ? { id: String(r['profile_id']), nickname: String(r['client_nickname'] ?? '') } : null,
      consent: r['consent'] === true,
      note: String(r['note'] ?? ''),
      photos: Number(r['photos'] ?? 0),
      cover: cover ? { id: cover, url: photoUrl(cover, 800), face: (r['cover_face'] as FaceBox | null) ?? null } : null,
    }
  })
}

export async function personOr404(db: Database, id: string): Promise<Person> {
  const person = (await listPeople(db)).find((p) => p.id === id)
  if (!person) throw new SmmError('Человек не найден', 404)
  return person
}

export async function personPhotos(db: Database, id: string): Promise<PersonPhoto[]> {
  return rows<Row>(await db.execute(sql`
    SELECT pp.drive_id, pp.face, coalesce(l.description, '') AS description
    FROM smm_people_photos pp LEFT JOIN smm_library l ON l.drive_id = pp.drive_id
    WHERE pp.person_id = ${id}::uuid ORDER BY coalesce(l.quality, 3) DESC, pp.drive_id
  `)).map((r) => ({
    id: String(r['drive_id']),
    thumb: photoUrl(String(r['drive_id']), 400),
    url: photoUrl(String(r['drive_id']), 1600),
    face: (r['face'] as FaceBox | null) ?? null,
    description: String(r['description'] ?? ''),
  }))
}

export async function updatePerson(db: Database, id: string, patch: { name?: string; consent?: boolean; note?: string; cover?: string }): Promise<void> {
  await db.execute(sql`
    UPDATE smm_people SET
      name = coalesce(${patch.name ?? null}, name),
      consent = coalesce(${patch.consent ?? null}, consent),
      note = coalesce(${patch.note ?? null}, note),
      cover_drive_id = coalesce(${patch.cover ?? null}, cover_drive_id),
      updated_at = now()
    WHERE id = ${id}::uuid
  `)
}

/**
 * Привязать папку к клиенту клуба (или отвязать — null). У клиента уже есть другая
 * папка — это тот же человек: фото переезжают туда. Возвращает id итоговой папки.
 */
export async function setPersonClient(db: Database, id: string, profileId: string | null): Promise<string> {
  if (!profileId) {
    await db.execute(sql`UPDATE smm_people SET profile_id = NULL, updated_at = now() WHERE id = ${id}::uuid`)
    return id
  }
  const [client] = rows<{ nickname: string }>(await db.execute(sql`SELECT nickname FROM profiles WHERE id = ${profileId}::uuid AND deleted_at IS NULL`))
  if (!client) throw new SmmError('Клиент не найден', 404)
  const [other] = rows<{ id: string }>(await db.execute(sql`SELECT id FROM smm_people WHERE profile_id = ${profileId}::uuid AND id <> ${id}::uuid`))
  if (other) {
    await mergePeople(db, id, String(other.id))
    return String(other.id)
  }
  await db.execute(sql`UPDATE smm_people SET profile_id = ${profileId}::uuid, name = ${client.nickname}, updated_at = now() WHERE id = ${id}::uuid`)
  return id
}

/** Два раза один и тот же человек — фото переезжают в папку `into`, лишняя папка удаляется. */
export async function mergePeople(db: Database, from: string, into: string): Promise<void> {
  if (from === into) return
  await db.execute(sql`
    INSERT INTO smm_people_photos (person_id, drive_id, face)
    SELECT ${into}::uuid, drive_id, face FROM smm_people_photos WHERE person_id = ${from}::uuid
    ON CONFLICT (person_id, drive_id) DO NOTHING
  `)
  await db.execute(sql`DELETE FROM smm_people WHERE id = ${from}::uuid`)
}

export async function removePersonPhoto(db: Database, id: string, driveId: string): Promise<void> {
  await db.execute(sql`DELETE FROM smm_people_photos WHERE person_id = ${id}::uuid AND drive_id = ${driveId}`)
  await db.execute(sql`
    UPDATE smm_people SET cover_drive_id = (SELECT drive_id FROM smm_people_photos WHERE person_id = ${id}::uuid LIMIT 1)
    WHERE id = ${id}::uuid AND cover_drive_id = ${driveId}
  `)
}

export async function removePerson(db: Database, id: string): Promise<void> {
  await db.execute(sql`DELETE FROM smm_people WHERE id = ${id}::uuid`)
}

/** Люди, которых можно рисовать (подписаны и согласны), — для промпта Tai. */
export function peopleText(people: Person[]): string {
  const allowed = people.filter((p) => p.name.trim() && p.consent && p.photos > 0)
  if (!allowed.length) return ''
  return [
    'Люди клуба, которых можно показать на картинке (есть их фото и согласие, лица будут настоящими) — имена ставь в "people":',
    allowed.map((p) => `${p.name}${p.note ? ` — ${p.note}` : ''}`).join('; '),
  ].join('\n')
}

/** Фото людей по именам для референсов: только подписанные и согласные. */
export async function peopleRefs(db: Database, names: string[]): Promise<{ name: string; urls: string[] }[]> {
  if (!names.length) return []
  const wanted = new Set(names.map((n) => n.trim().toLowerCase()).filter(Boolean))
  const people = (await listPeople(db)).filter((p) => p.consent && wanted.has(p.name.trim().toLowerCase()))
  return Promise.all(people.map(async (p) => ({ name: p.name, urls: (await faceShots(db, p.id)).map((ph) => ph.url) })))
}

/** Лучшие фото лица человека: где лицо крупнее всего (портрет, а не групповое фото). */
async function faceShots(db: Database, id: string): Promise<PersonPhoto[]> {
  const area = (p: PersonPhoto) => (p.face ? p.face.w * p.face.h : 0)
  return (await personPhotos(db, id)).sort((a, b) => area(b) - area(a)).slice(0, PERSON_REFS)
}
