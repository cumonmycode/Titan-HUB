import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ReplyMarkup } from '../../src/lib/tgBot.js'
import {
  HUB_ID_NO,
  onHubIdCallback,
  onHubIdContact,
  onHubIdStart,
  onHubIdText,
  type HubIdBotDeps,
} from '../../src/modules/hub-id/bot.js'
import type { Contour } from '../../src/modules/hub-id/catalog.js'
import { HubIdLinks, type PersonCandidate } from '../../src/modules/hub-id/links.js'
import { CLUB_ID, PASSWORD, PHONE, codeOf, createContext, type TestContext } from './helpers.js'

// Сценарий бота HUB ID (Tai и MafBoard): ссылка hid_, номер кнопкой, кнопки, склейка профилей.

interface Sent {
  chatId: number
  text: string
  markup?: ReplyMarkup
}

function bot(ctx: TestContext, candidates: PersonCandidate[] = [], contour: Contour = 'mafhub') {
  const sent: Sent[] = []
  const links = new HubIdLinks(ctx.repo, { find: async () => candidates }, () => ctx.clock.now)
  const deps: HubIdBotDeps = {
    service: ctx.service,
    links,
    contour,
    port: {
      async send(chatId, text, markup) {
        sent.push({ chatId, text, markup })
      },
      async answer() {},
    },
  }
  const last = () => sent[sent.length - 1]!
  return { deps, sent, last }
}

const kai = { id: 1001, username: 'kai', first_name: 'Кай' }
const web = { contour: 'mafhub' as const, app: 'web' as const, deviceName: 'Mac' }

/** Кнопки inline-клавиатуры сообщения. */
function buttons(markup: ReplyMarkup | undefined): { text: string; callback_data?: string }[] {
  return markup && 'inline_keyboard' in markup ? (markup.inline_keyboard.flat() as { text: string; callback_data?: string }[]) : []
}

async function register(ctx: TestContext) {
  return ctx.service.register({ phone: PHONE, password: PASSWORD, displayName: 'Кай', consent: true, ...web })
}

describe('бот HUB ID: регистрация', () => {
  it('ссылка → кнопка номера → свой контакт подтверждает регистрацию', async () => {
    const ctx = createContext()
    const { deps, last } = bot(ctx)
    const ticket = await register(ctx)

    assert.equal(await onHubIdStart(deps, kai, `hid_${codeOf(ticket)}`), true)
    assert.match(last().text, /Регистрация в HUB ID/)
    assert.ok(last().markup && 'keyboard' in last().markup!)

    assert.equal(await onHubIdContact(deps, kai, { phone_number: '79281234567', user_id: kai.id }), true)
    assert.match(last().text, /регистрация в HUB ID завершена/)
    const poll = await ctx.service.poll(ticket.ticketId, ticket.pollSecret)
    assert.equal(poll.status, 'confirmed')
  })

  it('чужой контакт не подтверждает, а ссылку, открытую другим Telegram, второй не использует', async () => {
    const ctx = createContext()
    const { deps, last } = bot(ctx)
    const ticket = await register(ctx)
    await onHubIdStart(deps, kai, `hid_${codeOf(ticket)}`)

    assert.equal(await onHubIdContact(deps, kai, { phone_number: '79281234567', user_id: 777 }), true)
    assert.match(last().text, /собственный номер/)

    await onHubIdStart(deps, { id: 2002 }, `hid_${codeOf(ticket)}`)
    assert.match(last().text, /другом Telegram/)
    assert.equal(await onHubIdContact(deps, { id: 2002 }, { phone_number: '79281234567', user_id: 2002 }), false)
    assert.deepEqual(await ctx.service.poll(ticket.ticketId, ticket.pollSecret), { status: 'pending' })
  })

  it('«Это не я» отменяет билет', async () => {
    const ctx = createContext()
    const { deps, last } = bot(ctx)
    const ticket = await register(ctx)
    await onHubIdStart(deps, kai, `hid_${codeOf(ticket)}`)
    assert.equal(await onHubIdText(deps, kai, HUB_ID_NO), true)
    assert.match(last().text, /Отменено/)
    assert.deepEqual(await ctx.service.poll(ticket.ticketId, ticket.pollSecret), { status: 'rejected' })
  })

  it('бот другого контура билет не видит; чужие ссылки и тексты пропускает', async () => {
    const ctx = createContext()
    const { deps, last } = bot(ctx, [], 'mafboard')
    const ticket = await register(ctx)
    assert.equal(await onHubIdStart(deps, kai, `hid_${codeOf(ticket)}`), true)
    assert.match(last().text, /не найдена/)
    assert.equal(await onHubIdStart(deps, kai, 'login_abc'), false)
    assert.equal(await onHubIdText(deps, kai, 'привет'), false)
    assert.equal(await onHubIdContact(deps, kai, { phone_number: '79281234567', user_id: kai.id }), false)
  })
})

