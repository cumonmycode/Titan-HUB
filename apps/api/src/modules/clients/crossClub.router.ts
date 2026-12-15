import { Hono, type Context } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { profiles, eq, sql } from '@titan/database'
import type { AppEnv } from '../../types.js'
import { findProfilesByPhone } from '../../lib/phone.js'
import { getHubIdCrossClub, mainClubId } from '../hub-id/index.js'
import type { CrossClubPerson } from '../hub-id/crossClub.js'

// ─────────────────────────────────────────────────────────────────────────────
// Клиенты сквозные: человека из другого клуба HUB находит по точному номеру (ник, фото,
// домашний клуб — больше ничего) и добавляет к себе. Новый профиль в этом клубе связывается
// с тем же HUB ID, так что вторая учётная запись на тот же номер не появляется.
// Подключение: clientsRouter.route('/hub-id', crossClubRouter) — до маршрутов /:id.
// ─────────────────────────────────────────────────────────────────────────────

export const crossClubRouter = new Hono<AppEnv>()

const PhoneQuery = z.object({ phone: z.string().min(5).max(32) })
const AttachBody = z.object({
  phone: z.string().min(5).max(32),
  /** Свой ник в этом клубе, если ник из домашнего клуба здесь занят. */
  nickname: z.string().trim().min(2).max(60).optional(),
})

async function clubIdOf(c: { var: AppEnv['Variables'] }): Promise<string | null> {
  return c.var.club?.id ?? (await mainClubId())
}

/** Игрок в том виде, в каком его отдаёт поиск кассы, — чтобы сразу открыть на него чек. */
async function playerCard(c: Context<AppEnv>, id: string) {
  const [player] = await c.var.db.select({
    id: profiles.id,
    nickname: profiles.nickname,
    role: profiles.role,
    clientTier: profiles.clientTier,
    balance: profiles.balance,
    bonusPoints: profiles.bonusPoints,
    photoUrl: sql<string | null>`coalesce(${profiles.photoUrl}, ${profiles.tgPhotoUrl}, ${profiles.gomafiaPhotoUrl})`,
  }).from(profiles).where(eq(profiles.id, id)).limit(1)
  return player ?? null
}

/** Похоже на номер телефона (10+ цифр, без букв) — тогда касса ищет и по номеру, и в других клубах. */
export function looksLikePhone(q: string): boolean {
  return /^[\d\s()+-]+$/.test(q.trim()) && q.replace(/\D/g, '').length >= 10
}

/**
 * Поиск игрока по номеру для кассы: свои профили с этим номером и, если в клубе человека нет,
 * карточка из MafHUB (ник, фото, домашний клуб). Не бросает: без HUB ID — только свои.
 */
export async function phoneSearch(c: Context<AppEnv>, q: string): Promise<{ localIds: string[]; hubPerson: CrossClubPerson | null }> {
  if (!looksLikePhone(q)) return { localIds: [], hubPerson: null }
  const localIds = (await findProfilesByPhone(c.var.db, q)).filter((p) => p.role !== 'tablet').map((p) => p.id)
  if (localIds.length > 0) return { localIds, hubPerson: null }
  try {
    const cross = getHubIdCrossClub()
    const clubId = await clubIdOf(c)
    const person = cross && clubId ? await cross.find(q, clubId) : null
    return { localIds, hubPerson: person && !person.localProfileId ? person : null }
  } catch (error) {
    console.error('[hub-id] поиск по номеру в других клубах не удался:', error)
    return { localIds, hubPerson: null }
  }
}

crossClubRouter.get('/lookup', zValidator('query', PhoneQuery), async (c) => {
  const cross = getHubIdCrossClub()
  const clubId = await clubIdOf(c)
  if (!cross || !clubId) return c.json({ error: 'HUB ID сейчас недоступен', code: 'not_configured' }, 503)
  const { phone } = c.req.valid('query')
  const person = await cross.find(phone, clubId)
  if (!person) return c.json({ person: null })
  // Профиль с этим номером мог появиться здесь раньше, чем его связала синхронизация.
  const localProfileId = person.localProfileId ?? (await findProfilesByPhone(c.var.db, phone))[0]?.id ?? null
  return c.json({ person: { ...person, localProfileId } })
})

crossClubRouter.post('/attach', zValidator('json', AttachBody), async (c) => {
  const cross = getHubIdCrossClub()
  const clubId = await clubIdOf(c)
  if (!cross || !clubId) return c.json({ error: 'HUB ID сейчас недоступен', code: 'not_configured' }, 503)
  const db = c.var.db
  const body = c.req.valid('json')
  const actor = c.get('user')
  const account = await cross.accountByPhone(body.phone)
  if (!account) return c.json({ error: 'Человека с таким номером нет в MafHUB', code: 'not_found' }, 404)

  const known = await cross.find(body.phone, clubId)
  if (known?.localProfileId) return c.json({ clientId: known.localProfileId, player: await playerCard(c, known.localProfileId), created: false })
  const [local] = await findProfilesByPhone(db, body.phone)
  if (local) {
    await cross.attach(account, clubId, local.id, `club:${actor.sub}`)
    return c.json({ clientId: local.id, player: await playerCard(c, local.id), created: false })
  }

  const source = await cross.source(account)
  const nickname = body.nickname ?? source?.profile.nickname ?? account.displayName ?? ''
  if (nickname.length < 2) return c.json({ error: 'Укажите ник клиента', code: 'nickname_required' }, 400)
  const [taken] = await db.select({ id: profiles.id }).from(profiles).where(sql`lower(${profiles.nickname}) = lower(${nickname})`).limit(1)
  if (taken) return c.json({ error: `Ник «${nickname}» в клубе уже занят — укажите другой`, code: 'nickname_taken', nickname }, 409)
  // Telegram в базе клуба уникален: занят другим профилем — не переносим.
  const tgId = source?.profile.tgId ?? null
  const tgBusy = tgId ? (await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.tgId, tgId)).limit(1)).length > 0 : false

  const [creator] = await db.select({ nickname: profiles.nickname }).from(profiles).where(eq(profiles.id, actor.sub)).limit(1)
  const [client] = await db.insert(profiles).values({
    signupSource: 'hub',
    signupMeta: { by: actor.sub, byName: creator?.nickname ?? null, bookingId: null },
    nickname,
    fullName: source?.profile.fullName ?? null,
    role: 'client',
    phone: account.phone,
    birthday: source?.profile.birthday ?? undefined,
    clientTier: 'newbie',
    tgId: tgBusy ? undefined : (tgId ?? undefined),
    tgUsername: source?.profile.tgUsername ?? undefined,
    photoUrl: source?.profile.photoUrl ?? null,
  }).returning({ id: profiles.id })
  if (!client) return c.json({ error: 'Не удалось добавить клиента', code: 'insert_failed' }, 500)
  await cross.attach(account, clubId, client.id, `club:${actor.sub}`)
  return c.json({ clientId: client.id, player: await playerCard(c, client.id), created: true }, 201)
})
