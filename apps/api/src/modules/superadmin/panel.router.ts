import { Hono, type Context } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import type { MafboardRepo } from '../mafboard/repo.js'
import { decideClubApplication, type DecisionDeps } from '../mafboard/clubBot.js'
import { ACADEMY_TRACKS, GAME_MODES, MAFBOARD_GAMES, catalogUpdateSchema } from '../platform/mafboardCatalog.js'
import { publishCatalog, readCatalog } from '../platform/catalogService.js'
import type { PlatformStore } from '../platform/store.js'
import type { SuperadminEnv } from './superadmin-token.js'

// ─────────────────────────────────────────────────────────────────────────────
// Панель владельца платформы (admin.mafhub.pro): то, чего не было в суперадминке клубов.
//   GET  /panel/overview                 — MafBoard и HUB ID в цифрах + журнал;
//   GET  /panel/mafboard/catalog         — игры и Академия, как их видит владелец;
//   PUT  /panel/mafboard/catalog         — опубликовать (поверх ревизии, иначе 409);
//   GET  /panel/inbox                    — что ждёт решения;
//   POST /panel/inbox/mafboard/:id       — одобрить/отклонить клуб MafBoard;
//   GET  /panel/audit                    — журнал панели.
// Весь блок — под requireSuperadmin (superadmin/index.ts). Клубы MafHUB — по-прежнему /clubs*.
// ─────────────────────────────────────────────────────────────────────────────

export interface PanelDeps {
  store: () => PlatformStore
  mafboard: () => (DecisionDeps & { repo: MafboardRepo }) | { error: string }
  hubIdCounts: () => Promise<{ accounts: number; blocked: number } | null>
  now: () => Date
}

const DAY_MS = 86_400_000
const MSK_OFFSET_MS = 3 * 3_600_000

/** Начало текущих суток по Москве. */
export function mskDayStart(now: Date): Date {
  const msk = now.getTime() + MSK_OFFSET_MS
  return new Date(msk - (msk % DAY_MS) - MSK_OFFSET_MS)
}

const actorOf = (c: Context<SuperadminEnv>): string => {
  const sa = c.get('superadmin')
  return sa.login ? `${sa.login}` : `sa:${sa.sub}`
}

const decisionSchema = z.object({ decision: z.enum(['approve', 'reject']) })

function catalogBody(state: Awaited<ReturnType<typeof readCatalog>>) {
  return {
    ...state,
    meta: { games: MAFBOARD_GAMES, modes: GAME_MODES, tracks: ACADEMY_TRACKS },
  }
}

export function createPanelRouter(deps: PanelDeps): Hono<SuperadminEnv> {
  const router = new Hono<SuperadminEnv>()

  router.onError((error, c) => {
    console.error('[panel] ошибка', error)
    return c.json({ error: 'Не удалось выполнить запрос. Попробуйте ещё раз.' }, 500)
  })

  router.get('/panel/overview', async (c) => {
    const now = deps.now()
    const mb = deps.mafboard()
    const [mafboard, hubId, audit] = await Promise.all([
      'error' in mb ? Promise.resolve(null) : mb.repo.panelCounts(mskDayStart(now), new Date(now.getTime() - 7 * DAY_MS)).catch(() => null),
      deps.hubIdCounts().catch(() => null),
      deps.store().recentAudit(12).catch(() => []),
    ])
    return c.json({ mafboard, hubId, audit })
  })

  router.get('/panel/mafboard/catalog', async (c) => c.json(catalogBody(await readCatalog(deps.store()))))

  router.put('/panel/mafboard/catalog', zValidator('json', catalogUpdateSchema), async (c) => {
    const { revision, catalog } = c.req.valid('json')
    const result = await publishCatalog(deps.store(), catalog, revision, actorOf(c))
    if (!result.ok) {
      return c.json({ error: 'Каталог только что изменили в другом окне. Посмотрите свежую версию и повторите.', current: catalogBody(result.conflict) }, 409)
    }
    return c.json({ ...catalogBody(result.state), changes: result.changes })
  })

  router.get('/panel/inbox', async (c) => {
    const mb = deps.mafboard()
    if ('error' in mb) return c.json({ mafboard: { available: false, applications: [] } })
    const pending = await mb.repo.pendingClubApplications(50)
    const applications = await Promise.all(pending.map(async (app) => {
      const user = await mb.repo.userById(app.userId)
      return {
        id: app.id,
        name: app.name,
        city: app.city,
        createdAt: app.createdAt.toISOString(),
        applicant: user
          ? { name: [user.tgFirstName, user.tgLastName].filter(Boolean).join(' '), username: user.tgUsername }
          : null,
      }
    }))
    return c.json({ mafboard: { available: true, applications } })
  })

  router.post('/panel/inbox/mafboard/:id', zValidator('json', decisionSchema), async (c) => {
    const mb = deps.mafboard()
    if ('error' in mb) return c.json({ error: 'MafBoard на сервере выключен' }, 503)
    const { decision } = c.req.valid('json')
    const result = await decideClubApplication(mb, c.req.param('id'), decision)
    if (!result) return c.json({ error: 'Заявку уже решили или её нет' }, 409)
    await deps.store().audit({
      actor: actorOf(c),
      area: 'mafboard',
      action: decision === 'approve' ? 'club_application_approved' : 'club_application_rejected',
      details: { name: result.name, clubId: result.clubId },
    }).catch((error) => console.error('[panel] журнал не записан', error))
    return c.json({ ok: true, ...result })
  })

  router.get('/panel/audit', async (c) => {
    const limit = Math.min(Math.max(Number(c.req.query('limit')) || 50, 1), 200)
    return c.json({ audit: await deps.store().recentAudit(limit) })
  })

  return router
}
