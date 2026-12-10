/**
 * «Экраны» — телевизоры клуба с приложением Titan Menu (миграция 068) и ТВ в кабинках
 * с главным экраном Titan TV (миграция 091).
 *
 * HUB (веб и приложение): список экранов, настройки каждого (поворот, тема, лента),
 * показ и реклама ленты, привязка и отвязка приставки. Правит владелец, персонал смотрит.
 *
 * Элементы экрана — screen_slides (миграция 069):
 *   placement 'show' — показ по кругу на весь экран: меню клуба или картинка, у каждого
 *     своё время, анимация входа и её скорость (transitionMs);
 *   placement 'band' — реклама в ленте тарифов внутри меню: картинка или карточка с QR.
 *
 * Приставка: телефон находит её в локальной сети, берёт здесь одноразовый секрет
 * (POST /:id/pairing, 10 минут) и передаёт приставке; та меняет его на свой токен
 * (POST /device/claim) и раз в 20 с отмечается (POST /device/heartbeat) — так HUB
 * видит «в сети», а приставка узнаёт поворот. Экран удалили или отвязали — пульс
 * отвечает 401, приставка возвращается к экрану привязки.
 *
 * ТВ в кабинке привязывается так же (device_app 'launcher'). Он ещё присылает в пульсе
 * своё состояние, берёт рекламу (GET /device/content) и слушает пульт из HUB
 * (GET /device/stream; команды — POST /:id/command, launcher.ts).
 *
 * Компьютер с Windows (device_app 'desktop', Titan Screen, миграция 100): показ идёт
 * на второй монитор. Привязать можно и с телефона (как приставку), и кодом из HUB
 * (POST /:id/pairing?format=code — 8 знаков вводятся в самом приложении). В пульсе он
 * присылает свои мониторы; на какой выводить — screens.display_id, его меняют и HUB
 * (PATCH /:id), и само приложение (PATCH /device/settings). Поменяли — сигнал
 * 'settings' по потоку, и компьютер переносит показ сразу.
 *
 * Показ: GET /:id/public — без авторизации, то же, что видит гость на ТВ.
 */
