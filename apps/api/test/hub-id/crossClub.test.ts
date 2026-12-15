import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { HubIdClubSync, type ClubProfileRow, type ClubProfileSource } from '../../src/modules/hub-id/clubSync.js'
import { HubIdCrossClub, type ClubProfileReader, type SourceProfile } from '../../src/modules/hub-id/crossClub.js'
import { HubIdLinks } from '../../src/modules/hub-id/links.js'
import { HubIdError } from '../../src/modules/hub-id/service.js'
import { CLUB_ID, NOW, OTHER_CLUB_ID, PASSWORD, codeOf, createContext, type TestContext } from './helpers.js'

const login = { contour: 'mafhub' as const, app: 'web' as const, deviceName: 'Тест' }

function row(clubId: string, profileId: string, phone: string | null, extra: Partial<ClubProfileRow> = {}): ClubProfileRow {
  return { clubId, profileId, nickname: `ник-${profileId}`, phone, tgId: null, role: 'client', isResident: false, createdAt: NOW, ...extra }
}

class FakeSource implements ClubProfileSource {
  constructor(public byClub: Map<string, ClubProfileRow[]>) {}
  async clubIds() {
    return [...this.byClub.keys()]
  }
  async profiles(clubId: string) {
    return [...(this.byClub.get(clubId) ?? [])]
  }
  async profile(clubId: string, profileId: string) {
    return (this.byClub.get(clubId) ?? []).find((r) => r.profileId === profileId) ?? null
  }
}

function setup(byClub: Map<string, ClubProfileRow[]>) {
  const ctx = createContext()
  const links = new HubIdLinks(ctx.repo, { find: async () => [] }, () => ctx.clock.now)
  const source = new FakeSource(byClub)
  const sync = new HubIdClubSync(ctx.repo, links, source, () => ctx.clock.now)
  return { ctx, links, source, sync }
}

async function rejects(promise: Promise<unknown>, code: string) {
  await assert.rejects(promise, (error: unknown) => error instanceof HubIdError && error.code === code)
}

async function account(ctx: TestContext, phone: string) {
  const found = await ctx.repo.accountByPhoneKey(phone.replace(/\D/g, '').slice(-10))
  assert.ok(found, `нет HUB ID для ${phone}`)
  return found
}

