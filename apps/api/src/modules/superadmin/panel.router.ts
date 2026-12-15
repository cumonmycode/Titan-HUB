import { Hono, type Context } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import type { MafboardRepo } from '../mafboard/repo.js'
import { decideClubApplication, type DecisionDeps } from '../mafboard/clubBot.js'
import { ACADEMY_TRACKS, GAME_MODES, MAFBOARD_GAMES, catalogUpdateSchema } from '../platform/mafboardCatalog.js'
import { publishCatalog, readCatalog } from '../platform/catalogService.js'
import type { PlatformStore } from '../platform/store.js'
import { publicCatalog } from '../platform/mafboardCatalog.js'
import { accessOverrides, allUserAccess, effectiveCatalog, readUserAccess, saveUserAccess, userAccessSchema } from '../platform/userAccess.js'
import type { HubPeopleGateway } from '../platform/hubPeopleTypes.js'
import { DEFAULT_PERMISSIONS, PERMISSION_LABELS } from '../../lib/permissions.js'
import type { SuperadminEnv } from './superadmin-token.js'

// ─────────────────────────────────────────────────────────────────────────────
// Панель владельца платформы (admin.mafhub.pro): то, чего не было в суперадминке клубов.
//   GET  /panel/overview                 — MafBoard и HUB ID в цифрах + журнал;
//   GET  /panel/mafboard/catalog         — игры и Академия, как их видит владелец;
//   PUT  /panel/mafboard/catalog         — опубликовать (поверх ревизии, иначе 409);
//   GET  /panel/inbox                    — что ждёт решения;
//   POST /panel/inbox/mafboard/:id       — одобрить/отклонить клуб MafBoard;
//   GET  /panel/audit                    — журнал панели;
//   GET  /panel/hub/people               — люди всех клубов MafHUB (клиенты, сотрудники, владельцы);
//   GET|PATCH /panel/hub/people/:club/:id — карточка человека: роль и права сотрудника;
//   GET  /panel/mafboard/users           — пользователи MafBoard: судьи, владельцы клубов, ведущие;
//   GET  /panel/mafboard/users/:id       — карточка: клубы, личный доступ к играм, режимам, Академии;
//   PUT  /panel/mafboard/users/:id/access — личный доступ (поверх ревизии, иначе 409);
//   POST|DELETE /panel/mafboard/users/:id/clubs[/:clubId] — назначить/снять судью или владельца клуба.
// Весь блок — под requireSuperadmin (superadmin/index.ts). Клубы MafHUB — по-прежнему /clubs*.
// ─────────────────────────────────────────────────────────────────────────────

export interface PanelDeps {
  store: () => PlatformStore
  mafboard: () => (DecisionDeps & { repo: MafboardRepo }) | { error: string }
  hubIdCounts: () => Promise<{ accounts: number; blocked: number } | null>
  hubPeople: HubPeopleGateway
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
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const hubRoles = ['owner', 'staff', 'client', 'tablet'] as const
const hubPatchSchema = z.object({
  role: z.enum(['owner', 'staff', 'client']).optional(),
  permissions: z.record(z.boolean()).optional(),
}).refine((v) => v.role !== undefined || v.permissions !== undefined, 'Нечего менять')
const accessUpdateSchema = z.object({ revision: z.number().int().min(0), access: userAccessSchema })
const memberSchema = z.object({ clubId: z.string().uuid(), role: z.enum(['owner', 'judge']) })
const PERMISSIONS_META = Object.keys(DEFAULT_PERMISSIONS).map((key) => ({ key, label: PERMISSION_LABELS[key] ?? key, byDefault: DEFAULT_PERMISSIONS[key] }))
const CLUB_ROLE_LABEL = { owner: 'владелец клуба', judge: 'судья' } as const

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

  // ── Люди клубов MafHUB ────────────────────────────────────────────────────

  router.get('/panel/hub/people', async (c) => {
    const role = c.req.query('role')
    const club = c.req.query('club')
    const result = await deps.hubPeople.list({
      query: (c.req.query('q') ?? '').slice(0, 80),
      clubId: club && UUID.test(club) ? club : null,
      role: role && (hubRoles as readonly string[]).includes(role) ? (role as (typeof hubRoles)[number]) : null,
    }, 300)
    return c.json(result)
  })

  router.get('/panel/hub/people/:club/:id', async (c) => {
    const person = await deps.hubPeople.get(c.req.param('club'), c.req.param('id'))
    if (!person) return c.json({ error: 'Человек не найден' }, 404)
    return c.json({ person, permissions: PERMISSIONS_META })
  })

  router.patch('/panel/hub/people/:club/:id', zValidator('json', hubPatchSchema), async (c) => {
    const patch = c.req.valid('json')
    const result = await deps.hubPeople.update(c.req.param('club'), c.req.param('id'), patch)
    if (!result.ok) return c.json({ error: result.message }, result.status)
    await deps.store().audit({
      actor: actorOf(c), area: 'mafhub', action: 'hub_person_changed',
      details: { club: result.person.clubName, name: result.person.nickname, role: patch.role ?? null, permissions: patch.permissions ? true : false },
    }).catch((error) => console.error('[panel] журнал не записан', error))
    return c.json({ person: result.person, permissions: PERMISSIONS_META })
  })

