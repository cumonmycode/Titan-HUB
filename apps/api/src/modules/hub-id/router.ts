import { Hono, type Context, type MiddlewareHandler } from 'hono'
import { z } from 'zod'
import { clientIp } from '../../lib/clientIp.js'
import { phoneKey } from './phone.js'
import { requireSuperadmin, type SuperadminEnv } from '../superadmin/superadmin-token.js'
import {
  CLUB_ROLES,
  CONTOURS,
  ENTITLEMENT_KINDS,
  PAYMENT_METHODS,
  catalogSnapshot,
  isAppKey,
  type AppKey,
  type Contour,
} from './catalog.js'
import type { HubIdConfig } from './config.js'
import { renderLoginPage } from './page.js'
import type { HubIdPasskeys } from './passkeys.js'
import type { Account, Session } from './repo.js'
import { HubIdError, type HubIdService } from './service.js'
import { verifyAccessToken } from './tokens.js'

// ─────────────────────────────────────────────────────────────────────────────
// Ручки HUB ID: /api/hub-id. Публичные — вход, регистрация, ожидание бота;
// /v1/me… — по access-токену HUB ID; /v1/admin… — только суперадмин (владелец).
// Без настроек (CONTROL_DATABASE_URL, HUB_ID_JWT_SECRET) всё отвечает 503.
// ─────────────────────────────────────────────────────────────────────────────

export interface RateLimiter {
  /** true — в пределах лимита. `failClosed` — без хранилища лимитов отказать (подбор паролей). */
  hit(key: string, limit: number, windowSec: number, options?: { failClosed?: boolean }): Promise<boolean>
}

export interface HubIdRuntime {
  service: HubIdService
  passkeys: HubIdPasskeys
  config: HubIdConfig
  limiter: RateLimiter
}

export type RuntimeResolver = () => HubIdRuntime | { error: string }

export type HubIdEnv = {
  Variables: {
    rt: HubIdRuntime
    account: Account
    session: Session
    adminActor: string
  }
}
type Env = HubIdEnv

export interface HubIdRouterOptions {
  /** Проверка владельца для /v1/admin. Обязана положить `adminActor`. По умолчанию — суперадмин-токен. */
  adminGuard?: MiddlewareHandler<Env>
}

const LIMITS = {
  loginPhone: { count: 10, windowSec: 15 * 60 },
  loginIp: { count: 30, windowSec: 15 * 60 },
  register: { count: 10, windowSec: 60 * 60 },
  ticketIp: { count: 20, windowSec: 60 * 60 },
  resetPhone: { count: 5, windowSec: 60 * 60 },
  poll: { count: 300, windowSec: 60 },
  passkey: { count: 30, windowSec: 15 * 60 },
  refresh: { count: 120, windowSec: 60 },
} as const

const fail = (c: Context, status: number, code: string, message: string) =>
  c.json({ error: code, message }, status as 400)

const contourSchema = z.enum(CONTOURS)
const appSchema = z.string().refine(isAppKey, 'Неизвестное приложение') as unknown as z.ZodType<AppKey>
const deviceSchema = z.string().trim().max(80).default('')
const phoneSchema = z.string().trim().min(5).max(32)
const passwordSchema = z.string().min(1).max(256)

const schemas = {
  register: z.object({
    phone: phoneSchema,
    password: passwordSchema,
    displayName: z.string().trim().min(1).max(80),
    consent: z.boolean(),
    contour: contourSchema,
    app: appSchema,
    deviceName: deviceSchema,
  }),
  login: z.object({ phone: phoneSchema, password: passwordSchema, contour: contourSchema, app: appSchema, deviceName: deviceSchema }),
  start: z.object({ contour: contourSchema, app: appSchema, deviceName: deviceSchema }),
  reset: z.object({ phone: phoneSchema, contour: contourSchema, app: appSchema, deviceName: deviceSchema }),
  poll: z.object({ ticketId: z.string().uuid(), secret: z.string().min(16).max(128) }),
  resetFinish: z.object({ ticketId: z.string().uuid(), secret: z.string().min(16).max(128), password: passwordSchema }),
  refresh: z.object({ refreshToken: z.string().min(16).max(256) }),
  profile: z.object({
    displayName: z.string().trim().min(1).max(80).optional(),
    password: passwordSchema.optional(),
    currentPassword: passwordSchema.optional(),
  }),
  check: z.object({ permission: z.string().min(1).max(80), clubId: z.string().uuid().nullable().default(null) }),
  passkeyRegister: z.object({ response: z.unknown(), name: z.string().max(60).default('') }),
  passkeyLoginOptions: z.object({ contour: contourSchema }),
  passkeyLogin: z.object({
    challengeId: z.string().uuid(),
    response: z.unknown(),
    contour: contourSchema,
    app: appSchema,
    deviceName: deviceSchema,
  }),
  entitlement: z.object({
    product: z.string(),
    feature: z.string(),
    kind: z.enum(ENTITLEMENT_KINDS),
    endsAt: z.string().datetime().nullable().default(null),
    paymentMethod: z.enum(PAYMENT_METHODS),
    amount: z.number().nonnegative().max(100_000_000).nullable().default(null),
    note: z.string().trim().max(500).nullable().default(null),
  }),
  hubAccess: z.object({ clubId: z.string().uuid(), role: z.enum(CLUB_ROLES) }),
  adminPassword: z.object({ password: passwordSchema }),
  block: z.object({ blocked: z.boolean() }),
}