describe('бот HUB ID: вход через Telegram и сброс пароля', () => {
  it('привязанный Telegram входит кнопкой без номера', async () => {
    const ctx = createContext()
    const { deps, last } = bot(ctx)
    const reg = await register(ctx)
    await onHubIdStart(deps, kai, `hid_${codeOf(reg)}`)
    await onHubIdContact(deps, kai, { phone_number: PHONE, user_id: kai.id })

    const login = await ctx.service.startTelegramLogin(web)
    await onHubIdStart(deps, kai, `hid_${codeOf(login)}`)
    const ok = buttons(last().markup).find((b) => b.text.includes('Войти'))
    assert.ok(ok?.callback_data)
    assert.equal(await onHubIdCallback(deps, { id: 'cb', from: kai, data: ok.callback_data }), true)
    assert.match(last().text, /Вход подтверждён/)
    const poll = await ctx.service.poll(login.ticketId, login.pollSecret)
    assert.equal(poll.status, 'confirmed')
  })

  it('сброс пароля подтверждает только привязанный Telegram', async () => {
    const ctx = createContext()
    const { deps, last } = bot(ctx)
    const reg = await register(ctx)
    await onHubIdStart(deps, kai, `hid_${codeOf(reg)}`)
    await onHubIdContact(deps, kai, { phone_number: PHONE, user_id: kai.id })

    const reset = await ctx.service.startPasswordReset({ phone: PHONE, ...web })
    const stranger = { id: 4242 }
    await onHubIdStart(deps, stranger, `hid_${codeOf(reset)}`)
    const yes = buttons(last().markup).find((b) => b.text.includes('Да'))
    await onHubIdCallback(deps, { id: 'cb', from: stranger, data: yes?.callback_data })
    assert.match(last().text, /Telegram, привязанного/)

    const again = await ctx.service.startPasswordReset({ phone: PHONE, ...web })
    await onHubIdStart(deps, kai, `hid_${codeOf(again)}`)
    assert.match(last().text, /\+79281234567/)
    const kaiYes = buttons(last().markup).find((b) => b.text.includes('Да'))
    await onHubIdCallback(deps, { id: 'cb', from: kai, data: kaiYes?.callback_data })
    assert.match(last().text, /задайте новый пароль/)
  })
})

describe('бот HUB ID: склейка профилей', () => {
  const staffProfile: PersonCandidate = { kind: 'club_profile', clubId: CLUB_ID, externalId: 'p-staff', place: 'TITAN KBR', name: 'Кай', role: 'owner' }
  const mafboardUser: PersonCandidate = { kind: 'mafboard_user', clubId: null, externalId: 'mb-1', place: 'MafBoard', name: 'Кай', role: null }

  it('после подтверждения бот предлагает связать; согласие привязывает и сохраняет доступ к HUB', async () => {
    const ctx = createContext()
    const { deps, sent, last } = bot(ctx, [staffProfile, mafboardUser])
    const ticket = await register(ctx)
    await onHubIdStart(deps, kai, `hid_${codeOf(ticket)}`)
    await onHubIdContact(deps, kai, { phone_number: PHONE, user_id: kai.id })

    assert.match(last().text, /Нашёл ваши профили/)
    assert.match(last().text, /TITAN KBR: Кай — владелец/)
    const linkButton = buttons(last().markup).find((b) => b.text.includes('Связать'))
    await onHubIdCallback(deps, { id: 'cb', from: kai, data: linkButton?.callback_data })
    assert.match(last().text, /Готово, связано/)

    const account = (await ctx.repo.accountByTgId(kai.id))!
    const links = await ctx.repo.linksFor(account.id)
    assert.deepEqual(links.map((l) => l.externalId).sort(), ['mb-1', 'p-staff'])
    const access = await ctx.repo.hubAccessFor(account.id)
    assert.deepEqual(access.map((a) => [a.clubId, a.role]), [[CLUB_ID, 'owner']])

    // Повторно связывать нечего — бот так и говорит.
    const before = sent.length
    await onHubIdStart(deps, kai, 'hidlink')
    assert.equal(sent.length, before + 1)
    assert.match(last().text, /уже связаны/)
  })

  it('гость получает привязку без доступа к HUB; профиль, привязанный раньше, не предлагается', async () => {
    const ctx = createContext()
    const guest: PersonCandidate = { ...staffProfile, externalId: 'p-guest', role: 'client' }
    const { deps, last } = bot(ctx, [guest, mafboardUser])
    const ticket = await register(ctx)
    await onHubIdStart(deps, kai, `hid_${codeOf(ticket)}`)
    await onHubIdContact(deps, kai, { phone_number: PHONE, user_id: kai.id })
    const account = (await ctx.repo.accountByTgId(kai.id))!
    await ctx.repo.addLink({ accountId: account.id, kind: 'mafboard_user', clubId: null, externalId: 'mb-1', consentAt: ctx.clock.now })

    await onHubIdStart(deps, kai, 'hidlink')
    assert.doesNotMatch(last().text, /MafBoard/)
    const linkButton = buttons(last().markup).find((b) => b.text.includes('Связать'))
    await onHubIdCallback(deps, { id: 'cb', from: kai, data: linkButton?.callback_data })
    assert.equal((await ctx.repo.hubAccessFor(account.id)).length, 0)
    assert.equal((await ctx.repo.linksFor(account.id)).length, 2)
  })

  it('Telegram без HUB ID: hidlink просит сначала войти', async () => {
    const ctx = createContext()
    const { deps, last } = bot(ctx, [staffProfile])
    await onHubIdStart(deps, { id: 9 }, 'hidlink')
    assert.match(last().text, /не привязан к HUB ID/)
  })
})
