import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { MiddlewareHandler } from 'hono'
import { secureHeaders } from 'hono/secure-headers'
import { prettyJSON } from 'hono/pretty-json'
import { bodyLimit } from 'hono/body-limit'
import { db, sql } from '@titan/database'
import { rateLimit } from './middleware/rateLimit.js'
import { tenantContext } from './middleware/tenant.js'
import { requireActiveSubscription } from './middleware/subscription.js'
import { requireModule, requireAiPaid } from './middleware/module.js'
import { clubRouter } from './modules/club/club.router.js'
import { pairingRouter } from './modules/pairing/router.js'
import { clubPairingRouter } from './modules/pairing/club.router.js'
import { alertsRouter } from './modules/notifications/alerts.router.js'
import { tgRouter } from './modules/tg/tg.router.js'
import { payRouter } from './modules/pay/pay.router.js'
import { bookingsRouter } from './modules/bookings/bookings.router.js'
import { siteRouter } from './modules/site/site.router.js'
import { platformRouter } from './modules/platform/index.js'
import { hubIdRouter } from './modules/hub-id/index.js'
import { siteAdminRouter } from './modules/site/stories.js'
import { geoRouter } from './modules/geo/geo.router.js'

import { authRouter } from './modules/auth/auth.router.js'
import { appLoginRouter } from './modules/auth/app-login.js'
import { hubLoginRouter } from './modules/auth/hub-login.js'
import { hubIdLoginRouter } from './modules/auth/hub-id-login.js'
import { taiRouter } from './modules/tg/tai.router.js'
import { posRouter } from './modules/pos/pos.router.js'
import { tabletRouter, tabletsRouter } from './modules/tablet/tablet.router.js'
import { smartHomeRouter } from './modules/smart-home/smart-home.router.js'
import { shiftsRouter } from './modules/shifts/shifts.router.js'
import { menuRouter } from './modules/menu/menu.router.js'
import { screensRouter } from './modules/screens/screens.router.js'
import { clientsRouter } from './modules/clients/clients.router.js'
import { collectionsRouter } from './modules/collections/collections.router.js'
import { eventsRouter } from './modules/events/events.router.js'
import { customersRouter } from './modules/customers/customers.router.js'
import { spacesRouter } from './modules/spaces/spaces.router.js'
import { analyticsRouter } from './modules/analytics/analytics.router.js'
import { suppliesRouter } from './modules/supplies/supplies.router.js'
import { expensesRouter } from './modules/expenses/expenses.router.js'
import { certificatesRouter } from './modules/certificates/certificates.router.js'
import { salaryRouter } from './modules/salary/salary.router.js'
import { refundsRouter } from './modules/refunds/refunds.router.js'
import { notificationsRouter } from './modules/notifications/notifications.router.js'
import { aiRouter } from './modules/ai/ai.router.js'
import { smmRouter } from './modules/smm/smm.router.js'
import { systemRouter } from './modules/system/system.router.js'
import { tgAdminRouter } from './modules/tg/admin.router.js'
import { taiInboxRouter } from './modules/tg/inbox.router.js'
import { leadsRouter } from './modules/requests/leads.router.js'
import { scheduleRouter } from './modules/schedule/schedule.router.js'
import { uploadRouter } from './modules/upload/upload.router.js'
import { staffRouter } from './modules/staff/staff.router.js'
import { cashopsRouter } from './modules/cashops/cashops.router.js'
import { discountsRouter } from './modules/discounts/discounts.router.js'
import { loyaltyRouter } from './modules/loyalty/loyalty.router.js'
import { inventoryRouter } from './modules/inventory/inventory.router.js'
import { goodsRouter } from './modules/goods/goods.router.js'
import { plategaRouter } from './modules/platega/platega.router.js'
import { pricingRouter } from './modules/pricing/pricing.router.js'
import { gomafiaRouter } from './modules/gomafia/gomafia.router.js'
import { superadminRouter } from './modules/superadmin/index.js'
import { residentRouter } from './modules/resident/resident.router.js'
import { broadcastRouter } from './modules/resident/broadcast.router.js'
import { mafboardRouter } from './modules/mafboard/index.js'
import { readPublicCatalog } from './modules/platform/catalogService.js'
import { platformStore } from './modules/platform/runtime.js'
import { connectPublicRouter } from './modules/connect/public.router.js'
import { connectManageRouter } from './modules/connect/manage.router.js'

const app = new Hono()

