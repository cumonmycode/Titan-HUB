import QRCode from 'qrcode'
import type { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { checkItems, checks, inventory, profiles, spaces, and, desc, eq, sql } from '@titan/database'
import type { Database } from '@titan/database'
import type { AppEnv } from '../../types.js'
import { getSharedRedis } from '../../lib/redis.js'
import { requestOrigin } from '../notifications/staff-calls.js'
import { answerGuestTicket, clearTable, guestQrUrl, guestTicket, startGuestTicket, tableGuests, type GuestStore } from './guests.js'

// Маршруты входа гостя на планшете: планшет (роль tablet) и My HUB (клиент клуба).
// Логика и правила выхода — guests.ts.

const FAVORITES = 4

export function redisGuestStore(): GuestStore {
  const redis = getSharedRedis()
  return {
    get: (key) => redis.get(key),
    set: async (key, value, ttlSec) => { await redis.set(key, value, 'EX', ttlSec) },
    del: async (key) => { await redis.del(key) },
  }
}

const clubKey = (c: { var: { club: { id: string } | null } }) => c.var.club?.id ?? 'main'

/** Любимое гостя — что он чаще всего заказывал. Без сумм: экран общий. */
async function favorites(db: Database, profileId: string): Promise<string[]> {
  const rows = await db
    .select({ name: inventory.name, total: sql<number>`sum(${checkItems.quantity})` })
    .from(checkItems)
    .innerJoin(checks, eq(checks.id, checkItems.checkId))
    .innerJoin(inventory, eq(inventory.id, checkItems.itemId))
    .where(and(eq(checks.playerId, profileId), eq(checks.status, 'closed')))
    .groupBy(inventory.name)
    .orderBy(desc(sql`sum(${checkItems.quantity})`))
    .limit(FAVORITES)
  return rows.map((r) => r.name).filter((n): n is string => !!n)
}

async function spaceOfTablet(db: Database, tabletId: string) {
  const [row] = await db
    .select({ id: spaces.id, name: spaces.name })
    .from(profiles)
    .innerJoin(spaces, eq(spaces.id, profiles.linkedSpaceId))
    .where(eq(profiles.id, tabletId))
  return row ?? null
}

/** Планшет кабинки (роль tablet — guard уже стоит в tabletRouter). */
export function registerTabletGuestRoutes(router: Hono<AppEnv>, store: () => GuestStore = redisGuestStore) {
  router.post('/guest/start', async (c) => {
    const space = await spaceOfTablet(c.var.db, c.get('user').sub)
    if (!space) return c.json({ error: 'Планшет не привязан к кабинке' }, 409)
    const ticket = await startGuestTicket(store(), clubKey(c), space)
    const qr = guestQrUrl(requestOrigin(c), ticket.ticketId)
    // Картинку рисует сервер (как QR оплаты): у планшета своей библиотеки QR нет.
    const qrDataUrl = await QRCode.toDataURL(qr, { width: 480, margin: 1, errorCorrectionLevel: 'M' })
    return c.json({ ...ticket, qr, qrDataUrl, space: space.name, club: c.var.club?.name ?? null })
  })

  router.get('/guest/ticket/:id', async (c) => {
    const ticket = await guestTicket(store(), clubKey(c), c.req.param('id'))
    if (!ticket) return c.json({ status: 'expired' })
    return c.json({ status: ticket.status, guest: ticket.guest ? { nickname: ticket.guest.nickname, photoUrl: ticket.guest.photoUrl } : null })
  })

  router.get('/guests', async (c) => {
    const db = c.var.db
    const space = await spaceOfTablet(db, c.get('user').sub)
    if (!space) return c.json({ guests: [] })
    const [open] = await db.select({ id: checks.id }).from(checks)
      .where(and(eq(checks.spaceId, space.id), eq(checks.status, 'open'))).limit(1)
    const guests = await tableGuests(store(), clubKey(c), space.id, !!open)
    const withFavorites = await Promise.all(guests.map(async (g) => ({
      nickname: g.nickname,
      photoUrl: g.photoUrl,
      since: new Date(g.since).toISOString(),
      favorites: await favorites(db, g.profileId),
    })))
    return c.json({ space: space.name, guests: withFavorites })
  })

  router.delete('/guests', async (c) => {
    const space = await spaceOfTablet(c.var.db, c.get('user').sub)
    if (space) await clearTable(store(), clubKey(c), space.id)
    return c.json({ ok: true })
  })
}

/** My HUB: «Войти на планшете «Кабинка 3»?». Гость — клиент этого клуба. */
export function registerResidentTabletLogin(router: Hono<AppEnv>, store: () => GuestStore = redisGuestStore) {
  router.get('/tablet-login/:ticket', async (c) => {
    const ticket = await guestTicket(store(), clubKey(c), c.req.param('ticket'))
    if (!ticket || ticket.status !== 'pending') return c.json({ error: 'Код на планшете устарел — отсканируйте новый' }, 410)
    return c.json({ space: ticket.spaceName, club: c.var.club?.name ?? null, expiresAt: new Date(ticket.expiresAt).toISOString() })
  })

  router.post('/tablet-login/:ticket', zValidator('json', z.object({ approve: z.boolean() })), async (c) => {
    const user = c.get('user')
    const { approve } = c.req.valid('json')
    let answer: Parameters<typeof answerGuestTicket>[3] = { approve: false }
    if (approve) {
      const [p] = await c.var.db.select({ id: profiles.id, nickname: profiles.nickname, photoUrl: profiles.photoUrl })
        .from(profiles).where(eq(profiles.id, user.sub))
      if (!p) return c.json({ error: 'Профиль не найден' }, 404)
      answer = { approve: true, guest: { profileId: p.id, nickname: p.nickname, photoUrl: p.photoUrl } }
    }
    const ticket = await answerGuestTicket(store(), clubKey(c), c.req.param('ticket'), answer)
    if (!ticket) return c.json({ error: 'Код на планшете устарел — отсканируйте новый' }, 410)
    return c.json({ ok: true, status: ticket.status, space: ticket.spaceName })
  })
}
