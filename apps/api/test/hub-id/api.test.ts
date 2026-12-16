import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ADMIN_TOKEN, CLUB_ID, NOW, PASSWORD, PHONE, call, codeOf, confirmedAccount, createApp, createContext } from './helpers.js'

const base = { contour: 'mafhub', app: 'web', deviceName: 'Браузер' }

describe('HUB ID по HTTP: страница и настройка', () => {
  it('страница входа отдаётся по контуру домена и без настроек модуля', async () => {
    const app = createApp(createContext(), false)
    const mafhub = await app.request('/', { headers: { host: 'mafhub.pro' } })
    assert.equal(mafhub.status, 200)
    const html = await mafhub.text()
    assert.match(html, /<title>HUB ID — вход<\/title>/)
    assert.match(html, /"contour":"mafhub"/)
    const maf = await (await app.request('/', { headers: { host: 'api.mafboard.com' } })).text()
    assert.match(maf, /"contour":"mafboard"/)
    assert.match(maf, /"app":"mafboard_web"/)
    const forced = await (await app.request('/?contour=mafboard', { headers: { host: 'mafhub.pro' } })).text()
    assert.match(forced, /"contour":"mafboard"/)
  })

  it('без настроек ручки отвечают 503, а не падают', async () => {
    const res = await call(createApp(createContext(), false), 'GET', '/v1/catalog')
    assert.equal(res.status, 503)
    assert.equal(res.json.error, 'not_configured')
  })

  it('каталог прав открыт и описывает оба контура, функции и устройства', async () => {
    const res = await call(createApp(createContext()), 'GET', '/v1/catalog')
    assert.equal(res.status, 200)
    assert.ok(res.json.contours && res.json.paidFeatures && res.json.deviceTypes, Object.keys(res.json).join(','))
  })
})

describe('HUB ID по HTTP: вход и профиль', () => {
  it('регистрация → бот → ожидание → профиль → выход', async () => {
    const ctx = createContext()
    const app = createApp(ctx)
    const reg = await call(app, 'POST', '/v1/register', { body: { ...base, phone: PHONE, password: PASSWORD, displayName: 'Кай', consent: true } })
    assert.equal(reg.status, 201)
    assert.equal(reg.json.pollSecret.length > 20, true)

    const wait = await call(app, 'POST', '/v1/tickets/poll', { body: { ticketId: reg.json.ticketId, secret: reg.json.pollSecret } })
    assert.deepEqual(wait.json, { status: 'pending' })
    await ctx.service.botConfirm(codeOf(reg.json as never), { id: 1001, username: 'kai' }, PHONE)
    const done = await call(app, 'POST', '/v1/tickets/poll', { body: { ticketId: reg.json.ticketId, secret: reg.json.pollSecret } })
    assert.equal(done.json.status, 'confirmed')
    const token = done.json.session.accessToken as string

    const me = await call(app, 'GET', '/v1/me', { token })
    assert.equal(me.status, 200)
    assert.equal(me.json.account.phone, '+79281234567')
    assert.equal(me.json.account.telegram.username, 'kai')
    assert.deepEqual(me.json.passkeys, [])

    const sessions = await call(app, 'GET', '/v1/me/sessions', { token })
    assert.equal(sessions.json.sessions.length, 1)
    assert.equal(sessions.json.sessions[0].current, true)
    assert.equal('refreshHash' in sessions.json.sessions[0], false)

    assert.equal((await call(app, 'POST', '/v1/me/logout', { token, body: {} })).status, 200)
    const after = await call(app, 'GET', '/v1/me', { token })
    assert.equal(after.status, 401)
    assert.equal(after.json.error, 'session_expired')
  })

  it('вход по паролю, refresh и понятные ошибки', async () => {
    const ctx = createContext()
    const app = createApp(ctx)
    await confirmedAccount(ctx)
    const bad = await call(app, 'POST', '/v1/login', { body: { ...base, phone: PHONE, password: 'wrong-password' } })
    assert.equal(bad.status, 401)
    assert.equal(bad.json.error, 'invalid_credentials')
    assert.equal(typeof bad.json.message, 'string')

    const ok = await call(app, 'POST', '/v1/login', { body: { ...base, phone: '8 928 123 45 67', password: PASSWORD } })
    assert.equal(ok.status, 200)
    const refreshed = await call(app, 'POST', '/v1/refresh', { body: { refreshToken: ok.json.refreshToken } })
    assert.equal(refreshed.status, 200)
    assert.notEqual(refreshed.json.refreshToken, ok.json.refreshToken)
    const reused = await call(app, 'POST', '/v1/refresh', { body: { refreshToken: ok.json.refreshToken } })
    assert.equal(reused.status, 401)
  })

  it('кривые данные — 400 invalid_request; приложение не из своего контура — отказ', async () => {
    const app = createApp(createContext())
    const res = await call(app, 'POST', '/v1/login', { body: { phone: PHONE } })
    assert.equal(res.status, 400)
    assert.equal(res.json.error, 'invalid_request')
    const wrongApp = await call(app, 'POST', '/v1/telegram/start', { body: { contour: 'mafhub', app: 'studio', deviceName: '' } })
    assert.equal(wrongApp.status, 400)
    assert.equal(wrongApp.json.error, 'app_contour_mismatch')
    const unknownApp = await call(app, 'POST', '/v1/telegram/start', { body: { contour: 'mafhub', app: 'nope', deviceName: '' } })
    assert.equal(unknownApp.status, 400)
  })

  it('без токена /v1/me — 401; мусорный токен — 401', async () => {
    const app = createApp(createContext())
    assert.equal((await call(app, 'GET', '/v1/me')).status, 401)
    assert.equal((await call(app, 'GET', '/v1/me', { token: 'garbage.token.here' })).status, 401)
  })

  it('лимит попыток входа — 429', async () => {
    const ctx = createContext()
    ctx.limiter.blocked.add('hid:login:phone:')
    const res = await call(createApp(ctx), 'POST', '/v1/login', { body: { ...base, phone: PHONE, password: PASSWORD } })
    assert.equal(res.status, 429)
    assert.equal(res.json.error, 'rate_limited')
  })

  it('проверка прав через /v1/me/check', async () => {
    const ctx = createContext()
    const app = createApp(ctx)
    const session = await confirmedAccount(ctx)
    const res = await call(app, 'POST', '/v1/me/check', { token: session.accessToken, body: { permission: 'mafboard:academy' } })
    assert.deepEqual(res.json, { ok: false, reason: 'not_purchased' })
  })
})