  // ── Пользователи MafBoard ─────────────────────────────────────────────────

  router.get('/panel/mafboard/users', async (c) => {
    const mb = deps.mafboard()
    if ('error' in mb) return c.json({ error: 'MafBoard на сервере выключен' }, 503)
    const [users, access] = await Promise.all([
      mb.repo.panelUsers({ query: (c.req.query('q') ?? '').slice(0, 80) }, 300),
      allUserAccess(deps.store()),
    ])
    return c.json({ users: users.map((u) => ({ ...u, overrides: access.has(u.id) ? accessOverrides(access.get(u.id)!) : 0 })) })
  })

  const userCard = async (mb: { repo: MafboardRepo }, id: string) => {
    const [found, own, state, clubs] = await Promise.all([
      mb.repo.panelUsers({ id }, 1),
      readUserAccess(deps.store(), id),
      readCatalog(deps.store()),
      mb.repo.panelClubs(),
    ])
    const user = found[0]
    if (!user) return null
    return {
      user,
      ...own,
      effective: publicCatalog(effectiveCatalog(state.catalog, own.access), state.revision),
      catalog: state.catalog,
      clubs,
      meta: { games: MAFBOARD_GAMES, modes: GAME_MODES, tracks: ACADEMY_TRACKS },
    }
  }

  router.get('/panel/mafboard/users/:id', async (c) => {
    const mb = deps.mafboard()
    if ('error' in mb) return c.json({ error: 'MafBoard на сервере выключен' }, 503)
    const card = await userCard(mb, c.req.param('id'))
    return card ? c.json(card) : c.json({ error: 'Пользователь не найден' }, 404)
  })

  router.put('/panel/mafboard/users/:id/access', zValidator('json', accessUpdateSchema), async (c) => {
    const mb = deps.mafboard()
    if ('error' in mb) return c.json({ error: 'MafBoard на сервере выключен' }, 503)
    const id = c.req.param('id')
    const user = (await mb.repo.panelUsers({ id }, 1))[0]
    if (!user) return c.json({ error: 'Пользователь не найден' }, 404)
    const { revision, access } = c.req.valid('json')
    const saved = await saveUserAccess(deps.store(), id, access, revision, actorOf(c), user.name)
    if (!saved.ok) {
      return c.json({ error: 'Доступ этого человека только что изменили в другом окне. Посмотрите свежую версию и повторите.', current: await userCard(mb, id) }, 409)
    }
    return c.json(await userCard(mb, id))
  })

  router.post('/panel/mafboard/users/:id/clubs', zValidator('json', memberSchema), async (c) => {
    const mb = deps.mafboard()
    if ('error' in mb) return c.json({ error: 'MafBoard на сервере выключен' }, 503)
    const id = c.req.param('id')
    const { clubId, role } = c.req.valid('json')
    const [user, club] = await Promise.all([mb.repo.panelUsers({ id }, 1).then((u) => u[0]), mb.repo.clubById(clubId)])
    if (!user) return c.json({ error: 'Пользователь не найден' }, 404)
    if (!club) return c.json({ error: 'Клуб не найден' }, 404)
    // Смена роли — заменой записи: addClubMember не перезаписывает существующую.
    await mb.repo.removeClubMember(clubId, id)
    await mb.repo.addClubMember({ clubId, userId: id, role, addedBy: null, addedAt: deps.now() })
    await deps.store().audit({
      actor: actorOf(c), area: 'mafboard', action: 'club_member_set',
      details: { name: user.name, club: club.name, role: CLUB_ROLE_LABEL[role] },
    }).catch((error) => console.error('[panel] журнал не записан', error))
    return c.json(await userCard(mb, id))
  })

  router.delete('/panel/mafboard/users/:id/clubs/:clubId', async (c) => {
    const mb = deps.mafboard()
    if ('error' in mb) return c.json({ error: 'MafBoard на сервере выключен' }, 503)
    const id = c.req.param('id')
    const clubId = c.req.param('clubId')
    const [user, club] = await Promise.all([mb.repo.panelUsers({ id }, 1).then((u) => u[0]), mb.repo.clubById(clubId)])
    if (!user || !club) return c.json({ error: 'Не найдено' }, 404)
    const membership = user.clubs.find((m) => m.id === clubId)
    if (membership?.role === 'owner' && !(await mb.repo.clubMembers(clubId)).some((m) => m.role === 'owner' && m.userId !== id)) {
      return c.json({ error: 'Это единственный владелец клуба — сначала назначьте другого' }, 409)
    }
    await mb.repo.removeClubMember(clubId, id)
    await deps.store().audit({
      actor: actorOf(c), area: 'mafboard', action: 'club_member_removed', details: { name: user.name, club: club.name },
    }).catch((error) => console.error('[panel] журнал не записан', error))
    return c.json(await userCard(mb, id))
  })

  router.get('/panel/audit', async (c) => {
    const limit = Math.min(Math.max(Number(c.req.query('limit')) || 50, 1), 200)
    return c.json({ audit: await deps.store().recentAudit(limit) })
  })

  return router
}