import type { AppEnv } from '../../types.js'
import type { Context } from 'hono'
import type { Screen } from '@titan/database'
import { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { Redis } from 'ioredis'
import { createHash, randomBytes } from 'node:crypto'
import { screens, screenSlides, eq, and, ne, asc, desc, gt } from '@titan/database'
import { requireAuth, requireRole } from '../../middleware/auth.js'
import { clientIp } from '../../lib/clientIp.js'
import { requestOrigin } from '../notifications/staff-calls.js'
import { SCREEN_THEMES, screenPayload } from './screen-content.js'
import { APPEARANCES, currentHoliday, themeList } from './themes/index.js'
import {
  CommandSchema,
  DESKTOP_ACTIONS,
  DeviceStateSchema,
  adsVersion,
  commandSignal,
  launcherAds,
  publishScreenSignal,
  screensChannel,
  signalFor,
} from './launcher.js'

const PAIRING_TTL_MS = 10 * 60_000
/** Код привязки для ввода руками: 8 знаков без похожих (0/O, 1/I/L) — 31⁸ ≈ 8·10¹¹. */
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
const CODE_LENGTH = 8
/** Приставка отмечается раз в 20 с; дольше минуты тишины — «не в сети». */
const ONLINE_WINDOW_MS = 60_000
/** Поток пульта молчит не дольше 25 с, иначе nginx и Wi‑Fi роутер его закроют. */
const STREAM_PING_MS = 25_000

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

function pairingCode(): string {
  const bytes = randomBytes(CODE_LENGTH)
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('')
}

/** Секрет как его хэшируем: короткий код — без дефисов и пробелов, заглавными. */
const pairingKey = (secret: string) =>
  secret.length <= CODE_LENGTH + 4 ? secret.replace(/[\s-]/g, '').toUpperCase() : secret
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const httpUrl = z.string().trim().max(1000).url().refine((u) => /^https?:\/\//i.test(u), 'Нужна ссылка http(s)')

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Время в формате ЧЧ:ММ')

const ScreenSchema = z.object({
  name: z.string().trim().min(1).max(60),
  // Устарело с миграции 069 (показ задаётся элементами), принимается от старых сборок.
  kind: z.enum(['menu', 'slideshow']).default('menu'),
  rotation: z.union([z.literal(0), z.literal(90), z.literal(270)]).default(0),
  theme: z.enum(SCREEN_THEMES).default('night'),
  // Вид: тёмный, светлый или по расписанию (светлый с lightFrom до darkFrom, время клуба).
  appearance: z.enum(APPEARANCES).default('dark'),
  lightFrom: hhmm.default('10:00'),
  darkFrom: hhmm.default('18:00'),
  // В дни праздника экран сам показывает его тему.
  holidayAuto: z.boolean().default(false),
  bandSec: z.number().int().min(5).max(300).default(20),
  // ТВ в кабинке: показывать ли рекламу и чью ленту (null — как на экране с меню).
  adsEnabled: z.boolean().default(true),
  adsScreenId: z.string().uuid().nullable().default(null),
  // Компьютер с Titan Screen: монитор для показа (null — первый не основной).
  displayId: z.string().trim().min(1).max(40).nullable().default(null),
})

const SlideSchema = z.object({
  placement: z.enum(['band', 'show']).default('band'),
  // page — анимированная сцена: linkUrl — её страница, imageUrl — статичный кадр (миграция 101).
  kind: z.enum(['image', 'card', 'menu', 'page']),
  imageUrl: httpUrl.nullable().optional(),
  title: z.string().trim().max(80).nullable().optional(),
  body: z.string().trim().max(240).nullable().optional(),
  linkUrl: httpUrl.nullable().optional(),
  durationSec: z.number().int().min(3).max(3600).default(10),
  transition: z.enum(['fade', 'slide', 'zoom', 'flip', 'none']).default('fade'),
  transitionMs: z.number().int().min(200).max(5000).default(900),
  fit: z.enum(['contain', 'cover']).default('contain'),
  isActive: z.boolean().default(true),
})

type SlideShape = { placement: 'band' | 'show'; kind: 'image' | 'card' | 'menu' | 'page'; imageUrl?: string | null; linkUrl?: string | null }

/** Что где допустимо: в показе — меню, картинки и анимации, в ленте — картинки и карточки. */
function slideError(s: SlideShape): string | null {
  if (s.placement === 'show' && s.kind === 'card') return 'В показе — только меню, картинки и анимации'
  if (s.placement === 'band' && s.kind === 'page') return 'Анимация добавляется в показ, а не в ленту'
  if (s.kind === 'page' && (!s.linkUrl || !s.imageUrl)) return 'Анимации нужны страница и статичный кадр'
  if (s.placement === 'band' && s.kind === 'menu') return 'Меню добавляется в показ, а не в ленту'
  if (s.kind === 'image' && !s.imageUrl) return 'Нужна картинка'
  return null
}

/** Что привязано к экрану: приставка Titan Menu, ТВ кабинки с Titan TV или компьютер с Titan Screen. */
const DeviceAppSchema = z.enum(['menu', 'launcher', 'desktop'])

const ClaimSchema = z.object({
  // Секрет от телефона (32 знака) или код из HUB, набранный руками (8 знаков).
  secret: z.string().trim().min(CODE_LENGTH).max(200),
  deviceId: z.string().trim().min(4).max(100),
  model: z.string().trim().max(100).optional(),
  appVersion: z.string().trim().max(30).optional(),
  // Titan Menu не присылает — значит, это он.
  app: DeviceAppSchema.default('menu'),
})

const HeartbeatSchema = z.object({
  appVersion: z.string().trim().max(30).optional(),
  app: DeviceAppSchema.optional(),
  state: DeviceStateSchema.optional(),
})

/** Что в показе экрана: есть ли меню и сколько картинок (для списка и подписи). */
/**
 * Сводка активного показа: есть ли меню, сколько картинок и роликов (kind 'page'), и
 * картинка первого элемента без меню — превью экрана с рекламой в HUB.
 */
type ShowSummary = { menu: boolean; images: number; pages: number; poster: string | null }

async function showSummaries(db: AppEnv['Variables']['db'], screenId?: string): Promise<Map<string, ShowSummary>> {
  const rows = await db.select({ screenId: screenSlides.screenId, kind: screenSlides.kind, imageUrl: screenSlides.imageUrl }).from(screenSlides)
    .where(and(
      eq(screenSlides.placement, 'show'),
      eq(screenSlides.isActive, true),
      ...(screenId ? [eq(screenSlides.screenId, screenId)] : []),
    ))
    .orderBy(asc(screenSlides.sortOrder))
  const out = new Map<string, ShowSummary>()
  for (const r of rows) {
    if (!r.screenId) continue
    const sum = out.get(r.screenId) ?? { menu: false, images: 0, pages: 0, poster: null }
    const isPage = r.kind === 'page'
    out.set(r.screenId, r.kind === 'menu'
      ? { ...sum, menu: true }
      : { ...sum, images: sum.images + (isPage ? 0 : 1), pages: sum.pages + (isPage ? 1 : 0), poster: sum.poster ?? r.imageUrl ?? null })
  }
  return out
}

/** Экран для HUB: без хэшей токенов, со статусом приставки и сводкой показа. */
function publicScreen(s: Screen, summary?: ShowSummary) {
  // Пустой показ на ТВ — это меню (screen-content.ts).
  const show = summary && (summary.menu || summary.images || summary.pages) ? summary : { menu: true, images: 0, pages: 0, poster: null }
  const online = !!s.deviceTokenHash && !!s.lastSeenAt && Date.now() - s.lastSeenAt.getTime() < ONLINE_WINDOW_MS
  return {
    id: s.id,
    name: s.name,
    kind: show.menu ? 'menu' as const : 'slideshow' as const,
    show,
    rotation: s.rotation,
    theme: s.theme,
    appearance: s.appearance,
    lightFrom: s.lightFrom,
    darkFrom: s.darkFrom,
    holidayAuto: s.holidayAuto,
    bandSec: s.bandSec,
    sortOrder: s.sortOrder,
    paired: !!s.deviceTokenHash,
    online,
    deviceApp: s.deviceTokenHash ? s.deviceApp ?? 'menu' : null,
    // Состояние ТВ имеет смысл, только пока он на связи.
    deviceState: online ? s.deviceState : null,
    adsEnabled: s.adsEnabled,
    adsScreenId: s.adsScreenId,
    displayId: s.displayId,
    deviceModel: s.deviceModel,
    appVersion: s.appVersion,
    deviceIp: s.deviceIp,
    pairedAt: s.pairedAt,
    lastSeenAt: s.lastSeenAt,
  }
}

/** Что приставке нужно знать о своём экране (ответ привязки и пульса). */
const deviceView = (s: Screen) => ({
  screenId: s.id, name: s.name, kind: s.kind, rotation: s.rotation, app: s.deviceApp ?? 'menu', displayId: s.displayId,
})

/** Компьютер с Titan Screen: монитор или поворот поменяли — перенести показ сразу. */
const settingsChanged = (c: Context<AppEnv>, s: Screen) => {
  if (s.deviceApp === 'desktop') void publishScreenSignal(c.var.club?.id, { type: 'settings', screenId: s.id })
}

/** Что компьютер с Titan Screen может поменять у своего экрана сам. */
const DeviceSettingsSchema = z.object({
  displayId: z.string().trim().min(1).max(40).nullable().optional(),
  rotation: z.union([z.literal(0), z.literal(90), z.literal(270)]).optional(),
})

const unpairedFields = {
  deviceId: null,
  deviceModel: null,
  appVersion: null,
  deviceIp: null,
  deviceTokenHash: null,
  deviceApp: null,
  deviceState: null,
  pairedAt: null,
  lastSeenAt: null,
}

const bearer = (c: Context<AppEnv>) => c.req.header('authorization')?.replace(/^Bearer\s+/i, '').trim() || null

/** Экран, к которому привязано устройство с этим токеном. */
async function deviceScreen(c: Context<AppEnv>): Promise<Screen | null> {
  const token = bearer(c)
  if (!token) return null
  const [screen] = await c.var.db.select().from(screens).where(eq(screens.deviceTokenHash, sha256(token)))
  return screen ?? null
}

/** Реклама могла поменяться — ТВ кабинок перезапросят её сразу. */
const contentChanged = (c: Context<AppEnv>) => {
  void publishScreenSignal(c.var.club?.id, { type: 'content', screenId: '*' })
}

export const screensRouter = new Hono<AppEnv>()

// ── Приставка (до /:id, иначе 'device' поймался бы как id) ─────────────────

screensRouter.post('/device/claim', zValidator('json', ClaimSchema), async (c) => {
  const db = c.var.db
  const body = c.req.valid('json')
  const [screen] = await db.select().from(screens)
    .where(and(eq(screens.pairingHash, sha256(pairingKey(body.secret))), gt(screens.pairingExpiresAt, new Date())))
  if (!screen) return c.json({ error: 'Код привязки неверный или устарел — получите новый в HUB' }, 404)

  const token = randomBytes(32).toString('base64url')
  const now = new Date()
  const [paired] = await db.transaction(async (tx) => {
    // Приставка была привязана к другому экрану — там она больше не показывает.
    await tx.update(screens).set({ ...unpairedFields, updatedAt: now })
      .where(and(eq(screens.deviceId, body.deviceId), ne(screens.id, screen.id)))
    return tx.update(screens).set({
      deviceId: body.deviceId,
      deviceModel: body.model || null,
      appVersion: body.appVersion || null,
      deviceIp: clientIp(c),
      deviceTokenHash: sha256(token),
      deviceApp: body.app,
      deviceState: null,
      pairedAt: now,
      lastSeenAt: now,
      pairingHash: null,
      pairingExpiresAt: null,
      updatedAt: now,
    }).where(eq(screens.id, screen.id)).returning()
  })
  if (!paired) return c.json({ error: 'Экран не найден' }, 404)
  return c.json({ ...deviceView(paired), token })
})

screensRouter.post('/device/heartbeat', zValidator('json', HeartbeatSchema), async (c) => {
  const db = c.var.db
  const token = bearer(c)
  if (!token) return c.json({ error: 'Нет токена приставки' }, 401)
  const { appVersion, app, state } = c.req.valid('json')
  const [screen] = await db.update(screens)
    .set({
      lastSeenAt: new Date(),
      deviceIp: clientIp(c),
      ...(appVersion ? { appVersion } : {}),
      ...(app ? { deviceApp: app } : {}),
      ...(state ? { deviceState: state } : {}),
    })
    .where(eq(screens.deviceTokenHash, sha256(token)))
    .returning()
  if (!screen) return c.json({ error: 'Приставка не привязана' }, 401)
  if (screen.deviceApp !== 'launcher') return c.json(deviceView(screen))
  return c.json({ ...deviceView(screen), adsVersion: adsVersion(await launcherAds(db, screen)) })
})

// Компьютер с Titan Screen: монитор и поворот из самого приложения — то же поле, что в HUB.
screensRouter.patch('/device/settings', zValidator('json', DeviceSettingsSchema), async (c) => {
  const screen = await deviceScreen(c)
  if (!screen) return c.json({ error: 'Приставка не привязана' }, 401)
  const patch = c.req.valid('json')
  const [updated] = await c.var.db.update(screens).set({ ...patch, updatedAt: new Date() })
    .where(eq(screens.id, screen.id)).returning()
  return c.json(deviceView(updated ?? screen))
})

// Устройство отвязывается само («Отвязать» в Titan Screen): экран остаётся, устройство уходит.
screensRouter.post('/device/unpair', async (c) => {
  const screen = await deviceScreen(c)
  if (!screen) return c.json({ ok: true })
  await c.var.db.update(screens).set({ ...unpairedFields, updatedAt: new Date() }).where(eq(screens.id, screen.id))
  return c.json({ ok: true })
})

// ТВ в кабинке: реклама для главного экрана и заставки.
screensRouter.get('/device/content', async (c) => {
  const screen = await deviceScreen(c)
  if (!screen) return c.json({ error: 'Приставка не привязана' }, 401)
  const ads = await launcherAds(c.var.db, screen)
  return c.json({ name: screen.name, ads, adsVersion: adsVersion(ads) })
})

// ТВ в кабинке: пульт из HUB. Один поток на ТВ, в нём команды этому экрану и
// «реклама поменялась». Пульс при этом идёт как раньше — он и есть «в сети».
screensRouter.get('/device/stream', async (c) => {
  const screen = await deviceScreen(c)
  if (!screen) return c.json({ error: 'Приставка не привязана' }, 401)
  const channel = screensChannel(c.var.club?.id)
  // nginx не должен копить поток в буфере — иначе команда придёт с опозданием.
  c.header('X-Accel-Buffering', 'no')

  return streamSSE(c, async (stream) => {
    const redis = new Redis(process.env['REDIS_URL'] ?? 'redis://redis:6379')
    let closed = false
    redis.on('message', (_ch, raw) => {
      if (closed) return
      const signal = signalFor(screen.id, raw)
      if (signal) stream.writeSSE({ data: JSON.stringify(signal) }).catch(() => {})
    })
    await redis.subscribe(channel).catch(() => {})
    await stream.writeSSE({ data: JSON.stringify({ type: 'ready', screenId: screen.id }) })

    const ping = setInterval(() => {
      if (!closed) stream.writeSSE({ event: 'ping', data: '1' }).catch(() => {})
    }, STREAM_PING_MS)
    stream.onAbort(() => {
      closed = true
      clearInterval(ping)
      redis.unsubscribe(channel).catch(() => {})
      redis.disconnect()
    })
    await new Promise<void>((resolve) => {
      const t = setInterval(() => {
        if (closed) {
          clearInterval(t)
          resolve()
        }
      }, 1000)
    })
  })
})

// ── Показ на ТВ (без авторизации, как /menu/public) ────────────────────────

screensRouter.get('/:id/public', async (c) => {
  const db = c.var.db
  const id = c.req.param('id')
  if (!UUID.test(id)) return c.json({ error: 'Экран не найден' }, 404)
  const [screen] = await db.select().from(screens).where(eq(screens.id, id))
  if (!screen) return c.json({ error: 'Экран не найден' }, 404)
  // ?theme=&variant= — предпросмотр темы из HUB, настройки экрана не меняются.
  return c.json(await screenPayload(db, screen, { theme: c.req.query('theme'), variant: c.req.query('variant') }))
})

// ── HUB: экраны ─────────────────────────────────────────────────────────────

async function findScreen(db: AppEnv['Variables']['db'], id: string): Promise<Screen | null> {
  if (!UUID.test(id)) return null
  const [screen] = await db.select().from(screens).where(eq(screens.id, id))
  return screen ?? null
}

screensRouter.get('/', requireAuth, requireRole('owner', 'staff'), async (c) => {
  const db = c.var.db
  const [rows, summaries] = await Promise.all([
    db.select().from(screens).orderBy(asc(screens.sortOrder), asc(screens.createdAt)),
    showSummaries(db),
  ])
  return c.json({ screens: rows.map((s) => publicScreen(s, summaries.get(s.id))) })
})

screensRouter.post('/', requireAuth, requireRole('owner'), zValidator('json', ScreenSchema), async (c) => {
  const db = c.var.db
  const body = c.req.valid('json')
  const [last] = await db.select({ sortOrder: screens.sortOrder }).from(screens).orderBy(desc(screens.sortOrder)).limit(1)
  // Новый экран сразу показывает меню; картинки владелец добавит в показ сам.
  const screen = await db.transaction(async (tx) => {
    const [created] = await tx.insert(screens).values({ ...body, sortOrder: (last?.sortOrder ?? -1) + 1 }).returning()
    if (!created) return null
    await tx.insert(screenSlides).values({
      screenId: created.id, placement: 'show', kind: 'menu', durationSec: 60, transition: 'fade', transitionMs: 900, sortOrder: 0,
    })
    return created
  })
  if (!screen) return c.json({ error: 'Экран не создан' }, 500)
  return c.json({ screen: publicScreen(screen, { menu: true, images: 0, pages: 0, poster: null }) }, 201)
})

// Каталог тем для выбора в HUB (до /:id — иначе «themes» сочтётся id экрана).
screensRouter.get('/themes', requireAuth, requireRole('owner', 'staff'), (c) =>
  c.json({ themes: themeList(), holiday: currentHoliday(new Date()) }))

screensRouter.get('/:id', requireAuth, requireRole('owner', 'staff'), async (c) => {
  const db = c.var.db
  const screen = await findScreen(db, c.req.param('id'))
  if (!screen) return c.json({ error: 'Экран не найден' }, 404)
  const [rows, summaries] = await Promise.all([
    db.select().from(screenSlides)
      .where(eq(screenSlides.screenId, screen.id)).orderBy(asc(screenSlides.sortOrder), asc(screenSlides.createdAt)),
    showSummaries(db, screen.id),
  ])
  return c.json({
    screen: publicScreen(screen, summaries.get(screen.id)),
    show: rows.filter((r) => r.placement === 'show'),
    slides: rows.filter((r) => r.placement === 'band'),
  })
})

screensRouter.patch('/:id', requireAuth, requireRole('owner'), zValidator('json', ScreenSchema.partial()), async (c) => {
  const db = c.var.db
  const screen = await findScreen(db, c.req.param('id'))
  if (!screen) return c.json({ error: 'Экран не найден' }, 404)
  const patch = c.req.valid('json')
  if (patch.adsScreenId && !(await findScreen(db, patch.adsScreenId))) return c.json({ error: 'Экран с рекламой не найден' }, 400)
  const [[updated], summaries] = await Promise.all([
    db.update(screens).set({ ...patch, updatedAt: new Date() }).where(eq(screens.id, screen.id)).returning(),
    showSummaries(db, screen.id),
  ])
  if ('adsEnabled' in patch || 'adsScreenId' in patch) contentChanged(c)
  if (updated && ('displayId' in patch || 'rotation' in patch)) settingsChanged(c, updated)
  return c.json({ screen: publicScreen(updated ?? screen, summaries.get(screen.id)) })
})

screensRouter.delete('/:id', requireAuth, requireRole('owner'), async (c) => {
  const db = c.var.db
  const screen = await findScreen(db, c.req.param('id'))
  if (!screen) return c.json({ error: 'Экран не найден' }, 404)
  await db.delete(screens).where(eq(screens.id, screen.id))
  // Экран мог быть источником рекламы для ТВ в кабинках.
  contentChanged(c)
  return c.json({ ok: true })
})

// Пульт ТВ в кабинке: команда уходит сразу, по потоку. Персонал тоже может — вывести
// гостю сообщение или вернуть ТВ на главный экран после гостей.
screensRouter.post('/:id/command', requireAuth, requireRole('owner', 'staff'), zValidator('json', CommandSchema), async (c) => {
  const db = c.var.db
  const screen = await findScreen(db, c.req.param('id'))
  if (!screen) return c.json({ error: 'Экран не найден' }, 404)
  const command = c.req.valid('json')
  const supported = screen.deviceApp === 'launcher' ? command.action !== 'identify'
    : screen.deviceApp === 'desktop' ? DESKTOP_ACTIONS.has(command.action) : false
  if (!screen.deviceTokenHash || !supported) return c.json({ error: 'Этот экран такую команду не выполняет' }, 409)
  const delivered = await publishScreenSignal(c.var.club?.id, commandSignal(screen.id, command))
  if (!delivered) return c.json({ error: 'Телевизор сейчас не на связи — команда не дошла' }, 409)
  return c.json({ ok: true })
})

// Одноразовый секрет для приставки: телефон передаёт его по локальной сети вместе
// с адресом клуба. ?format=code — короткий код, его набирают руками в Titan Screen
// на компьютере. Новый запрос заменяет прежний секрет.
screensRouter.post('/:id/pairing', requireAuth, requireRole('owner'), async (c) => {
  const db = c.var.db
  const screen = await findScreen(db, c.req.param('id'))
  if (!screen) return c.json({ error: 'Экран не найден' }, 404)
  const secret = c.req.query('format') === 'code' ? pairingCode() : randomBytes(24).toString('base64url')
  const expiresAt = new Date(Date.now() + PAIRING_TTL_MS)
  await db.update(screens).set({ pairingHash: sha256(secret), pairingExpiresAt: expiresAt, updatedAt: new Date() })
    .where(eq(screens.id, screen.id))
  return c.json({ secret, host: requestOrigin(c), expiresAt })
})

screensRouter.post('/:id/unpair', requireAuth, requireRole('owner'), async (c) => {
  const db = c.var.db
  const screen = await findScreen(db, c.req.param('id'))
  if (!screen) return c.json({ error: 'Экран не найден' }, 404)
  const [[updated], summaries] = await Promise.all([
    db.update(screens)
      .set({ ...unpairedFields, pairingHash: null, pairingExpiresAt: null, updatedAt: new Date() })
      .where(eq(screens.id, screen.id)).returning(),
    showSummaries(db, screen.id),
  ])
  return c.json({ screen: publicScreen(updated ?? screen, summaries.get(screen.id)) })
})

// ── HUB: показ и реклама ленты (элементы экрана) ────────────────────────────

screensRouter.get('/:id/slides', requireAuth, requireRole('owner', 'staff'), async (c) => {
  const db = c.var.db
  const screen = await findScreen(db, c.req.param('id'))
  if (!screen) return c.json({ error: 'Экран не найден' }, 404)
  const placement = c.req.query('placement')
  const slides = await db.select().from(screenSlides)
    .where(and(
      eq(screenSlides.screenId, screen.id),
      ...(placement === 'band' || placement === 'show' ? [eq(screenSlides.placement, placement)] : []),
    ))
    .orderBy(asc(screenSlides.sortOrder), asc(screenSlides.createdAt))
  return c.json({ slides })
})

screensRouter.post('/:id/slides', requireAuth, requireRole('owner'), zValidator('json', SlideSchema), async (c) => {
  const db = c.var.db
  const screen = await findScreen(db, c.req.param('id'))
  if (!screen) return c.json({ error: 'Экран не найден' }, 404)
  const body = c.req.valid('json')
  const error = slideError(body)
  if (error) return c.json({ error }, 400)
  const [last] = await db.select({ sortOrder: screenSlides.sortOrder }).from(screenSlides)
    .where(and(eq(screenSlides.screenId, screen.id), eq(screenSlides.placement, body.placement)))
    .orderBy(desc(screenSlides.sortOrder)).limit(1)
  const [slide] = await db.insert(screenSlides)
    .values({ ...body, screenId: screen.id, sortOrder: (last?.sortOrder ?? -1) + 1 }).returning()
  if (body.placement === 'band') contentChanged(c)
  return c.json({ slide }, 201)
})

// Порядок — ДО /:id/slides/:slideId, иначе 'reorder' поймался бы как id слайда.
screensRouter.patch('/:id/slides/reorder', requireAuth, requireRole('owner'), zValidator('json', z.object({
  items: z.array(z.object({ id: z.string().uuid(), sortOrder: z.number().int() })),
})), async (c) => {
  const db = c.var.db
  const screen = await findScreen(db, c.req.param('id'))
  if (!screen) return c.json({ error: 'Экран не найден' }, 404)
  const { items } = c.req.valid('json')
  await db.transaction(async (tx) => {
    for (const { id, sortOrder } of items) {
      await tx.update(screenSlides).set({ sortOrder, updatedAt: new Date() })
        .where(and(eq(screenSlides.id, id), eq(screenSlides.screenId, screen.id)))
    }
  })
  contentChanged(c)
  return c.json({ ok: true })
})

screensRouter.patch('/:id/slides/:slideId', requireAuth, requireRole('owner'), zValidator('json', SlideSchema.partial()), async (c) => {
  const db = c.var.db
  const screen = await findScreen(db, c.req.param('id'))
  const slideId = c.req.param('slideId')
  if (!screen || !UUID.test(slideId)) return c.json({ error: 'Слайд не найден' }, 404)
  const where = and(eq(screenSlides.id, slideId), eq(screenSlides.screenId, screen.id))
  const [current] = await db.select().from(screenSlides).where(where)
  if (!current) return c.json({ error: 'Слайд не найден' }, 404)
  const patch = c.req.valid('json')
  const error = slideError({ ...current, ...patch })
  if (error) return c.json({ error }, 400)
  const [slide] = await db.update(screenSlides).set({ ...patch, updatedAt: new Date() }).where(where).returning()
  if (!slide) return c.json({ error: 'Слайд не найден' }, 404)
  if (slide.placement === 'band' || current.placement === 'band') contentChanged(c)
  return c.json({ slide })
})

screensRouter.delete('/:id/slides/:slideId', requireAuth, requireRole('owner'), async (c) => {
  const db = c.var.db
  const screen = await findScreen(db, c.req.param('id'))
  const slideId = c.req.param('slideId')
  if (!screen || !UUID.test(slideId)) return c.json({ error: 'Слайд не найден' }, 404)
  await db.delete(screenSlides).where(and(eq(screenSlides.id, slideId), eq(screenSlides.screenId, screen.id)))
  contentChanged(c)
  return c.json({ ok: true })
})