describe('HUB ID по HTTP: ключ доступа', () => {
  it('добавление ключа и вход по нему; один ключ входит в оба контура, старый ключ mafboard.com — нет', async () => {
    const ctx = createContext()
    const app = createApp(ctx)
    const session = await confirmedAccount(ctx)
    const token = session.accessToken

    const options = await call(app, 'POST', '/v1/me/passkeys/options', { token, body: {} })
    assert.equal(options.status, 200)
    assert.equal(options.json.rp.id, 'mafhub.pro')
    const added = await call(app, 'POST', '/v1/me/passkeys', { token, body: { response: { id: 'cred-1' }, name: 'iPhone' } })
    assert.equal(added.status, 201)

    const start = await call(app, 'POST', '/v1/passkeys/login/options', { body: { contour: 'mafhub' } })
    assert.equal(start.json.options.rpId, 'mafhub.pro')
    const signed = await call(app, 'POST', '/v1/passkeys/login/verify', { body: { ...base, challengeId: start.json.challengeId, response: { id: 'cred-1' } } })
    assert.equal(signed.status, 200)
    assert.equal(signed.json.account.id, session.account.id)
    assert.equal([...ctx.repo.passkeys.values()][0]?.counter, 7)

    const reuse = await call(app, 'POST', '/v1/passkeys/login/verify', { body: { ...base, challengeId: start.json.challengeId, response: { id: 'cred-1' } } })
    assert.equal(reuse.json.error, 'ticket_expired')

    // Тот же ключ (домен mafhub.pro) входит и в MafBoard — связанный домен.
    const maf = await call(app, 'POST', '/v1/passkeys/login/options', { body: { contour: 'mafboard' } })
    assert.equal(maf.json.options.rpId, 'mafhub.pro')
    const cross = await call(app, 'POST', '/v1/passkeys/login/verify', {
      body: { contour: 'mafboard', app: 'mafboard', deviceName: '', challengeId: maf.json.challengeId, response: { id: 'cred-1' } },
    })
    assert.equal(cross.status, 200)
    assert.equal(cross.json.account.id, session.account.id)

    // Ключ, созданный до общего ключа на mafboard.com, входить не даёт и помечен устаревшим.
    await ctx.repo.addPasskey({
      accountId: session.account.id, contour: 'mafboard', rpId: 'mafboard.com', credentialId: 'old-mb', publicKey: 'x',
      counter: 0, transports: [], name: 'Старый ключ', createdAt: new Date(),
    })
    const again = await call(app, 'POST', '/v1/passkeys/login/options', { body: { contour: 'mafboard' } })
    const old = await call(app, 'POST', '/v1/passkeys/login/verify', {
      body: { contour: 'mafboard', app: 'mafboard', deviceName: '', challengeId: again.json.challengeId, response: { id: 'old-mb' } },
    })
    assert.equal(old.status, 401)
    assert.equal(old.json.error, 'passkey_outdated')

    const me = await call(app, 'GET', '/v1/me', { token })
    assert.equal(me.json.hasPasskey, true)
    assert.deepEqual(me.json.passkeys.map((p: { outdated: boolean }) => p.outdated), [false, true])
    const removed = await call(app, 'DELETE', `/v1/me/passkeys/${me.json.passkeys[0].id}`, { token })
    assert.equal(removed.status, 200)
  })
})

