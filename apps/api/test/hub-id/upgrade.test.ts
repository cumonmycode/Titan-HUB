import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { HubIdLinks, type PersonCandidate } from '../../src/modules/hub-id/links.js'
import { CLUB_ID, OTHER_CLUB_ID, confirmedAccount, createContext } from './helpers.js'

// «Один HUB ID»: человек вошёл по-старому, потом в HUB ID — связываем профиль клуба.

const profile = (clubId: string, externalId: string, place: string): PersonCandidate =>
  ({ kind: 'club_profile', clubId, externalId, place, name: 'Кай', role: 'staff' })

describe('Дозаполнение «Один HUB ID»', () => {
  it('свой профиль связывается, статус показывает, чего не хватает', async () => {
    const ctx = createContext()
    const own = [profile(CLUB_ID, 'p-1', 'TITAN KBR'), profile(OTHER_CLUB_ID, 'p-9', 'Другой клуб')]
    const links = new HubIdLinks(ctx.repo, { find: async () => own }, () => ctx.clock.now)
    const session = await confirmedAccount(ctx)
    const account = (await ctx.repo.accountById(session.account.id))!

    assert.equal(await links.upgradeStatus('club_profile', CLUB_ID, 'p-1', 'mafhub.pro'), null, 'до связывания — не связан')
    assert.equal(await links.linkSignedIn(account, { kind: 'club_profile', clubId: CLUB_ID, externalId: 'p-1' }), 'linked')
    assert.equal(await links.linkSignedIn(account, { kind: 'club_profile', clubId: CLUB_ID, externalId: 'p-1' }), 'already')
    // Сотрудник получил доступ к HUB клуба вместе со склейкой.
    assert.equal(await links.hubAccess(account.id, CLUB_ID), 'staff')

    const status = await links.upgradeStatus('club_profile', CLUB_ID, 'p-1', 'mafhub.pro')
    assert.deepEqual(status, { phone: true, password: true, passkey: false, unlinked: [{ place: 'Другой клуб', name: 'Кай', kind: 'club_profile' }] })
  })

  it('чужой профиль (другой номер и Telegram) не связывается; занятый — тоже', async () => {
    const ctx = createContext()
    const links = new HubIdLinks(ctx.repo, { find: async () => [] }, () => ctx.clock.now)
    const session = await confirmedAccount(ctx)
    const account = (await ctx.repo.accountById(session.account.id))!
    assert.equal(await links.linkSignedIn(account, { kind: 'club_profile', clubId: CLUB_ID, externalId: 'p-x' }), 'not_own')

    const other = await confirmedAccount(ctx, '+7 999 000-00-01', 2002)
    const otherAccount = (await ctx.repo.accountById(other.account.id))!
    const owned = new HubIdLinks(ctx.repo, { find: async () => [profile(CLUB_ID, 'p-2', 'TITAN KBR')] }, () => ctx.clock.now)
    assert.equal(await owned.linkSignedIn(otherAccount, { kind: 'club_profile', clubId: CLUB_ID, externalId: 'p-2' }), 'linked')
    assert.equal(await owned.linkSignedIn(account, { kind: 'club_profile', clubId: CLUB_ID, externalId: 'p-2' }), 'other_account')
  })
})
