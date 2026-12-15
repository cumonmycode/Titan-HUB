import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { HubIdError } from '../../src/modules/hub-id/service.js'
import { verifyAccessToken } from '../../src/modules/hub-id/tokens.js'
import { CLUB_ID, NOW, PASSWORD, PHONE, codeOf, config, confirmedAccount, createContext } from './helpers.js'

const login = { contour: 'mafhub' as const, app: 'web' as const, deviceName: 'Тест' }

async function rejects(promise: Promise<unknown>, code: string) {
  await assert.rejects(promise, (error: unknown) => error instanceof HubIdError && error.code === code)
}

describe('регистрация и подтверждение в боте', () => {
  it('до подтверждения войти нельзя; после — аккаунт активен, сессия выдаётся один раз', async () => {
    const ctx = createContext()
    const ticket = await ctx.service.register({ phone: PHONE, password: PASSWORD, displayName: ' Кай ', consent: true, ...login })
    assert.match(ticket.botUrl, /^https:\/\/t\.me\/tigran_ai_bot\?start=hid_[A-Za-z0-9_-]{24}$/)
    await rejects(ctx.service.loginWithPassword({ phone: PHONE, password: PASSWORD, ...login }), 'not_confirmed')
    assert.deepEqual(await ctx.service.poll(ticket.ticketId, ticket.pollSecret), { status: 'pending' })

    assert.deepEqual(await ctx.service.botTicket(codeOf(ticket)), { kind: 'register', contour: 'mafhub', needsContact: true })
    const confirmed = await ctx.service.botConfirm(codeOf(ticket), { id: 1001, username: 'kai' }, '89281234567')
    assert.equal(confirmed.account.telegram.linked, true)

    const first = await ctx.service.poll(ticket.ticketId, ticket.pollSecret)
    assert.equal(first.status, 'confirmed')
    assert.ok(first.status === 'confirmed' && first.kind !== 'reset' && first.session.accessToken)
    assert.deepEqual(await ctx.service.poll(ticket.ticketId, ticket.pollSecret), { status: 'claimed' })

    const session = await ctx.service.loginWithPassword({ phone: '+79281234567', password: PASSWORD, ...login })
    assert.equal(session.account.displayName, 'Кай')
    assert.equal(session.account.phone, '+79281234567')
    const claims = await verifyAccessToken(session.accessToken, config)
    assert.equal(claims?.contour, 'mafhub')
    assert.equal(claims?.sessionId, session.sessionId)
  })

  it('в боте поделились чужим номером — phone_mismatch; чужой секрет ожидания не подходит', async () => {
    const ctx = createContext()
    const ticket = await ctx.service.register({ phone: PHONE, password: PASSWORD, displayName: 'Кай', consent: true, ...login })
    await rejects(ctx.service.botConfirm(codeOf(ticket), { id: 1001 }, '+79990000000'), 'phone_mismatch')
    await rejects(ctx.service.poll(ticket.ticketId, 'x'.repeat(43)), 'ticket_not_found')
  })

  it('проверки ввода: согласие, длина пароля, номер; занятый номер — phone_taken', async () => {
    const ctx = createContext()
    await rejects(ctx.service.register({ phone: PHONE, password: PASSWORD, displayName: 'Кай', consent: false, ...login }), 'consent_required')
    await rejects(ctx.service.register({ phone: PHONE, password: 'short', displayName: 'Кай', consent: true, ...login }), 'weak_password')
    await rejects(ctx.service.register({ phone: '12', password: PASSWORD, displayName: 'Кай', consent: true, ...login }), 'invalid_phone')
    await confirmedAccount(ctx)
    await rejects(ctx.service.register({ phone: PHONE, password: PASSWORD, displayName: 'Другой', consent: true, ...login }), 'phone_taken')
  })

  it('приложение должно быть из своего контура', async () => {
    const ctx = createContext()
    await rejects(ctx.service.startTelegramLogin({ contour: 'mafhub', app: 'mafboard', deviceName: 'x' }), 'app_contour_mismatch')
  })

  it('билет живёт 15 минут', async () => {
    const ctx = createContext()
    const ticket = await ctx.service.register({ phone: PHONE, password: PASSWORD, displayName: 'Кай', consent: true, ...login })
    ctx.clock.now = new Date(NOW.getTime() + 16 * 60_000)
    assert.deepEqual(await ctx.service.poll(ticket.ticketId, ticket.pollSecret), { status: 'expired' })
    await rejects(ctx.service.botConfirm(codeOf(ticket), { id: 1001 }, PHONE), 'ticket_expired')
  })
})

