import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { Hono } from 'hono'
import { createPanelRouter, mskDayStart } from '../../src/modules/superadmin/panel.router.js'
import { defaultCatalog } from '../../src/modules/platform/mafboardCatalog.js'
import { readPublicCatalog, resetPublicCatalogCache } from '../../src/modules/platform/catalogService.js'
import type { SuperadminEnv } from '../../src/modules/superadmin/superadmin-token.js'
import { MemoryRepo } from '../mafboard/helpers.js'
import { MemoryPlatformStore } from './memoryStore.js'

let store: MemoryPlatformStore
let repo: MemoryRepo
let sent: Array<{ chatId: number; text: string }>
let app: Hono<SuperadminEnv>
let mafboardOn = true

beforeEach(() => {
  store = new MemoryPlatformStore()
  repo = new MemoryRepo()
  sent = []
  mafboardOn = true
  resetPublicCatalogCache()
  const messenger = {
    send: async (chatId: number, text: string) => { sent.push({ chatId, text }) },
    answerCallback: async () => {},
    username: async () => 'mafboard_bot',
    download: async () => null,
  }
  app = new Hono<SuperadminEnv>()
  app.use('*', async (c, next) => {
    c.set('superadmin', { sub: 'sa-1', login: 'kai', scope: 'superadmin' })
    await next()
  })
  app.route('/', createPanelRouter({
    store: () => store,
    mafboard: () => (mafboardOn ? { repo, messenger, now: () => new Date('2026-12-15T12:00:00Z') } : { error: 'выключен' }),
    hubIdCounts: async () => ({ accounts: 3, blocked: 1 }),
    now: () => new Date('2026-12-15T12:00:00Z'),
  }))
})

const json = (body: unknown) => ({ method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

test('панель отдаёт каталог по умолчанию с ревизией 0 и подписями игр', async () => {
  const res = await app.request('/panel/mafboard/catalog')
  assert.equal(res.status, 200)
  const body = await res.json() as { revision: number; catalog: { games: Record<string, { enabled: boolean }> }; meta: { games: unknown[] } }
  assert.equal(body.revision, 0)
  assert.equal(body.catalog.games['alias']?.enabled, true)
  assert.equal(body.meta.games.length, 8)
})

test('публикация меняет то, что видит приложение, и пишет журнал', async () => {
  const catalog = defaultCatalog()
  catalog.games.boom.enabled = false
  catalog.games.alias.modes.adult = false
  const res = await app.request('/panel/mafboard/catalog', json({ revision: 0, catalog }))
  assert.equal(res.status, 200)
  const body = await res.json() as { revision: number; changes: number }
  assert.equal(body.revision, 1)
  assert.equal(body.changes, 2)
  const pub = await readPublicCatalog(store)
  assert.equal(pub.games.some((g) => g.id === 'boom'), false)
  assert.deepEqual(pub.games.find((g) => g.id === 'alias')?.modes, ['classic', 'kids', 'teens'])
  assert.equal(store.log[0]?.action, 'catalog_published')
  assert.equal(store.log[0]?.actor, 'kai')
})

test('публикация поверх устаревшей ревизии — 409 со свежей версией', async () => {
  await app.request('/panel/mafboard/catalog', json({ revision: 0, catalog: defaultCatalog() }))
  const res = await app.request('/panel/mafboard/catalog', json({ revision: 0, catalog: defaultCatalog() }))
  assert.equal(res.status, 409)
  const body = await res.json() as { current: { revision: number } }
  assert.equal(body.current.revision, 1)
})

test('кривое тело каталога — 400', async () => {
  const res = await app.request('/panel/mafboard/catalog', json({ revision: 0, catalog: { games: 'нет' } }))
  assert.equal(res.status, 400)
})

test('заявка клуба MafBoard видна в «Заявках» и одобряется из панели', async () => {
  const user = await repo.upsertUserFromTelegram({ tgId: 77, tgUsername: 'ivan', tgFirstName: 'Иван', tgLastName: null, phone: null, termsVersion: null })
  const created = await repo.createClubApplication({ id: '11111111-1111-4111-8111-111111111111', userId: user.id, name: 'Клуб Север', city: 'Казань', status: 'pending', createdAt: new Date('2026-12-14T10:00:00Z'), decidedAt: null, clubId: null })
  assert.notEqual(created, 'pending_exists')

  const inbox = await (await app.request('/panel/inbox')).json() as { mafboard: { applications: Array<{ id: string; applicant: { name: string } }> } }
  assert.equal(inbox.mafboard.applications.length, 1)
  assert.equal(inbox.mafboard.applications[0]?.applicant.name, 'Иван')

  const decide = (decision: string) => app.request('/panel/inbox/mafboard/11111111-1111-4111-8111-111111111111', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision }) })
  const res = await decide('approve')
  assert.equal(res.status, 200)
  assert.equal(sent[0]?.chatId, 77)
  assert.equal(store.log[0]?.action, 'club_application_approved')
  assert.equal((await decide('approve')).status, 409)
  assert.equal((await decide('maybe')).status, 400)
})

test('обзор: цифры MafBoard и HUB ID, без MafBoard — null', async () => {
  let body = await (await app.request('/panel/overview')).json() as { mafboard: { users: number } | null; hubId: { accounts: number } }
  assert.equal(body.mafboard?.users, 0)
  assert.equal(body.hubId.accounts, 3)
  mafboardOn = false
  body = await (await app.request('/panel/overview')).json() as typeof body
  assert.equal(body.mafboard, null)
})

test('начало суток считается по Москве', () => {
  assert.equal(mskDayStart(new Date('2026-12-15T22:30:00Z')).toISOString(), '2026-12-15T21:00:00.000Z')
  assert.equal(mskDayStart(new Date('2026-12-15T12:00:00Z')).toISOString(), '2026-12-14T21:00:00.000Z')
})
