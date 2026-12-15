/**
 * Вход в HUB и приложение клуба (My Titan) через HUB ID.
 *
 * Приложение входит в HUB ID (номер и пароль, ключ доступа, Telegram) и меняет access-токен
 * HUB ID на свой обычный токен клуба: POST /api/auth/hub-id/exchange { accessToken, app }.
 * Токен — тот же, что выдают старые входы через Tai (hub-login.ts, app-login.ts), поэтому
 * клубы, роли, бонусы и история остаются прежними. Старые входы работают как раньше.
 *
 * Профиль клуба берётся из склейки (hub_id_links). Ещё не связан — ответ needs_link со ссылкой
 * на бота: человек соглашается связать профили там. Гостя без профиля приложение клуба
 * регистрирует анкетой (register) — профиль ждёт подтверждения персонала в HUB, как раньше.
 * HUB открывается только с доступом, который выдал владелец платформы (или перенесла склейка).
 */
import { Hono, type Context } from 'hono'
import { z } from 'zod'
import { profiles, eq, and, isNull, sql, type Profile } from '@titan/database'
import { signToken } from '@titan/auth'
import { clientIp } from '../../lib/clientIp.js'
import { getSharedRedis } from '../../lib/redis.js'
import { appLoginBlockedUntil, reloginBanMessage } from '../../lib/app-account.js'
import { notify } from '../notifications/push.js'
import { getHubIdLinks, getHubIdService, hubIdPasskeyRpId, listAppClubs, mainClubId } from '../hub-id/index.js'
import { requireAuth } from '../../middleware/auth.js'
import { HUB_ID_LINK_START } from '../hub-id/bot.js'
import { HubIdError } from '../hub-id/service.js'
import { taiUsername } from '../tg/club.js'
import { isStaffRole } from '../tg/identity.js'
import type { AppEnv } from '../../types.js'

export const hubIdLoginRouter = new Hono<AppEnv>()

// Как у старых входов: HUB — 30 дней с продлением, приложение клуба — год.
const STAFF_TOKEN_TTL = '30d'
const APP_TOKEN_TTL = '365d'
const EXCHANGE_MAX = 60
const EXCHANGE_WINDOW_SEC = 10 * 60
const MIN_BIRTH_YEAR = 1920

const squash = (s: string) => s.trim().replace(/\s+/g, ' ')

const ExchangeSchema = z.object({
  accessToken: z.string().min(16).max(4096),
  app: z.enum(['hub', 'club_app']),
  register: z.object({
    nickname: z.string().transform(squash).pipe(z.string().min(2, 'Никнейм — от 2 символов').max(32, 'Никнейм — до 32 символов')),
    fullName: z.string().transform(squash).pipe(z.string().min(2, 'Введите имя').max(80, 'Имя слишком длинное')),
    birthday: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Проверьте дату рождения')
      .refine((v) => Number(v.slice(0, 4)) >= MIN_BIRTH_YEAR && !Number.isNaN(Date.parse(v)), 'Проверьте дату рождения'),
  }).optional(),
})

const userOf = (p: Profile) => ({ id: p.id, nickname: p.nickname, role: p.role, photoUrl: p.photoUrl })

async function controlClubId(c: Context<AppEnv>): Promise<string | null> {
  return c.var.club?.id ?? (await mainClubId())
}

async function throttled(key: string): Promise<boolean> {
  try {
    const results = await getSharedRedis().multi().set(key, '0', 'EX', EXCHANGE_WINDOW_SEC, 'NX').incr(key).exec()
    return Number(results?.[1]?.[1]) > EXCHANGE_MAX
  } catch {
    return false
  }
}

async function nicknameTaken(c: Context<AppEnv>, nickname: string): Promise<boolean> {
  const [hit] = await c.var.db.select({ id: profiles.id }).from(profiles).where(sql`lower(${profiles.nickname}) = lower(${nickname})`).limit(1)
  return !!hit
}