describe('вход по паролю', () => {
  it('неверный пароль и несуществующий номер отвечают одинаково; неудача пишется в журнал', async () => {
    const ctx = createContext()
    const { account } = await confirmedAccount(ctx)
    await rejects(ctx.service.loginWithPassword({ phone: PHONE, password: 'wrong-password', ...login }), 'invalid_credentials')
    await rejects(ctx.service.loginWithPassword({ phone: '+79990000000', password: PASSWORD, ...login }), 'invalid_credentials')
    assert.ok(ctx.repo.auditLog.some((e) => e.accountId === account.id && e.action === 'login_failed'))
  })

  it('заблокированный владельцем не входит, а его сессии отозваны', async () => {
    const ctx = createContext()
    const session = await confirmedAccount(ctx)
    await ctx.service.adminSetBlocked('sa:1', session.account.id, true)
    await rejects(ctx.service.loginWithPassword({ phone: PHONE, password: PASSWORD, ...login }), 'blocked')
    await rejects(ctx.service.liveSession(session.sessionId, session.account.id), 'session_expired')
    const unblocked = await ctx.service.adminSetBlocked('sa:1', session.account.id, false)
    assert.equal(ctx.repo.accounts.get(unblocked.id)?.status, 'active')
  })
})

describe('вход через Telegram', () => {
  it('новый человек — аккаунт без пароля, просит дозаполнить профиль', async () => {
    const ctx = createContext()
    const ticket = await ctx.service.startTelegramLogin(login)
    const res = await ctx.service.botConfirm(codeOf(ticket), { id: 2002, username: 'new', firstName: 'Новый' }, '+7 900 111-22-33')
    assert.equal(res.created, true)
    const poll = await ctx.service.poll(ticket.ticketId, ticket.pollSecret)
    assert.ok(poll.status === 'confirmed' && poll.kind === 'telegram')
    assert.equal(poll.session.account.hasPassword, false)
    assert.equal(poll.session.account.needsProfile, true)
    assert.equal(poll.session.account.displayName, 'Новый')
  })

  it('тот же Telegram — тот же аккаунт', async () => {
    const ctx = createContext()
    const existing = await confirmedAccount(ctx)
    const again = await ctx.service.startTelegramLogin(login)
    const res = await ctx.service.botConfirm(codeOf(again), { id: 1001 }, PHONE)
    assert.equal(res.account.id, existing.account.id)
    assert.equal(res.created, false)
  })

  it('чужая неподтверждённая регистрация на этот номер не передаёт свой пароль хозяину номера', async () => {
    const ctx = createContext()
    await ctx.service.register({ phone: PHONE, password: 'attacker-pass', displayName: 'Чужой', consent: true, ...login })
    const ticket = await ctx.service.startTelegramLogin(login)
    const res = await ctx.service.botConfirm(codeOf(ticket), { id: 3003, firstName: 'Хозяин' }, PHONE)
    assert.equal(res.account.hasPassword, false)
    assert.equal(res.account.displayName, 'Хозяин')
    await rejects(ctx.service.loginWithPassword({ phone: PHONE, password: 'attacker-pass', ...login }), 'invalid_credentials')
  })

  it('номер уже привязан к другому Telegram — telegram_taken', async () => {
    const ctx = createContext()
    await confirmedAccount(ctx)
    const ticket = await ctx.service.startTelegramLogin(login)
    await rejects(ctx.service.botConfirm(codeOf(ticket), { id: 9999 }, PHONE), 'telegram_taken')
  })

  it('«Это не я» в боте — страница видит отказ', async () => {
    const ctx = createContext()
    const ticket = await ctx.service.startTelegramLogin(login)
    await ctx.service.botReject(codeOf(ticket), { id: 1 })
    assert.deepEqual(await ctx.service.poll(ticket.ticketId, ticket.pollSecret), { status: 'rejected' })
  })
})