// ── Логгер запросов с маскированием секретов в URL ───────────────────────────
// SSE-эндпоинты (/notifications/stream, /api/pos/checks/:id/events) принимают JWT
// через query-параметр ?token=<...>, потому что браузерный EventSource не умеет
// слать заголовок Authorization. Штатный hono/logger печатает строку из c.req.url
// (полный путь С query) → токен утекал бы в логи как валидный токен доступа.
// Поэтому используем собственный логгер того же формата ("  <-- METHOD path" и
// "  --> METHOD path status Nms"), но с БЕЗОПАСНЫМ путём: token / authorization /
// любые *token*-ключи в query маскируются в REDACTED. Метод, путь (без секретов),
// статус и тайминг сохраняются.
function redactUrlPath(rawUrl: string): string {
  // Берём pathname + search из полного URL; на нестандартном вводе — строка как есть.
  let pathWithQuery: string
  try {
    const u = new URL(rawUrl)
    pathWithQuery = u.pathname + u.search
  } catch {
    pathWithQuery = rawUrl
  }
  const qIdx = pathWithQuery.indexOf('?')
  if (qIdx === -1) return pathWithQuery
  const path = pathWithQuery.slice(0, qIdx)
  const params = new URLSearchParams(pathWithQuery.slice(qIdx + 1))
  let changed = false
  for (const key of Array.from(params.keys())) {
    // Любой ключ, содержащий "token" (token, access_token…), и явный
    // authorization/auth маскируем целиком, не раскрывая длину/префикс секрета.
    const lk = key.toLowerCase()
    if (lk.includes('token') || lk === 'authorization' || lk === 'auth') {
      params.set(key, 'REDACTED')
      changed = true
    }
  }
  if (!changed) return pathWithQuery
  const qs = params.toString()
  return qs ? `${path}?${qs}` : path
}

const requestLogger: MiddlewareHandler = async (c, next) => {
  const method = c.req.method
  // c.req.raw.url — полный URL запроса, в нём и живёт query с токеном.
  const safePath = redactUrlPath(c.req.raw.url)
  console.log(`  <-- ${method} ${safePath}`)
  const start = Date.now()
  await next()
  console.log(`  --> ${method} ${safePath} ${c.res.status} ${Date.now() - start}ms`)
}

app.use('*', requestLogger)
app.use('*', secureHeaders())
app.use(
  '*',
  cors({
    origin: process.env['FRONTEND_URL'] ?? 'http://localhost:3000',
    credentials: true,
  })
)
app.use('*', prettyJSON())
// Общий предел тела 1 МБ. У загрузки картинок (/api/upload, фото анкеты /api/auth/app/photo)
// свой — в роутере: файл до 8 МБ; у голоса Tai (/api/ai/assistant/transcribe) — тоже 8 МБ;
// у восстановления из файла (/api/system/restore-upload) — тоже свой, в system.router.
const defaultBodyLimit = bodyLimit({ maxSize: 1 * 1024 * 1024 })
// Файлы СММ (видео для рилс до 60 МБ, фото клуба, скриншоты статистики) — лимит в smm.router.
const SMM_UPLOAD_RE = /^\/api\/smm\/(?:posts\/[0-9a-f-]{36}\/media|assets|analytics\/screenshot)$/i
// Фото игрока MafBoard (до 8 МБ) — лимит в modules/mafboard/clubRoster.ts, после проверки входа.
const MAFBOARD_PHOTO_RE = /^\/api\/mafboard\/v1\/clubs\/[0-9a-f-]{36}\/players\/[0-9a-f-]{36}\/photo$/i
const hasOwnBodyLimit = (path: string): boolean =>
  path.startsWith('/api/upload/') || path === '/api/auth/app/photo' || path === '/api/system/restore-upload' || path === '/api/ai/assistant/transcribe' ||
  SMM_UPLOAD_RE.test(path) || MAFBOARD_PHOTO_RE.test(path)
app.use('/api/*', (c, next) => (hasOwnBodyLimit(c.req.path) ? next() : defaultBodyLimit(c, next)))
app.use('/api/*', rateLimit)
// Инжект БД клуба в контекст (Фаза 1). Wave 0: дефолтная БД = синглтон.
app.use('/api/*', tenantContext)

// Liveness: процесс жив (используется healthcheck контейнера).
app.get('/health', (c) => c.json({ ok: true, ts: Date.now() }))
app.get('/api/health', (c) => c.json({ ok: true, ts: Date.now() }))

// Readiness: готов обслуживать (БД доступна). Деплой/оркестратор может ждать его,
// чтобы не слать трафик до прогрева. 503 — пока не готов.
app.get('/api/health/ready', async (c) => {
  try {
    await db.execute(sql`select 1`)
    return c.json({ ready: true, ts: Date.now() })
  } catch {
    return c.json({ ready: false, ts: Date.now() }, 503)
  }
})

// Публичный контекст клуба (подписка/модули) — ДО энфорсмента подписки, чтобы
// заблокированный клуб мог прочитать свой статус и показать экран продления.
app.route('/api/club', clubRouter)
// Привязка экранов и планшетов кодом из 4 цифр: экран ещё не знает клуб и ходит на mafhub.pro.
app.route('/api/pairing', pairingRouter)