describe('синхронизация профилей клубов в HUB ID', () => {
  it('один номер в двух клубах — одна незабранная учётка, домашний клуб — первый', async () => {
    const { ctx, sync } = setup(new Map([
      [CLUB_ID, [row(CLUB_ID, 'a1', '8 928 111-22-33'), row(CLUB_ID, 'a2', null), row(CLUB_ID, 'tab', '+79280000000', { role: 'tablet' }), row(CLUB_ID, 'demo', '+7 000 000-00-01')]],
      [OTHER_CLUB_ID, [row(OTHER_CLUB_ID, 'b1', '+7 928 111 22 33')]],
    ]))
    const result = await sync.syncAll()
    assert.deepEqual(result, { accountsCreated: 1, linked: 2, skipped: 3 })
    const acc = await account(ctx, '+79281112233')
    assert.equal(acc.status, 'unclaimed')
    assert.equal(acc.passwordHash, null)
    assert.equal(acc.homeClubId, CLUB_ID)
    assert.equal(acc.displayName, 'ник-a1')
    const links = await ctx.repo.linksFor(acc.id)
    assert.deepEqual(links.map((l) => `${l.clubId}:${l.externalId}`).sort(), [`${CLUB_ID}:a1`, `${OTHER_CLUB_ID}:b1`].sort())
    assert.equal(await ctx.repo.accountByPhoneKey('9280000000'), null, 'устройство клуба — не человек')

    assert.deepEqual(await sync.syncAll(), { accountsCreated: 0, linked: 0, skipped: 5 }, 'повторный запуск ничего не меняет')
  })

  it('сотрудник и президент получают доступ к HUB своего клуба, клиент — нет', async () => {
    const { ctx, sync } = setup(new Map([[CLUB_ID, [
      row(CLUB_ID, 'own', '+79280000001', { role: 'owner' }),
      row(CLUB_ID, 'st', '+79280000002', { role: 'staff' }),
      row(CLUB_ID, 'cl', '+79280000003'),
    ]]]))
    await sync.syncAll()
    const access = async (phone: string) => (await ctx.repo.hubAccessFor((await account(ctx, phone)).id)).map((a) => a.role)
    assert.deepEqual(await access('+79280000001'), ['owner'])
    assert.deepEqual(await access('+79280000002'), ['staff'])
    assert.deepEqual(await access('+79280000003'), [])
  })

  it('дубль номера в одном клубе: привязывается сотрудник, второй профиль не трогаем', async () => {
    const { ctx, sync } = setup(new Map([[CLUB_ID, [
      row(CLUB_ID, 'client', '+79280000005'),
      row(CLUB_ID, 'staff', '+79280000005', { role: 'staff' }),
    ]]]))
    await sync.syncAll()
    const links = await ctx.repo.linksFor((await account(ctx, '+79280000005')).id)
    assert.deepEqual(links.map((l) => l.externalId), ['staff'])
  })

  it('Telegram профиля не совпадает с Telegram HUB ID — не склеиваем', async () => {
    const { ctx, sync } = setup(new Map([[CLUB_ID, [row(CLUB_ID, 'p', '+79281234567', { tgId: '555' })]]]))
    const ticket = await ctx.service.startTelegramLogin(login)
    await ctx.service.botConfirm(codeOf(ticket), { id: 1001 }, '+79281234567')
    const result = await sync.syncAll()
    assert.equal(result.linked, 0)
  })

  it('новый профиль связывается сразу (syncProfile)', async () => {
    const { ctx, source, sync } = setup(new Map([[CLUB_ID, []]]))
    source.byClub.set(CLUB_ID, [row(CLUB_ID, 'new', '+79285550000')])
    assert.equal((await sync.syncProfile(CLUB_ID, 'new')).linked, 1)
    assert.equal((await sync.syncProfile(CLUB_ID, 'missing')).skipped, 1)
    assert.ok(await ctx.repo.linkByTarget('club_profile', CLUB_ID, 'new'))
  })
})

describe('человек забирает HUB ID, заведённый клубом', () => {
  it('по паролю войти нельзя: пароля нет, а заданный до подтверждения номера не действует', async () => {
    const { ctx, sync } = setup(new Map([[CLUB_ID, [row(CLUB_ID, 'p', '+79281234567')]]]))
    await sync.syncAll()
    await rejects(ctx.service.loginWithPassword({ phone: '+79281234567', password: PASSWORD, ...login }), 'invalid_credentials')
    await ctx.service.register({ phone: '+79281234567', password: PASSWORD, displayName: 'Кай', consent: true, ...login })
    await rejects(ctx.service.loginWithPassword({ phone: '+79281234567', password: PASSWORD, ...login }), 'not_confirmed')
  })

  it('вход через Telegram забирает учётку: активна, профиль клуба уже привязан', async () => {
    const { ctx, sync } = setup(new Map([[CLUB_ID, [row(CLUB_ID, 'p', '+79281234567')]]]))
    await sync.syncAll()
    const before = await account(ctx, '+79281234567')
    const ticket = await ctx.service.startTelegramLogin(login)
    const res = await ctx.service.botConfirm(codeOf(ticket), { id: 1001, username: 'kai' }, '89281234567')
    assert.equal(res.created, false)
    assert.equal(res.account.id, before.id)
    const after = await account(ctx, '+79281234567')
    assert.equal(after.status, 'active')
    assert.equal(after.tgId, 1001)
    assert.ok(after.consentAt)
    assert.equal(after.displayName, 'ник-p', 'ник из клуба сохраняется')
  })

  it('регистрация на номер с незабранной учёткой не падает phone_taken и активирует её после бота', async () => {
    const { ctx, sync } = setup(new Map([[CLUB_ID, [row(CLUB_ID, 'p', '+79281234567')]]]))
    await sync.syncAll()
    const ticket = await ctx.service.register({ phone: '+79281234567', password: PASSWORD, displayName: 'Кай', consent: true, ...login })
    await ctx.service.botConfirm(codeOf(ticket), { id: 1001 }, '+79281234567')
    const session = await ctx.service.loginWithPassword({ phone: '+79281234567', password: PASSWORD, ...login })
    assert.ok(session.accessToken)
    assert.equal((await ctx.repo.linksFor(session.account.id)).length, 1)
  })

  it('пароль от чужой неподтверждённой регистрации не переходит хозяину номера', async () => {
    const { ctx, sync } = setup(new Map([[CLUB_ID, [row(CLUB_ID, 'p', '+79281234567')]]]))
    await sync.syncAll()
    await ctx.service.register({ phone: '+79281234567', password: PASSWORD, displayName: 'Чужой', consent: true, ...login })
    const ticket = await ctx.service.startTelegramLogin(login)
    await ctx.service.botConfirm(codeOf(ticket), { id: 1001 }, '+79281234567')
    assert.equal((await account(ctx, '+79281234567')).passwordHash, null)
  })
})

