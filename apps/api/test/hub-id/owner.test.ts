import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { HubIdOwners } from '../../src/modules/hub-id/owner.js'
import { HubIdError } from '../../src/modules/hub-id/service.js'
import { confirmedAccount, createContext } from './helpers.js'

// Вход владельца платформы в панель по HUB ID и выключение старого входа суперадмина.

const SA_ID = '33333333-3333-4333-8333-333333333333'

async function rejects(promise: Promise<unknown>, code: string) {
  await assert.rejects(promise, (error: unknown) => error instanceof HubIdError && error.code === code)
}

describe('владелец платформы', () => {
  it('до привязки HUB ID не пускает, старый вход работает; после привязки и входа — старый вход выключен', async () => {
    const ctx = createContext()
    const owners = new HubIdOwners(ctx.repo, ctx.service, () => ctx.clock.now)
    const session = await confirmedAccount(ctx)

    assert.deepEqual(await owners.status(), { ownerBound: false, legacyEnabled: true })
    await rejects(owners.login(session.accessToken), 'not_owner')

    const bound = await owners.bind(session.accessToken, SA_ID)
    assert.equal(bound.superadminId, SA_ID)
    assert.deepEqual(await owners.status(), { ownerBound: true, legacyEnabled: false })

    const again = await owners.login(session.accessToken)
    assert.equal(again.accountId, session.account.id)
  })

  it('чужой HUB ID не владелец; токен контура MafBoard и отозванная сессия не подходят', async () => {
    const ctx = createContext()
    const owners = new HubIdOwners(ctx.repo, ctx.service, () => ctx.clock.now)
    const owner = await confirmedAccount(ctx)
    await owners.bind(owner.accessToken, SA_ID)

    const stranger = await confirmedAccount(ctx, '+79005550000', 2002)
    await rejects(owners.login(stranger.accessToken), 'not_owner')

    const mafboard = await ctx.service.loginWithPassword({ phone: owner.account.phone, password: 'correct-horse-1', contour: 'mafboard', app: 'mafboard', deviceName: 'iPhone' })
    await rejects(owners.login(mafboard.accessToken), 'session_expired')

    await ctx.service.logout(owner.account.id, owner.sessionId)
    await rejects(owners.login(owner.accessToken), 'session_expired')
  })
})
