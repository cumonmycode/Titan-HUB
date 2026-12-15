// ─────────────────────────────────────────────────────────────────────────────
// Вход владельца платформы в панель admin.mafhub.pro через HUB ID.
//   GET  /api/superadmin/auth/hub-id/status → { ownerBound, legacyEnabled }
//   POST /api/superadmin/auth/hub-id        { accessToken } → { token } (токен суперадмина)
//   POST /api/superadmin/auth/hub-id/bind   { accessToken } + Bearer суперадмина (старый вход)
//        → привязать HUB ID к суперадмину и войти.
// Токен суперадмина тот же, что выдавал старый вход: панель, /api/superadmin/* и
// /api/hub-id/v1/admin/* принимают его без изменений.
//
// Старый вход (пароль + passkey суперадмина) выключается, как только владелец впервые
// вошёл по HUB ID: requireLegacyLogin ниже отвечает 410 на его ручки.
// ─────────────────────────────────────────────────────────────────────────────
import { Hono, type MiddlewareHandler } from 'hono'
import { z } from 'zod'
import { getControlDb, superadmins, eq } from '../../../../../packages/database/dist/control/index.js'
import { clientIp } from '../../lib/clientIp.js'
import { getSharedRedis } from '../../lib/redis.js'
import { getHubIdOwners } from '../hub-id/index.js'
import { HubIdError } from '../hub-id/service.js'
import { requireSuperadmin, signSuperadminToken, type SuperadminEnv } from './superadmin-token.js'

const LOGIN_LIMIT = 20
const LOGIN_WINDOW_SEC = 15 * 60
const bodySchema = z.object({ accessToken: z.string().min(16).max(4096) })

/** Старый вход ещё работает? Без HUB ID (модуль выключен, сбой) — да: владелец не должен остаться без входа. */
export async function legacyLoginEnabled(): Promise<boolean> {
  const owners = getHubIdOwners()
  if (!owners) return true
  try {
    return (await owners.status()).legacyEnabled
  } catch (error) {
    console.error('[superadmin] статус HUB ID владельца не прочитался — старый вход оставлен', error)
    return true
  }
}

/** Ручки старого входа отвечают 410, когда владелец уже входит по HUB ID. */
export const requireLegacyLogin: MiddlewareHandler<SuperadminEnv> = async (c, next) => {
  if (!(await legacyLoginEnabled())) {
    return c.json({ error: 'Старый вход выключен — войдите через HUB ID', code: 'legacy_disabled' }, 410)
  }
  await next()
}

async function tooMany(ip: string): Promise<boolean> {
  try {
    const key = `sa:hubid:${ip}`
    const results = await getSharedRedis().multi().set(key, '0', 'EX', LOGIN_WINDOW_SEC, 'NX').incr(key).exec()
    return Number(results?.[1]?.[1]) > LOGIN_LIMIT
  } catch {
    return false
  }
}

async function tokenFor(superadminId: string): Promise<string | null> {
  const [sa] = await getControlDb().select({ id: superadmins.id, login: superadmins.login }).from(superadmins).where(eq(superadmins.id, superadminId)).limit(1)
  return sa ? signSuperadminToken({ sub: sa.id, login: sa.login }) : null
}

export const superadminHubIdRouter = new Hono<SuperadminEnv>()

superadminHubIdRouter.get('/status', async (c) => {
  const owners = getHubIdOwners()
  if (!owners) return c.json({ available: false, ownerBound: false, legacyEnabled: true })
  try {
    return c.json({ available: true, ...(await owners.status()) })
  } catch (error) {
    console.error('[superadmin] статус HUB ID:', error)
    return c.json({ available: false, ownerBound: false, legacyEnabled: true })
  }
})

superadminHubIdRouter.post('/', async (c) => {
  const owners = getHubIdOwners()
  if (!owners) return c.json({ error: 'HUB ID сейчас недоступен' }, 503)
  if (await tooMany(clientIp(c))) return c.json({ error: 'Слишком много попыток. Подождите немного' }, 429)
  const parsed = bodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Войдите в HUB ID ещё раз' }, 400)
  try {
    const { superadminId } = await owners.login(parsed.data.accessToken)
    const token = await tokenFor(superadminId)
    if (!token) return c.json({ error: 'Суперадмин не найден' }, 403)
    return c.json({ token })
  } catch (error) {
    if (error instanceof HubIdError) {
      if (error.code === 'not_owner') {
        const { ownerBound, legacyEnabled } = await owners.status().catch(() => ({ ownerBound: true, legacyEnabled: false }))
        // Привязать можно, только пока старый вход ещё работает.
        return c.json({ error: error.message, code: 'not_owner', canBind: legacyEnabled, ownerBound }, 403)
      }
      return c.json({ error: error.message, code: error.code }, error.status as 401)
    }
    console.error('[superadmin] вход по HUB ID:', error)
    return c.json({ error: 'Что-то пошло не так. Попробуйте ещё раз' }, 500)
  }
})

superadminHubIdRouter.post('/bind', requireSuperadmin, requireLegacyLogin, async (c) => {
  const owners = getHubIdOwners()
  if (!owners) return c.json({ error: 'HUB ID сейчас недоступен' }, 503)
  const parsed = bodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Войдите в HUB ID ещё раз' }, 400)
  try {
    const { superadminId } = await owners.bind(parsed.data.accessToken, c.get('superadmin').sub)
    const token = await tokenFor(superadminId)
    if (!token) return c.json({ error: 'Суперадмин не найден' }, 403)
    return c.json({ token })
  } catch (error) {
    if (error instanceof HubIdError) return c.json({ error: error.message, code: error.code }, error.status as 401)
    console.error('[superadmin] привязка HUB ID владельца:', error)
    return c.json({ error: 'Что-то пошло не так. Попробуйте ещё раз' }, 500)
  }
})
