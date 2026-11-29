/**
 * Доступ клиента к чатам клуба — из HUB (окно «Доступ к чатам» при заведении клиента,
 * карточка клиента, подтверждение анкеты):
 *   GET  /api/telegram/clients/:profileId/chats            — чаты, куда можно, и почему;
 *   PUT  /api/telegram/clients/:profileId/chats            — {allow: chatId[]} — ровно эти чаты (окно при заведении);
 *   PUT  /api/telegram/clients/:profileId/chats/:chatId    — {allow} открыть/закрыть один чат;
 *   POST /api/telegram/clients/:profileId/chats/welcome    — {app} написать клиенту в Telegram, куда открыт доступ
 *                                                            (+ ссылки на My Titan).
 * Любая правка из HUB переводит клиента на «доступ только вручную»: дальше в игровые чаты
 * его пускает только отметка, правило «по виду игры» на него не действует. Чтобы при этом
 * у старого клиента ничего не пропало, доступ по правилу сначала превращается в ручной.
 */
import type { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { profiles, eq, type Database, type Profile } from '@titan/database'
import type { AppEnv } from '../../types.js'
import { listChats } from '../../lib/tgChats.js'
import { botActive, readAllChatConfigs, setPersonAllow, type ChatConfig } from '../../lib/tgChatConfig.js'
import { accessReason, memberOf, type Member } from './access.js'
import { suitsByGames } from './rules.js'
import { clubForDb } from './club.js'
import { welcomeClient } from './welcome.js'

const UUID = /^[0-9a-f-]{36}$/i
const MAX_CHATS = 200

type ManagedMember = Member & { profile: Profile }

async function memberByProfile(db: Database, profileId: string): Promise<ManagedMember | null> {
  if (!UUID.test(profileId)) return null
  const [profile] = await db.select().from(profiles).where(eq(profiles.id, profileId)).limit(1)
  if (!profile) return null
  return profile.tgId ? { ...(await memberOf(db, profile.tgId)), profile } : { profile, games: null }
}

/** Чаты, доступом в которые управляют из HUB: бот в чате, не канал уведомлений. */
async function managedChats(db: Database): Promise<{ id: string; title: string | null; config: ChatConfig }[]> {
  const chats = await listChats(db)
  const configs = await readAllChatConfigs(db, chats.map((ch) => ch.id))
  return chats.map((ch) => ({ id: ch.id, title: ch.title, config: configs.get(ch.id)! })).filter(({ config }) => botActive(config) && config.mode !== 'notify')
}

/**
 * Перевести клиента на «только вручную», ничего у него не отняв: чаты, открытые ему
 * правилом «по виду игры», становятся ручными. decisions — правка поверх.
 */
async function applyManual(db: Database, member: ManagedMember, decisions: Map<string, boolean>): Promise<void> {
  const all = new Map(decisions)
  if (!member.profile.chatAccessManual) {
    for (const ch of await managedChats(db)) {
      if (!all.has(ch.id) && accessReason(ch.config.access, member) === 'games') all.set(ch.id, true)
    }
  }
  await setPersonAllow(db, member.profile.id, all)
  if (!member.profile.chatAccessManual) await db.update(profiles).set({ chatAccessManual: true }).where(eq(profiles.id, member.profile.id))
}

export function registerAccessRoutes(router: Hono<AppEnv>): void {
  router.get('/clients/:profileId/chats', async (c) => {
    const db = c.var.db
    const member = await memberByProfile(db, c.req.param('profileId'))
    if (!member) return c.json({ error: 'Клиент не найден' }, 404)
    const items = (await managedChats(db)).map(({ id, title, config }) => ({
      chatId: id,
      title,
      mode: config.mode,
      invite: config.access.invite,
      guard: config.access.guard,
      manual: config.access.allow.includes(member.profile.id),
      reason: accessReason(config.access, member),
      // Подходит по виду игры — подсказка в окне доступа, сама по себе доступ не даёт.
      suggested: suitsByGames(config.access, member),
    }))
    return c.json({
      games: member.games,
      pending: member.profile.registrationStatus === 'pending',
      hasTelegram: !!member.profile.tgId,
      manualOnly: member.profile.chatAccessManual,
      items,
    })
  })

  router.put('/clients/:profileId/chats', zValidator('json', z.object({ allow: z.array(z.string().max(32)).max(MAX_CHATS) })), async (c) => {
    const db = c.var.db
    const member = await memberByProfile(db, c.req.param('profileId'))
    if (!member) return c.json({ error: 'Клиент не найден' }, 404)
    const wanted = new Set(c.req.valid('json').allow)
    const decisions = new Map((await managedChats(db)).map((ch) => [ch.id, wanted.has(ch.id)] as const))
    await applyManual(db, member, decisions)
    return c.json({ ok: true })
  })

  router.put('/clients/:profileId/chats/:chatId', zValidator('json', z.object({ allow: z.boolean() })), async (c) => {
    const db = c.var.db
    const chatId = c.req.param('chatId')
    const member = await memberByProfile(db, c.req.param('profileId'))
    if (!member) return c.json({ error: 'Клиент не найден' }, 404)
    if (!(await listChats(db)).some((ch) => ch.id === chatId)) return c.json({ error: 'Чат не найден' }, 404)
    await applyManual(db, member, new Map([[chatId, c.req.valid('json').allow]]))
    return c.json({ ok: true })
  })

  router.post('/clients/:profileId/chats/welcome', zValidator('json', z.object({ app: z.boolean().default(true) })), async (c) => {
    const db = c.var.db
    const member = await memberByProfile(db, c.req.param('profileId'))
    if (!member) return c.json({ error: 'Клиент не найден' }, 404)
    const club = await clubForDb(db, c.var.club?.id ?? null)
    if (!club) return c.json({ error: 'Бот клуба не подключён' }, 409)
    return c.json(await welcomeClient(club, member.profile, { app: c.req.valid('json').app }))
  })
}