// Приёмник вебхука Telegram (бот опросов: сбор участников). Защита — secret_token
// Telegram; не гейтится подпиской (allowlist). Не для браузера.
app.route('/api/tg', tgRouter)

// Приёмник вебхуков эквайеров (СБП: Т-Банк/ЮKassa/Сбер/Альфа). Защита — подпись
// провайдера + серверная сверка статуса; не гейтится подпиской (внешний вебхук,
// не браузер). Монтируется ДО requireActiveSubscription, как /api/tg.
app.route('/api/pay', payRouter)

// Приёмник вебхука Platega (дефолтный СБП-провайдер). Это ВХОДЯЩИЙ вебхук провайдера
// (callback, не браузер): защита — пер-клубная подпись X-MerchantId/X-Secret +
// серверная сверка статуса у Platega. Монтируется ДО requireActiveSubscription и БЕЗ
// requireModule('platega') — иначе у клуба с истёкшей подпиской/выключенным модулем
// вебхук получал 402/403, гость платил, а чек не закрывался (и продление подписки
// тоже блокировалось — тупик). Целевой клуб резолвится из payload, не по Host.
app.route('/api/platega', plategaRouter)

// Сайт клуба: витрина и единая онлайн-запись гостей без авторизации (бывшая форма
// /book перенаправляет на сайт). Защита — узкий лимит по IP/телефону, ловушка для
// ботов, согласие на ПДн. ДО requireActiveSubscription.
app.route('/api/site', siteRouter)

// Геосаджест (Яндекс) — публичный прокси подсказок адресов (нужен и на /book).
// ДО requireActiveSubscription; ключ — в integrations, защита пер-IP лимитом.
app.route('/api/geo', geoRouter)

// «Звонок» персоналу принят на iPhone (CallKit) — подтверждение по одноразовому ключу
// из VoIP-push, без авторизации. ДО requireActiveSubscription: звонок уже идёт.
app.route('/api/alerts', alertsRouter)

// MafBoard — сервер отдельного приложения для ведущих мафии из любых клубов GoMafia
// (вход через своего бота, GoMafia, история игр). Не арендатор: своя БД и свои токены,
// c.var.db/club не использует, подпиской клуба не гейтится. См. docs/MAFBOARD.md.
// Каталог MafBoard (какие игры и уроки Академии включены) — публичный, его читает приложение
// при запуске: api.mafboard.com/v1/catalog. Владелец меняет его в панели admin.mafhub.pro.
app.get('/api/mafboard/v1/catalog', async (c) => {
  try {
    c.header('Cache-Control', 'public, max-age=30')
    return c.json(await readPublicCatalog(platformStore()))
  } catch (error) {
    console.error('[mafboard] каталог недоступен', error)
    return c.json({ error: 'Каталог временно недоступен' }, 503)
  }
})
app.route('/api/mafboard', mafboardRouter)

// Энфорсмент подписки на клуб-поддомене (грейс→блок). На основном домене (club=null)
// и для allowlist (/api/club, /api/health, /api/superadmin) — пропуск.
app.use('/api/*', requireActiveSubscription)

// Фиче-гейты модулей: 403, если модуль явно выключен у клуба. На основном домене
// и при отсутствии флага — пропуск (fail-open). Гейтим опциональные модули.
// Tai (ИИ) — ПЛАТНЫЙ: fail-closed для арендаторов (нужна подписка/модуль 'ai').
app.use('/api/ai/*', requireAiPaid())
// Примечание: /api/platega — это ВХОДЯЩИЙ вебхук провайдера, он смонтирован ВЫШЕ
// (до гейтов подписки/модуля). Браузерных ручек Platega нет (генерация QR/статус
// живут в /api/pos под своими гейтами), поэтому requireModule('platega') тут не нужен.
app.use('/api/events/*', requireModule('events'))
app.use('/api/certificates/*', requireModule('certificates'))
app.use('/api/discounts/*', requireModule('discounts'))
// Аналитика — фиче-модуль: арендатор с выключенным 'analytics' не получает витрины.
// fail-open на основном домене (оператор всегда видит).
app.use('/api/analytics/*', requireModule('analytics'))