describe('сброс пароля через бот', () => {
  it('подтвердить может только привязанный Telegram; после сброса старые входы отозваны', async () => {
    const ctx = createContext()
    const old = await confirmedAccount(ctx)
    const ticket = await ctx.service.startPasswordReset({ phone: PHONE, ...login })
    assert.deepEqual(await ctx.service.botTicket(codeOf(ticket)), { kind: 'reset', contour: 'mafhub', needsContact: false })
    await rejects(ctx.service.botConfirm(codeOf(ticket), { id: 4242 }, null), 'not_linked')
    await rejects(ctx.service.finishPasswordReset(ticket.ticketId, ticket.pollSecret, 'new-password-1'), 'not_confirmed')

    await ctx.service.botConfirm(codeOf(ticket), { id: 1001 }, null)
    assert.deepEqual(await ctx.service.poll(ticket.ticketId, ticket.pollSecret), { status: 'confirmed', kind: 'reset' })
    const fresh = await ctx.service.finishPasswordReset(ticket.ticketId, ticket.pollSecret, 'new-password-1')
    assert.ok(fresh.accessToken)
    await rejects(ctx.service.liveSession(old.sessionId, old.account.id), 'session_expired')
    await rejects(ctx.service.loginWithPassword({ phone: PHONE, password: PASSWORD, ...login }), 'invalid_credentials')
    await ctx.service.loginWithPassword({ phone: PHONE, password: 'new-password-1', ...login })
    await rejects(ctx.service.finishPasswordReset(ticket.ticketId, ticket.pollSecret, 'another-pass-2'), 'ticket_used')
  })

  it('на неизвестный номер ответ такой же, но подтвердить нечего', async () => {
    const ctx = createContext()
    const ticket = await ctx.service.startPasswordReset({ phone: '+79990000000', ...login })
    assert.ok(ticket.ticketId && ticket.botUrl)
    await rejects(ctx.service.botConfirm(codeOf(ticket), { id: 1 }, null), 'not_linked')
  })
})

describe('сессии', () => {
  it('refresh меняет токен; старый refresh больше не работает; выход отзывает сессию', async () => {
    const ctx = createContext()
    const session = await confirmedAccount(ctx)
    const next = await ctx.service.refresh(session.refreshToken)
    assert.notEqual(next.refreshToken, session.refreshToken)
    assert.equal(next.sessionId, session.sessionId)
    await rejects(ctx.service.refresh(session.refreshToken), 'session_expired')
    await ctx.service.logout(session.account.id, session.sessionId)
    await rejects(ctx.service.refresh(next.refreshToken), 'session_expired')
  })

  it('чужую сессию отозвать нельзя', async () => {
    const ctx = createContext()
    const a = await confirmedAccount(ctx)
    const b = await confirmedAccount(ctx, '+79001112233', 2002)
    await rejects(ctx.service.revokeOwnSession(b.account.id, a.sessionId), 'not_found')
  })
})

describe('профиль', () => {
  it('первый пароль ставится без старого, смена — только со старым', async () => {
    const ctx = createContext()
    const ticket = await ctx.service.startTelegramLogin(login)
    await ctx.service.botConfirm(codeOf(ticket), { id: 5005 }, '+79005556677')
    const account = [...ctx.repo.accounts.values()][0]!
    const withPassword = await ctx.service.updateProfile(account, { displayName: 'Ира', password: 'first-pass-1' })
    assert.equal(withPassword.hasPassword, true)
    assert.equal(withPassword.needsProfile, false)
    const updated = ctx.repo.accounts.get(account.id)!
    await rejects(ctx.service.updateProfile(updated, { password: 'second-pass-2' }), 'wrong_password')
    await rejects(ctx.service.updateProfile(updated, { password: 'second-pass-2', currentPassword: 'nope-nope' }), 'wrong_password')
    await ctx.service.updateProfile(updated, { password: 'second-pass-2', currentPassword: 'first-pass-1' })
  })
})