// Клубы для выбора в приложении клиента: регистрация уходит на сервер выбранного клуба,
// и подтверждение приходит именно в его HUB.
hubIdLoginRouter.get('/clubs', async (c) => {
  try {
    return c.json({ clubs: await listAppClubs() })
  } catch (error) {
    console.error('[hub-id] список клубов не прочитался:', error)
    return c.json({ clubs: [] })
  }
})

hubIdLoginRouter.post('/exchange', async (c) => {
  const parsed = ExchangeSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Проверьте данные', code: 'invalid_request' }, 400)
  const service = getHubIdService()
  const links = getHubIdLinks()
  if (!service || !links) return c.json({ error: 'HUB ID сейчас недоступен', code: 'not_configured' }, 503)
  if (await throttled(`${c.var.club?.id ?? 'main'}:hubid:exchange:${clientIp(c)}`)) {
    return c.json({ error: 'Слишком много попыток. Подождите немного', code: 'rate_limited' }, 429)
  }
  const input = parsed.data
  const db = c.var.db
  const tokenClubId = c.var.club?.id ?? null

  try {
    const { account } = await service.accountForAccessToken(input.accessToken, 'mafhub')
    const clubId = await controlClubId(c)
    if (!clubId) return c.json({ error: 'Клуб не найден в реестре MafHUB', code: 'club_unknown' }, 404)

    const link = await links.linkFor(account.id, 'club_profile', clubId)
    let profile: Profile | null = null
    if (link) {
      ;[profile = null] = await db.select().from(profiles).where(and(eq(profiles.id, link.externalId), isNull(profiles.deletedAt))).limit(1)
      if (!profile) return c.json({ error: 'Профиль в клубе удалён — напишите администратору', code: 'profile_deleted' }, 404)
    } else {
      // Свой профиль в этом клубе есть, но не связан — связать можно только в боте, с согласия.
      const own = (await links.candidates(account)).filter((p) => p.kind === 'club_profile' && p.clubId === clubId)
      if (own.length) {
        const bot = await taiUsername(db)
        return c.json({
          error: 'Свяжите профиль клуба с HUB ID в Telegram — бот спросит согласие',
          code: 'needs_link',
          botUrl: bot ? `https://t.me/${bot}?start=${HUB_ID_LINK_START}` : null,
        }, 409)
      }
      if (input.app === 'hub') {
        return c.json({ error: 'Доступа к HUB этого клуба нет — его выдаёт владелец платформы', code: 'no_access' }, 403)
      }
      if (!input.register) return c.json({ error: 'Заполните анкету гостя', code: 'no_profile' }, 404)
      if (await nicknameTaken(c, input.register.nickname)) {
        return c.json({ error: `Никнейм «${input.register.nickname}» уже занят — придумайте другой`, code: 'nickname_taken' }, 409)
      }
      const tgId = account.tgId === null ? null : String(account.tgId)
      const [tgHolder] = tgId ? await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.tgId, tgId)).limit(1) : []
      ;[profile = null] = await db.insert(profiles).values({
        nickname: input.register.nickname,
        fullName: input.register.fullName,
        birthday: input.register.birthday,
        phone: account.phone,
        role: 'client',
        // Ждёт подтверждения персонала в HUB: до него без бонусов и оплаты в приложении.
        registrationStatus: 'pending',
        signupSource: 'app',
        signupMeta: { platform: 'hub_id', device: null },
        tgId: tgHolder ? null : tgId,
        tgUsername: tgHolder ? null : account.tgUsername,
      }).returning()
      if (!profile) throw new Error('профиль не создан')
      // Профиль заводит сам человек в приложении — привязка без отдельного вопроса в боте.
      await links.attach(account, { kind: 'club_profile', clubId, externalId: profile.id, role: 'client' }, account.id)
      void notify({
        type: 'client_registration',
        title: 'Новая регистрация в приложении клуба',
        body: `${profile.nickname} · ${profile.fullName ?? ''} — подтвердите в «Клиентах»`,
        meta: { clientId: profile.id },
      }, db, tokenClubId).catch(() => {})
    }

    if (input.app === 'hub') {
      if (!isStaffRole(profile.role) || !(await links.hubAccess(account.id, clubId))) {
        return c.json({ error: 'Доступа к HUB этого клуба нет — его выдаёт владелец платформы', code: 'no_access' }, 403)
      }
      const token = await signToken({ sub: profile.id, role: profile.role, nickname: profile.nickname, clubId: tokenClubId }, STAFF_TOKEN_TTL)
      return c.json({ token, user: userOf(profile), hasPin: !!profile.pin })
    }

    const banned = appLoginBlockedUntil(profile)
    if (banned) return c.json({ error: reloginBanMessage(banned), code: 'relogin_ban' }, 403)
    if (profile.appDeletedAt) await db.update(profiles).set({ appDeletedAt: null }).where(eq(profiles.id, profile.id))
    const token = await signToken({ sub: profile.id, role: profile.role, nickname: profile.nickname, clubId: tokenClubId }, APP_TOKEN_TTL)
    return c.json({ token, user: userOf(profile), pending: profile.registrationStatus === 'pending' })
  } catch (error) {
    if (error instanceof HubIdError) return c.json({ error: error.message, code: error.code }, error.status as 401)
    console.error('[hub-id] обмен токена HUB ID:', error)
    return c.json({ error: 'Что-то пошло не так. Попробуйте ещё раз', code: 'internal' }, 500)
  }
})