async function body<T>(c: Context, schema: z.ZodType<T, z.ZodTypeDef, unknown>): Promise<T | Response> {
  const raw = await c.req.json().catch(() => null)
  const parsed = schema.safeParse(raw ?? {})
  if (!parsed.success) return fail(c, 400, 'invalid_request', parsed.error.issues[0]?.message ?? 'Проверьте данные')
  return parsed.data
}

/** Ошибки сервиса → понятный ответ; остальное — 500 без подробностей. */
async function handle(c: Context, run: () => Promise<Response>): Promise<Response> {
  try {
    return await run()
  } catch (error) {
    if (error instanceof HubIdError) return fail(c, error.status, error.code, error.message)
    console.error('[hub-id] ошибка ручки', c.req.path, error)
    return fail(c, 500, 'internal', 'Что-то пошло не так. Попробуйте ещё раз')
  }
}

const tooMany = (c: Context) => fail(c, 429, 'rate_limited', 'Слишком много попыток. Подождите немного')

/** Контур страницы входа: явный ?contour=…, иначе по домену (mafboard.com → MafBoard). */
function pageContour(c: Context): Contour {
  const asked = c.req.query('contour')
  if (asked === 'mafhub' || asked === 'mafboard') return asked
  const host = (c.req.header('x-forwarded-host') ?? c.req.header('host') ?? '').toLowerCase()
  return host.includes('mafboard') ? 'mafboard' : 'mafhub'
}

const defaultAdminGuard: MiddlewareHandler<Env> = async (c, next) => {
  // requireSuperadmin кладёт payload в 'superadmin'; переводим его в свой actor.
  const sa = c as unknown as Context<SuperadminEnv>
  let passed = false
  const response = await requireSuperadmin(sa, async () => {
    passed = true
  })
  if (!passed) return response ?? fail(c, 401, 'unauthorized', 'Нужен вход владельца')
  c.set('adminActor', `sa:${sa.get('superadmin').sub}`)
  await next()
}