// Вход в My Titan по номеру телефона + регистрация (подтверждение — в боте клуба).
app.route('/api/auth/app', appLoginRouter)
// Первый вход сотрудника в Titan HUB — через Tai в Telegram.
app.route('/api/auth/hub', hubLoginRouter)
app.route('/api/auth/hub-id', hubIdLoginRouter)
app.route('/api/auth', authRouter)
// Действия Tai с клиентами по просьбе персонала (опрос в личку).
app.use('/api/tai/*', requireAiPaid())
app.route('/api/tai', taiRouter)
// Клиентское приложение My Titan: сводка, лента, сборы, уведомления, push.
app.route('/api/resident', residentRouter)
// Рассылки клиентам из панели (лента приложения + push + бот My Titan).
app.route('/api/client-broadcasts', broadcastRouter)
app.route('/api/pos', posRouter)
// Titan Home 2.0: состояние кабинки одним запросом, поток событий зоны, меню с версией.
app.route('/api/tablet', tabletRouter)
// HUB: статус планшетов Titan Home (Управление → Экраны).
app.route('/api/tablets', tabletsRouter)
// HUB: свет и кондиционеры помещений клуба (Home Assistant) — шторка на главной кассы.
app.route('/api/smart-home', smartHomeRouter)
app.route('/api/shifts', shiftsRouter)
app.route('/api/menu', menuRouter)
// «Экраны»: ТВ с приложением Titan Menu — настройки из HUB, привязка, показ.
// Привязка экрана сотрудником клуба по коду с экрана (право «Устройства»).
app.route('/api/devices/pairing', clubPairingRouter)
app.route('/api/screens', screensRouter)
app.route('/api/clients', clientsRouter)
app.route('/api/collections', collectionsRouter)
app.route('/api/bookings', bookingsRouter)
app.route('/api/events', eventsRouter)
app.route('/api/customers', customersRouter)
app.route('/api/spaces', spacesRouter)
app.route('/api/analytics', analyticsRouter)
app.route('/api/supplies', suppliesRouter)
app.route('/api/expenses', expensesRouter)
app.route('/api/certificates', certificatesRouter)
app.route('/api/salary', salaryRouter)
app.route('/api/refunds', refundsRouter)
app.route('/api/notifications', notificationsRouter)
app.route('/api/ai', aiRouter)
// СММ и маркетинг — Tai ведёт соцсети клуба; нейросети — как у остальных ИИ-функций (модуль 'ai').
app.use('/api/smm/*', requireAiPaid())
app.route('/api/smm', smmRouter)
app.route('/api/system', systemRouter)
// Раздел «Telegram»: бот клуба, его группы и настройки каждой группы (только владелец).
app.route('/api/telegram', tgAdminRouter)
// Чат Tai с клиентами: персонал читает переписку и отвечает сам.
app.route('/api/tai-inbox', taiInboxRouter)
// «Заявки»: записи на игру, регистрации My Titan, новые из Telegram.
app.route('/api/leads', leadsRouter)
// Расписание клуба: сайт, Tai, касса и опросы берут вечера отсюда.
app.route('/api/schedule', scheduleRouter)
// Сайт клуба: публикации (турниры, вечеринки) — ведёт владелец из HUB.
app.route('/api/site-admin', siteAdminRouter)
app.route('/api/upload', uploadRouter)
app.route('/api/staff', staffRouter)
app.route('/api/cashops', cashopsRouter)
app.route('/api/discounts', discountsRouter)
app.route('/api/loyalty', loyaltyRouter)
app.route('/api/inventory', inventoryRouter)
// «Товары»: меню, остатки и операции склада одним разделом; сырьё и техкарты (070).
app.route('/api/goods', goodsRouter)
app.route('/api/pricing', pricingRouter)
app.route('/api/gomafia', gomafiaRouter)
// Titan Connect: данные клиентов клуба для сторонних сервисов. Подключение — одноразовым
// кодом из HUB (manage), дальше сервис ходит с постоянным ключом tcn_… (v1). После гейта
// подписки: у заблокированного клуба данные наружу не уходят. См. docs/TITAN_CONNECT.md.
app.route('/api/connect/manage', connectManageRouter)
app.route('/api/connect/v1', connectPublicRouter)
// Суперадмин-контур платформы (control-plane): bootstrap/login + управление клубами.
app.route('/api/superadmin', superadminRouter)
// Платформа MafHUB: заявки «Подключить клуб» с главной mafhub.pro → владельцу в Telegram.
app.route('/api/platform', platformRouter)
// HUB ID — единый вход и права для HUB, приложений клубов, MafBoard и Studio. Свои таблицы
// в control-БД и свои токены; c.var.db/club не использует, подпиской клуба не гейтится.
// Страница HUB ID — /api/hub-id; адрес со слешем на конце (старые ссылки) ведёт туда же.
app.get('/api/hub-id/', (c) => c.redirect(`/api/hub-id${new URL(c.req.url).search}`, 301))
app.route('/api/hub-id', hubIdRouter)

app.onError((err, c) => {
  // Полную ошибку логируем только на сервере; наружу — обобщённое сообщение,
  // чтобы не утекали тексты драйвера БД, имена колонок и stack-трейсы.
  console.error(err)
  return c.json({ error: 'Internal error' }, 500)
})

app.notFound((c) => c.json({ error: 'Not found' }, 404))

export { app }