describe('человек из другого клуба', () => {
  const profilesById: Record<string, SourceProfile> = {
    a1: { nickname: 'Шериф', fullName: 'Иван Иванов', birthday: '1990-01-01', photoUrl: 'https://x/p.jpg', tgId: '1001', tgUsername: 'sheriff' },
  }
  const reader: ClubProfileReader = {
    read: async (_clubId, profileId) => profilesById[profileId] ?? null,
    clubName: async (clubId) => (clubId === CLUB_ID ? 'Титан' : 'Другой'),
  }

  it('поиск по номеру показывает только ник, фото и домашний клуб', async () => {
    const { ctx, links, sync } = setup(new Map([[CLUB_ID, [row(CLUB_ID, 'a1', '+79281112233', { nickname: 'Шериф' })]]]))
    await sync.syncAll()
    const cross = new HubIdCrossClub(ctx.repo, links, reader)
    const person = await cross.find('8 (928) 111-22-33', OTHER_CLUB_ID)
    assert.ok(person)
    assert.deepEqual(Object.keys(person).sort(), ['accountId', 'homeClubName', 'localProfileId', 'nickname', 'photoUrl'])
    assert.equal(person.nickname, 'Шериф')
    assert.equal(person.photoUrl, 'https://x/p.jpg')
    assert.equal(person.homeClubName, 'Титан')
    assert.equal(person.localProfileId, null)
    assert.equal(await cross.find('+79990000000', OTHER_CLUB_ID), null)
    assert.equal(await cross.find('мусор', OTHER_CLUB_ID), null)

    const source = await cross.source(await account(ctx, '+79281112233'))
    assert.equal(source?.profile.fullName, 'Иван Иванов')
  })

  it('добавленный в клуб профиль связан с тем же HUB ID', async () => {
    const { ctx, links, sync } = setup(new Map([[CLUB_ID, [row(CLUB_ID, 'a1', '+79281112233')]]]))
    await sync.syncAll()
    const cross = new HubIdCrossClub(ctx.repo, links, reader)
    const acc = await account(ctx, '+79281112233')
    assert.equal(await cross.attach(acc, OTHER_CLUB_ID, 'b9', 'club:staff'), true)
    assert.equal((await cross.find('+79281112233', OTHER_CLUB_ID))?.localProfileId, 'b9')
    assert.equal(await cross.attach(acc, OTHER_CLUB_ID, 'b9', 'club:staff'), false, 'повторно не привязывается')
  })
})