describe('HUB ID по HTTP: ключ панели владельца', () => {
  it('ключ панели (mafhub.pro) входит в HUB ID и при первом входе переносится в него', async () => {
    const ctx = createContext()
    const app = createApp(ctx)
    const session = await confirmedAccount(ctx)
    await ctx.repo.bindPlatformOwner(session.account.id, 'sa-1', new Date())
    ctx.repo.ownerPanelKeys.push({ superadminId: 'sa-1', credentialId: 'panel-key', publicKey: 'x', counter: 0, transports: ['internal'] })

    const start = await call(app, 'POST', '/v1/passkeys/login/options', { body: { contour: 'mafboard' } })
    const signed = await call(app, 'POST', '/v1/passkeys/login/verify', {
      body: { contour: 'mafboard', app: 'mafboard', deviceName: '', challengeId: start.json.challengeId, response: { id: 'panel-key' } },
    })
    assert.equal(signed.status, 200)
    assert.equal(signed.json.account.id, session.account.id)
    const adopted = [...ctx.repo.passkeys.values()]
    assert.equal(adopted.length, 1)
    assert.equal(adopted[0]?.credentialId, 'panel-key')
    assert.equal(adopted[0]?.rpId, 'mafhub.pro')
    assert.equal(adopted[0]?.counter, 7)

    // Второй вход тем же ключом — уже как ключ HUB ID, без второй копии.
    const again = await call(app, 'POST', '/v1/passkeys/login/options', { body: { contour: 'mafhub' } })
    const second = await call(app, 'POST', '/v1/passkeys/login/verify', { body: { ...base, challengeId: again.json.challengeId, response: { id: 'panel-key' } } })
    assert.equal(second.status, 200)
    assert.equal(ctx.repo.passkeys.size, 1)
  })

  it('чужой ключ без привязки владельца — понятная ошибка, ничего не переносится', async () => {
    const ctx = createContext()
    const app = createApp(ctx)
    ctx.repo.ownerPanelKeys.push({ superadminId: 'sa-unbound', credentialId: 'panel-key', publicKey: 'x', counter: 0, transports: [] })
    const start = await call(app, 'POST', '/v1/passkeys/login/options', { body: { contour: 'mafboard' } })
    const res = await call(app, 'POST', '/v1/passkeys/login/verify', {
      body: { contour: 'mafboard', app: 'mafboard', deviceName: '', challengeId: start.json.challengeId, response: { id: 'panel-key' } },
    })
    assert.equal(res.status, 401)
    assert.match(res.json.message ?? res.json.error_description ?? JSON.stringify(res.json), /не от HUB ID/)
    assert.equal(ctx.repo.passkeys.size, 0)
  })
})

describe('HUB ID по HTTP: панель владельца', () => {
  it('без токена владельца — 401', async () => {
    const res = await call(createApp(createContext()), 'GET', '/v1/admin/accounts')
    assert.equal(res.status, 401)
  })

  it('поиск, карточка, выдача и отзыв раздела, доступ к HUB, блокировка', async () => {
    const ctx = createContext()
    const app = createApp(ctx)
    const session = await confirmedAccount(ctx)
    const id = session.account.id
    const admin = { headers: { authorization: `Bearer ${ADMIN_TOKEN}` } }
    ctx.repo.clubs.set(CLUB_ID, { id: CLUB_ID, status: 'active', subscription: { status: 'active', paidUntil: new Date(NOW.getTime() + 86_400_000) }, modules: {} })

    const found = await call(app, 'GET', '/v1/admin/accounts?q=4567', admin)
    assert.equal(found.json.accounts.length, 1)

    const grant = await call(app, 'POST', `/v1/admin/accounts/${id}/entitlements`, {
      ...admin,
      body: { product: 'mafboard', feature: 'party_games', kind: 'subscription', endsAt: '2027-01-14T00:00:00.000Z', paymentMethod: 'cash', amount: 500 },
    })
    assert.equal(grant.status, 201)
    assert.equal(grant.json.grantedBy, 'sa:test')
    const bad = await call(app, 'POST', `/v1/admin/accounts/${id}/entitlements`, {
      ...admin,
      body: { product: 'mafboard', feature: 'party_games', kind: 'subscription', paymentMethod: 'card' },
    })
    assert.equal(bad.status, 400)

    const hub = await call(app, 'POST', `/v1/admin/accounts/${id}/hub-access`, { ...admin, body: { clubId: CLUB_ID, role: 'owner' } })
    assert.equal(hub.status, 201)

    const card = await call(app, 'GET', `/v1/admin/accounts/${id}`, admin)
    assert.deepEqual(card.json.features, ['mafboard:party_games'])
    assert.equal(card.json.hubAccess.length, 1)

    assert.equal((await call(app, 'DELETE', `/v1/admin/entitlements/${grant.json.id}`, admin)).status, 200)
    assert.equal((await call(app, 'DELETE', `/v1/admin/accounts/${id}/hub-access/${CLUB_ID}`, admin)).status, 200)

    const blocked = await call(app, 'POST', `/v1/admin/accounts/${id}/block`, { ...admin, body: { blocked: true } })
    assert.equal(blocked.status, 200)
    const me = await call(app, 'GET', '/v1/me', { token: session.accessToken })
    assert.equal(me.status, 401, 'блокировка сразу отзывает все сессии')
    const again = await call(app, 'POST', '/v1/login', { body: { ...base, phone: PHONE, password: PASSWORD } })
    assert.equal(again.status, 403)
    assert.equal(again.json.error, 'blocked')
  })
})