describe('панель владельца и проверка прав', () => {
  it('выдача доступа к HUB, платного раздела и проверка через check', async () => {
    const ctx = createContext()
    const { account } = await confirmedAccount(ctx)
    const stored = ctx.repo.accounts.get(account.id)!
    ctx.repo.clubs.set(CLUB_ID, { id: CLUB_ID, status: 'active', subscription: { status: 'active', paidUntil: new Date(NOW.getTime() + 86_400_000 * 30) }, modules: {} })

    assert.deepEqual(await ctx.service.check(stored, 'hub', CLUB_ID), { ok: false, reason: 'no_hub_access' })
    await ctx.service.adminGrantHubAccess('sa:1', account.id, CLUB_ID, 'staff')
    assert.deepEqual(await ctx.service.check(stored, 'hub', CLUB_ID), { ok: true })
    assert.deepEqual(await ctx.service.check(stored, 'hub.perm:salary', CLUB_ID), { ok: false, reason: 'no_permission' })
    ctx.staffPermissions.set(`${CLUB_ID}:${account.id}`, { salary: true })
    assert.deepEqual(await ctx.service.check(stored, 'hub.perm:salary', CLUB_ID), { ok: true })

    await rejects(ctx.service.adminGrantHubAccess('sa:1', account.id, '33333333-3333-4333-8333-333333333333', 'owner'), 'not_found')
    await rejects(
      ctx.service.adminGrantEntitlement('sa:1', { accountId: account.id, product: 'mafboard', feature: 'party_games', kind: 'subscription', endsAt: null, paymentMethod: 'cash', amount: 500, note: null }),
      'invalid_entitlement',
    )
    await rejects(
      ctx.service.adminGrantEntitlement('sa:1', { accountId: account.id, product: 'mafboard', feature: 'nope', kind: 'lifetime', endsAt: null, paymentMethod: 'cash', amount: null, note: null }),
      'invalid_entitlement',
    )
    const grant = await ctx.service.adminGrantEntitlement('sa:1', {
      accountId: account.id, product: 'mafboard', feature: 'academy', kind: 'lifetime', endsAt: null, paymentMethod: 'invoice', amount: 3000, note: 'счёт №12',
    })
    assert.deepEqual(await ctx.service.check(stored, 'mafboard:academy', null), { ok: true })
    assert.deepEqual((await ctx.service.me(stored, 'mafboard')).features, ['mafboard:academy'])
    assert.deepEqual((await ctx.service.me(stored, 'mafhub')).hubClubs, [{ clubId: CLUB_ID, role: 'staff' }])

    await ctx.service.adminRevokeEntitlement('sa:1', grant.id)
    assert.deepEqual(await ctx.service.check(stored, 'mafboard:academy', null), { ok: false, reason: 'not_purchased' })
    await rejects(ctx.service.adminRevokeEntitlement('sa:1', grant.id), 'not_found')

    await ctx.service.adminRevokeHubAccess('sa:1', account.id, CLUB_ID)
    assert.deepEqual(await ctx.service.check(stored, 'hub', CLUB_ID), { ok: false, reason: 'no_hub_access' })

    const card = await ctx.service.adminAccount(account.id)
    const actions = card.audit.map((e) => e.action)
    for (const action of ['hub_access_granted', 'entitlement_granted', 'entitlement_revoked', 'hub_access_revoked']) assert.ok(actions.includes(action), action)
  })

  it('пароль от владельца отзывает все входы', async () => {
    const ctx = createContext()
    const session = await confirmedAccount(ctx)
    await ctx.service.adminSetPassword('sa:1', session.account.id, 'owner-set-pass')
    await rejects(ctx.service.liveSession(session.sessionId, session.account.id), 'session_expired')
    await ctx.service.loginWithPassword({ phone: PHONE, password: 'owner-set-pass', ...login })
  })

  it('поиск по номеру, имени и @username', async () => {
    const ctx = createContext()
    await confirmedAccount(ctx)
    assert.equal((await ctx.service.adminSearch('4567')).length, 1)
    assert.equal((await ctx.service.adminSearch('кай')).length, 1)
    assert.equal((await ctx.service.adminSearch('@kai')).length, 1)
    assert.equal((await ctx.service.adminSearch('никто')).length, 0)
  })
})
