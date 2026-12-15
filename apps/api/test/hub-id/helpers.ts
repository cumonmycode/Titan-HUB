import { createHubIdRouter, type RateLimiter, type HubIdEnv } from '../../src/modules/hub-id/router.js'
import { HubIdPasskeys, simpleWebAuthn, type ChallengeStore, type WebAuthn } from '../../src/modules/hub-id/passkeys.js'
import { HubIdService, type StartedTicket } from '../../src/modules/hub-id/service.js'
import type { HubIdConfig } from '../../src/modules/hub-id/config.js'
import type { MiddlewareHandler } from 'hono'
import { MemoryHubIdRepo } from './memoryRepo.js'

// Общая обвязка тестов HUB ID: память вместо БД, быстрый «хэш», подставной WebAuthn.

export const NOW = new Date('2026-12-14T12:00:00.000Z')
export const CLUB_ID = '11111111-1111-4111-8111-111111111111'
export const OTHER_CLUB_ID = '22222222-2222-4222-8222-222222222222'
export const PHONE = '+7 (928) 123-45-67'
export const PASSWORD = 'correct-horse-1'

export const config: HubIdConfig = {
  controlDatabaseUrl: 'postgres://test',
  jwtSecret: new TextEncoder().encode('hub-id-test-secret-0123456789abcdef'),
  contours: {
    mafhub: { origins: ['https://mafhub.pro'], botUsername: 'tigran_ai_bot' },
    mafboard: { origins: ['https://mafboard.com'], botUsername: 'mafboard_test_bot' },
  },
  passkey: { rpId: 'mafhub.pro', rpName: 'HUB ID', origins: ['https://mafhub.pro', 'https://mafboard.com'] },
}

class MemoryChallenges implements ChallengeStore {
  private store = new Map<string, string>()
  async put(key: string, value: string) {
    this.store.set(key, value)
  }
  async take(key: string) {
    const value = this.store.get(key) ?? null
    this.store.delete(key)
    return value
  }
}

/** Настоящие опции WebAuthn, но проверка подписи подменена: ответ `{id, ok}`. */
const fakeWebAuthn: WebAuthn = {
  ...simpleWebAuthn,
  verifyRegistrationResponse: (async ({ response }: { response: { id: string; ok?: boolean } }) => ({
    verified: response.ok !== false,
    registrationInfo: { credential: { id: response.id, publicKey: new Uint8Array([1, 2, 3]), counter: 0, transports: ['internal'] } },
  })) as unknown as WebAuthn['verifyRegistrationResponse'],
  verifyAuthenticationResponse: (async ({ response }: { response: { ok?: boolean } }) => ({
    verified: response.ok !== false,
    authenticationInfo: { newCounter: 7 },
  })) as unknown as WebAuthn['verifyAuthenticationResponse'],
}

export interface TestContext {
  repo: MemoryHubIdRepo
  service: HubIdService
  passkeys: HubIdPasskeys
  clock: { now: Date }
  limiter: RateLimiter & { blocked: Set<string> }
  staffPermissions: Map<string, Record<string, boolean>>
}

export function createContext(): TestContext {
  const repo = new MemoryHubIdRepo()
  const clock = { now: NOW }
  const now = () => clock.now
  const staffPermissions = new Map<string, Record<string, boolean>>()
  const service = new HubIdService({
    repo,
    config,
    now,
    hashPassword: async (p) => `hash:${p}`,
    verifyPassword: async (p, h) => h === `hash:${p}`,
    staffPermissions: async (clubId, accountId) => staffPermissions.get(`${clubId}:${accountId}`) ?? null,
  })
  const passkeys = new HubIdPasskeys(service, repo, config, new MemoryChallenges(), now, fakeWebAuthn)
  const blocked = new Set<string>()
  const limiter = {
    blocked,
    async hit(key: string) {
      return ![...blocked].some((prefix) => key.startsWith(prefix))
    },
  }
  return { repo, service, passkeys, clock, limiter, staffPermissions }
}

/** Код билета из ссылки на бота: t.me/<bot>?start=hid_<code>. */
export function codeOf(ticket: StartedTicket): string {
  return ticket.botUrl.split('start=hid_')[1] ?? ''
}

/** Зарегистрированный и подтверждённый в боте аккаунт с паролем. */
export async function confirmedAccount(ctx: TestContext, phone = PHONE, tgId = 1001) {
  const ticket = await ctx.service.register({ phone, password: PASSWORD, displayName: 'Кай', consent: true, contour: 'mafhub', app: 'web', deviceName: 'Тест' })
  await ctx.service.botConfirm(codeOf(ticket), { id: tgId, username: 'kai' }, phone)
  const poll = await ctx.service.poll(ticket.ticketId, ticket.pollSecret)
  if (poll.status !== 'confirmed' || poll.kind === 'reset') throw new Error('регистрация не подтвердилась')
  return poll.session
}

export const ADMIN_TOKEN = 'admin-test-token'
const adminGuard: MiddlewareHandler<HubIdEnv> = async (c, next) => {
  if (c.req.header('authorization') !== `Bearer ${ADMIN_TOKEN}`) return c.json({ error: 'unauthorized' }, 401)
  c.set('adminActor', 'sa:test')
  await next()
}

export function createApp(ctx: TestContext, configured = true) {
  return createHubIdRouter(
    () => (configured ? { service: ctx.service, passkeys: ctx.passkeys, config, limiter: ctx.limiter } : { error: 'нет HUB_ID_JWT_SECRET' }),
    { adminGuard },
  )
}

export async function call(
  app: ReturnType<typeof createApp>,
  method: string,
  path: string,
  options: { body?: unknown; token?: string; headers?: Record<string, string> } = {},
) {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'x-real-ip': '10.0.0.1', ...options.headers }
  if (options.token) headers['authorization'] = `Bearer ${options.token}`
  const res = await app.request(path, { method, headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) })
  const text = await res.text()
  let json: Record<string, any> = {}
  try {
    json = JSON.parse(text)
  } catch {
    json = {}
  }
  return { status: res.status, json, text }
}