export function createHubIdRouter(resolve: RuntimeResolver, options: HubIdRouterOptions = {}): Hono<Env> {
  const router = new Hono<Env>()

  // Страница входа и регистрации — отдаётся и без настроек (ручки за ней ответят 503).
  router.get('/', (c) => c.html(renderLoginPage(pageContour(c))))

  router.use('/v1/*', async (c, next) => {
    const rt = resolve()
    if ('error' in rt) {
      console.warn('[hub-id] модуль не настроен:', rt.error)
      return fail(c, 503, 'not_configured', 'HUB ID сейчас недоступен')
    }
    c.set('rt', rt)
    await next()
  })

  const limited = async (c: Context<Env>, key: string, limit: { count: number; windowSec: number }, failClosed = false) =>
    c.get('rt').limiter.hit(`hid:${key}`, limit.count, limit.windowSec, { failClosed })

  const requireAccount: MiddlewareHandler<Env> = async (c, next) => {
    const rt = c.get('rt')
    const header = c.req.header('authorization') ?? ''
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
    const claims = token ? await verifyAccessToken(token, rt.config) : null
    if (!claims) return fail(c, 401, 'unauthorized', 'Войдите в HUB ID')
    try {
      const { session, account } = await rt.service.liveSession(claims.sessionId, claims.accountId)
      c.set('session', session)
      c.set('account', account)
    } catch (error) {
      if (error instanceof HubIdError) return fail(c, error.status, error.code, error.message)
      throw error
    }
    await next()
  }

  router.get('/v1/catalog', (c) => c.json(catalogSnapshot()))

  // ── Регистрация и вход ────────────────────────────────────────────────────

  router.post('/v1/register', async (c) => {
    const input = await body(c, schemas.register)
    if (input instanceof Response) return input
    if (!(await limited(c, `register:${clientIp(c)}`, LIMITS.register))) return tooMany(c)
    return handle(c, async () => c.json(await c.get('rt').service.register(input), 201))
  })

  router.post('/v1/login', async (c) => {
    const input = await body(c, schemas.login)
    if (input instanceof Response) return input
    const key = phoneKey(input.phone) || 'none'
    if (!(await limited(c, `login:ip:${clientIp(c)}`, LIMITS.loginIp, true))) return tooMany(c)
    if (!(await limited(c, `login:phone:${key}`, LIMITS.loginPhone, true))) return tooMany(c)
    return handle(c, async () => c.json(await c.get('rt').service.loginWithPassword(input)))
  })

  router.post('/v1/telegram/start', async (c) => {
    const input = await body(c, schemas.start)
    if (input instanceof Response) return input
    if (!(await limited(c, `ticket:${clientIp(c)}`, LIMITS.ticketIp))) return tooMany(c)
    return handle(c, async () => c.json(await c.get('rt').service.startTelegramLogin(input), 201))
  })

  router.post('/v1/password/reset', async (c) => {
    const input = await body(c, schemas.reset)
    if (input instanceof Response) return input
    if (!(await limited(c, `ticket:${clientIp(c)}`, LIMITS.ticketIp))) return tooMany(c)
    if (!(await limited(c, `reset:${phoneKey(input.phone) || 'none'}`, LIMITS.resetPhone, true))) return tooMany(c)
    return handle(c, async () => c.json(await c.get('rt').service.startPasswordReset(input), 201))
  })

  router.post('/v1/password/reset/finish', async (c) => {
    const input = await body(c, schemas.resetFinish)
    if (input instanceof Response) return input
    if (!(await limited(c, `poll:${clientIp(c)}`, LIMITS.poll))) return tooMany(c)
    return handle(c, async () => c.json(await c.get('rt').service.finishPasswordReset(input.ticketId, input.secret, input.password)))
  })

  router.post('/v1/tickets/poll', async (c) => {
    const input = await body(c, schemas.poll)
    if (input instanceof Response) return input
    if (!(await limited(c, `poll:${clientIp(c)}`, LIMITS.poll))) return tooMany(c)
    return handle(c, async () => c.json(await c.get('rt').service.poll(input.ticketId, input.secret)))
  })

  router.post('/v1/refresh', async (c) => {
    const input = await body(c, schemas.refresh)
    if (input instanceof Response) return input
    if (!(await limited(c, `refresh:${clientIp(c)}`, LIMITS.refresh))) return tooMany(c)
    return handle(c, async () => c.json(await c.get('rt').service.refresh(input.refreshToken)))
  })

  // ── Passkey ───────────────────────────────────────────────────────────────

  router.post('/v1/passkeys/login/options', async (c) => {
    const input = await body(c, schemas.passkeyLoginOptions)
    if (input instanceof Response) return input
    if (!(await limited(c, `pk:${clientIp(c)}`, LIMITS.passkey))) return tooMany(c)
    return handle(c, async () => c.json(await c.get('rt').passkeys.loginOptions(input.contour)))
  })

  router.post('/v1/passkeys/login/verify', async (c) => {
    const input = await body(c, schemas.passkeyLogin)
    if (input instanceof Response) return input
    if (!(await limited(c, `pk:${clientIp(c)}`, LIMITS.passkey, true))) return tooMany(c)
    return handle(c, async () => c.json(await c.get('rt').passkeys.verifyLogin({ ...input, response: input.response })))
  })

  // ── Свой профиль ──────────────────────────────────────────────────────────

  router.use('/v1/me', requireAccount)
  router.use('/v1/me/*', requireAccount)

  router.get('/v1/me', (c) => handle(c, async () => c.json(await c.get('rt').service.me(c.get('account'), c.get('session').contour))))

  router.patch('/v1/me', async (c) => {
    const input = await body(c, schemas.profile)
    if (input instanceof Response) return input
    return handle(c, async () => c.json({ account: await c.get('rt').service.updateProfile(c.get('account'), input) }))
  })

  router.post('/v1/me/logout', (c) =>
    handle(c, async () => {
      await c.get('rt').service.logout(c.get('account').id, c.get('session').id)
      return c.json({ ok: true })
    }),
  )

  router.get('/v1/me/sessions', (c) =>
    handle(c, async () => {
      const current = c.get('session').id
      const sessions = await c.get('rt').service.sessions(c.get('account').id)
      return c.json({ sessions: sessions.map((s) => ({ ...s, current: s.id === current })) })
    }),
  )

  router.delete('/v1/me/sessions/:id', (c) =>
    handle(c, async () => {
      await c.get('rt').service.revokeOwnSession(c.get('account').id, c.req.param('id'))
      return c.json({ ok: true })
    }),
  )

  router.post('/v1/me/check', async (c) => {
    const input = await body(c, schemas.check)
    if (input instanceof Response) return input
    return handle(c, async () => c.json(await c.get('rt').service.check(c.get('account'), input.permission, input.clubId)))
  })

  router.post('/v1/me/passkeys/options', (c) =>
    handle(c, async () => c.json(await c.get('rt').passkeys.registrationOptions(c.get('account'), c.get('session').contour))),
  )

  router.post('/v1/me/passkeys', async (c) => {
    const input = await body(c, schemas.passkeyRegister)
    if (input instanceof Response) return input
    return handle(c, async () =>
      c.json(await c.get('rt').passkeys.verifyRegistration(c.get('account'), c.get('session').contour, input.response, input.name), 201),
    )
  })

  router.delete('/v1/me/passkeys/:id', (c) =>
    handle(c, async () => {
      await c.get('rt').passkeys.remove(c.get('account'), c.req.param('id'))
      return c.json({ ok: true })
    }),
  )

  // ── Панель владельца ──────────────────────────────────────────────────────

  router.use('/v1/admin/*', options.adminGuard ?? defaultAdminGuard)

  router.get('/v1/admin/accounts', (c) =>
    handle(c, async () => c.json({ accounts: await c.get('rt').service.adminSearch(c.req.query('q') ?? '') })),
  )

  router.get('/v1/admin/accounts/:id', (c) => handle(c, async () => c.json(await c.get('rt').service.adminAccount(c.req.param('id')))))

  router.post('/v1/admin/accounts/:id/entitlements', async (c) => {
    const input = await body(c, schemas.entitlement)
    if (input instanceof Response) return input
    return handle(c, async () =>
      c.json(
        await c.get('rt').service.adminGrantEntitlement(c.get('adminActor'), {
          ...input,
          accountId: c.req.param('id'),
          endsAt: input.endsAt ? new Date(input.endsAt) : null,
        }),
        201,
      ),
    )
  })

  router.delete('/v1/admin/entitlements/:id', (c) =>
    handle(c, async () => {
      await c.get('rt').service.adminRevokeEntitlement(c.get('adminActor'), c.req.param('id'))
      return c.json({ ok: true })
    }),
  )

  router.post('/v1/admin/accounts/:id/hub-access', async (c) => {
    const input = await body(c, schemas.hubAccess)
    if (input instanceof Response) return input
    return handle(c, async () =>
      c.json(await c.get('rt').service.adminGrantHubAccess(c.get('adminActor'), c.req.param('id'), input.clubId, input.role), 201),
    )
  })

  router.delete('/v1/admin/accounts/:id/hub-access/:clubId', (c) =>
    handle(c, async () => {
      await c.get('rt').service.adminRevokeHubAccess(c.get('adminActor'), c.req.param('id'), c.req.param('clubId'))
      return c.json({ ok: true })
    }),
  )

  router.post('/v1/admin/accounts/:id/password', async (c) => {
    const input = await body(c, schemas.adminPassword)
    if (input instanceof Response) return input
    return handle(c, async () => {
      await c.get('rt').service.adminSetPassword(c.get('adminActor'), c.req.param('id'), input.password)
      return c.json({ ok: true })
    })
  })

  router.post('/v1/admin/accounts/:id/block', async (c) => {
    const input = await body(c, schemas.block)
    if (input instanceof Response) return input
    return handle(c, async () =>
      c.json({ account: await c.get('rt').service.adminSetBlocked(c.get('adminActor'), c.req.param('id'), input.blocked) }),
    )
  })

  return router
}
