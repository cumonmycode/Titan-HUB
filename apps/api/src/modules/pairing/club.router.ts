import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { createHash, randomBytes } from 'node:crypto'
import { asc, eq, screens, spaces } from '@titan/database'
import type { AppEnv } from '../../types.js'
import { requireAuth, requirePermission, requireRole } from '../../middleware/auth.js'
import { requestOrigin } from '../notifications/staff-calls.js'
import { tabletSessionFor } from '../auth/auth.router.js'
import { redisPairStore } from './router.js'
import { confirmPairing, lookupCode, pendingRequest, PairError, PAIR_CODE_TTL_SEC, type PairResult, type PairStore } from './core.js'

// ─────────────────────────────────────────────────────────────────────────────
// Привязка со стороны клуба (MafHUB → Устройства → «Добавить»): сотрудник с правом
// «Устройства» вводит код с экрана, выбирает тип и место и подтверждает. Экран
// привязывается к клубу, а не к человеку: уволили сотрудника — экран работает.
// ─────────────────────────────────────────────────────────────────────────────

export type PairType = 'menu' | 'ads' | 'booth_tv' | 'tablet'

export const PAIR_TYPE_LABELS: Record<PairType, string> = {
  menu: 'ТВ · меню',
  ads: 'ТВ · реклама',
  booth_tv: 'ТВ в кабинке',
  tablet: 'Планшет кабинки',
}

/** Что, скорее всего, это за экран — по приложению, которое просит код. */
const DEFAULT_TYPE: Record<string, PairType> = { menu: 'menu', launcher: 'booth_tv', desktop: 'ads', tablet: 'tablet' }

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

const CodeSchema = z.object({ code: z.string().trim().min(4).max(12) })

const ConfirmSchema = CodeSchema.extend({
  type: z.enum(['menu', 'ads', 'booth_tv', 'tablet']),
  /** Существующий экран («Общий зал»). Нет — создаём новый с именем name. */
  screenId: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(60).optional(),
  /** Кабинка для планшета. */
  spaceId: z.string().uuid().optional(),
})

function pairError(c: { json: (body: unknown, status: 404 | 410 | 429 | 503) => Response }, error: unknown) {
  if (!(error instanceof PairError)) throw error
  if (error.code === 'locked') return c.json({ error: error.message, retryAfter: error.retryAfter }, 429)
  if (error.code === 'expired') return c.json({ error: error.message }, 410)
  if (error.code === 'busy') return c.json({ error: error.message }, 503)
  return c.json({ error: error.message }, 404)
}

export function createClubPairingRouter(store: () => PairStore = redisPairStore) {
  const router = new Hono<AppEnv>()
  router.use('*', requireAuth, requireRole('owner', 'staff'), requirePermission('devices'))

  // Код с экрана → что за устройство, куда его можно поставить. Экран видит «Подтверждает …».
  router.post('/lookup', zValidator('json', CodeSchema), async (c) => {
    const user = c.get('user')
    const db = c.var.db
    try {
      const device = await lookupCode(store(), c.req.valid('json').code, { key: `${c.var.club?.id ?? 'main'}:${user.sub}`, name: user.nickname })
      const [screenRows, spaceRows] = await Promise.all([
        db.select({ id: screens.id, name: screens.name, kind: screens.kind, deviceTokenHash: screens.deviceTokenHash })
          .from(screens).orderBy(asc(screens.sortOrder), asc(screens.name)),
        db.select({ id: spaces.id, name: spaces.name }).from(spaces).where(eq(spaces.isActive, true)).orderBy(asc(spaces.name)),
      ])
      return c.json({
        device: { ...device, suggestedType: DEFAULT_TYPE[device.app] ?? 'menu' },
        screens: screenRows.map(({ deviceTokenHash, ...s }) => ({ ...s, paired: !!deviceTokenHash })),
        spaces: spaceRows,
        types: PAIR_TYPE_LABELS,
      })
    } catch (error) {
      return pairError(c, error)
    }
  })

  router.post('/confirm', zValidator('json', ConfirmSchema), async (c) => {
    const user = c.get('user')
    const db = c.var.db
    const body = c.req.valid('json')
    const s = store()
    try {
      // Сначала убедиться, что код ещё жив: иначе создали бы экран зря.
      if (!(await pendingRequest(s, body.code))) throw new PairError('expired', 'Код истёк — на экране уже новый')
      const host = requestOrigin(c)
      const club = c.var.club?.name ?? 'MafHUB'
      let result: PairResult
      if (body.type === 'tablet') {
        if (!body.spaceId) return c.json({ error: 'Выберите кабинку' }, 400)
        const [space] = await db.select({ id: spaces.id, name: spaces.name }).from(spaces).where(eq(spaces.id, body.spaceId))
        if (!space) return c.json({ error: 'Кабинка не найдена' }, 404)
        const session = await tabletSessionFor(db, space, { id: user.sub, nickname: user.nickname }, c.var.club?.id ?? null)
        if (!session) return c.json({ error: 'Не удалось создать сессию планшета' }, 500)
        result = { kind: 'tablet', host, club, label: `${PAIR_TYPE_LABELS.tablet} · ${space.name}`, session }
      } else {
        let screen = body.screenId ? (await db.select().from(screens).where(eq(screens.id, body.screenId)))[0] : undefined
        if (body.screenId && !screen) return c.json({ error: 'Экран не найден' }, 404)
        if (!screen) {
          const name = body.name ?? PAIR_TYPE_LABELS[body.type]
          ;[screen] = await db.insert(screens).values({ name, kind: body.type === 'ads' ? 'slideshow' : 'menu' }).returning()
        }
        if (!screen) return c.json({ error: 'Не удалось создать экран' }, 500)
        // Одноразовый секрет экрана: дальше экран сам меняет его на свой токен (/screens/device/claim).
        const secret = randomBytes(24).toString('base64url')
        await db.update(screens)
          .set({ pairingHash: sha256(secret), pairingExpiresAt: new Date(Date.now() + PAIR_CODE_TTL_SEC * 1000), updatedAt: new Date() })
          .where(eq(screens.id, screen.id))
        result = { kind: 'screen', host, secret, club, label: `${PAIR_TYPE_LABELS[body.type]} · ${screen.name}` }
      }
      await confirmPairing(s, body.code, result)
      return c.json({ ok: true, label: result.label })
    } catch (error) {
      return pairError(c, error)
    }
  })

  return router
}

export const clubPairingRouter = createClubPairingRouter()