// ── «Один HUB ID»: дозаполнение после старого входа (доска Upgrade) ─────────────
// Человек вошёл по-старому (Tai, номер в приложении). Приложение спрашивает, связан ли его
// профиль клуба с HUB ID и чего не хватает, и предлагает дозаполнить только недостающее.

hubIdLoginRouter.get('/upgrade', requireAuth, async (c) => {
  const links = getHubIdLinks()
  const rpId = hubIdPasskeyRpId()
  if (!links || !rpId) return c.json({ available: false })
  const clubId = await controlClubId(c)
  if (!clubId) return c.json({ available: false })
  try {
    const status = await links.upgradeStatus('club_profile', clubId, c.get('user').sub, rpId)
    // «Связать всё» — в боте контура: он спросит согласие на каждый найденный профиль.
    const bot = status?.unlinked.length ? await taiUsername(c.var.db) : null
    return c.json({
      available: true,
      linked: !!status,
      ...(status ?? {}),
      linkBotUrl: bot ? `https://t.me/${bot}?start=${HUB_ID_LINK_START}` : null,
    })
  } catch (error) {
    console.error('[hub-id] статус дозаполнения:', error)
    return c.json({ available: false })
  }
})

const LinkSchema = z.object({ accessToken: z.string().min(16).max(4096) })

// Вошёл в HUB ID (номер и пароль или Telegram) — связать с ним профиль клуба, под которым
// приложение уже работает. Профиль должен быть его же (номер или Telegram совпадают).
hubIdLoginRouter.post('/link', requireAuth, async (c) => {
  const parsed = LinkSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Проверьте данные', code: 'invalid_request' }, 400)
  const service = getHubIdService()
  const links = getHubIdLinks()
  if (!service || !links) return c.json({ error: 'HUB ID сейчас недоступен', code: 'not_configured' }, 503)
  try {
    const { account } = await service.accountForAccessToken(parsed.data.accessToken, 'mafhub')
    const clubId = await controlClubId(c)
    if (!clubId) return c.json({ error: 'Клуб не найден в реестре MafHUB', code: 'club_unknown' }, 404)
    const result = await links.linkSignedIn(account, { kind: 'club_profile', clubId, externalId: c.get('user').sub })
    if (result === 'other_account') return c.json({ error: 'Этот профиль уже связан с другим HUB ID', code: 'other_account' }, 409)
    if (result === 'not_own') {
      return c.json({ error: 'Номер или Telegram в профиле клуба не совпадают с HUB ID — свяжите профиль в боте', code: 'not_own' }, 409)
    }
    return c.json({ ok: true, linked: result })
  } catch (error) {
    if (error instanceof HubIdError) return c.json({ error: error.message, code: error.code }, error.status as 401)
    console.error('[hub-id] связывание профиля:', error)
    return c.json({ error: 'Что-то пошло не так. Попробуйте ещё раз', code: 'internal' }, 500)
  }
})
