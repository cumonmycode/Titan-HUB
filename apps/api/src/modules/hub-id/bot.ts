import type { ReplyMarkup } from '../../lib/tgBot.js'
import { APPS, type Contour } from './catalog.js'
import type { HubIdLinks, PersonCandidate } from './links.js'
import { HubIdError, type BotConfirmResult, type HubIdService, type TelegramUser } from './service.js'

// ─────────────────────────────────────────────────────────────────────────────
// HUB ID в ботах контуров: Tai (@tigran_ai_bot, контур mafhub) и бот MafBoard (mafboard).
// Ссылки из страницы входа и приложений:
//   t.me/<бот>?start=hid_<код>  — подтвердить регистрацию, вход через Telegram или сброс пароля;
//   t.me/<бот>?start=hidlink    — связать уже существующие профили (клубы, MafBoard) с HUB ID.
// Старые входы ботов (app_, hub_, login_, link_ в Tai; login_ в MafBoard) работают как раньше —
// этот файл их не трогает, он только перехватывает свои ссылки, кнопки и номер для своего билета.
// ─────────────────────────────────────────────────────────────────────────────

export const HUB_ID_START = 'hid_'
export const HUB_ID_LINK_START = 'hidlink'
export const HUB_ID_CALLBACK = 'hid:'
/** Кнопка отказа под клавиатурой «Поделиться номером». */
export const HUB_ID_NO = '🚫 Это не я'
const SHARE_PHONE = '📱 Поделиться номером'

/** Отправка от имени бота контура: у Tai и MafBoard свои клиенты Telegram. */
export interface HubIdBotPort {
  send(chatId: number, text: string, markup?: ReplyMarkup): Promise<void>
  answer(callbackId: string, text?: string): Promise<void>
}

export interface HubIdBotDeps {
  service: HubIdService
  /** Склейка профилей. null — не настроена: бот только подтверждает. */
  links: HubIdLinks | null
  contour: Contour
  port: HubIdBotPort
}

interface IncomingUser {
  id: number
  username?: string
  first_name?: string
}

const REMOVE: ReplyMarkup = { remove_keyboard: true }
const contactKeyboard: ReplyMarkup = {
  keyboard: [[{ text: SHARE_PHONE, request_contact: true }], [{ text: HUB_ID_NO }]],
  resize_keyboard: true,
  one_time_keyboard: true,
}

const inline = (rows: { text: string; data: string }[][]): ReplyMarkup => ({
  inline_keyboard: rows.map((row) => row.map((b) => ({ text: b.text, callback_data: b.data }))),
})

const tgUser = (from: IncomingUser): TelegramUser => ({ id: from.id, username: from.username ?? null, firstName: from.first_name ?? null })
const appLabel = (app: keyof typeof APPS): string => APPS[app].label
const device = (name: string): string => (name ? `«${name}»` : 'новом устройстве')

const ROLE_LABELS: Record<string, string> = { owner: 'владелец', staff: 'сотрудник', admin: 'сотрудник', client: 'гость' }

function candidateLine(c: PersonCandidate): string {
  const role = c.role ? ` — ${ROLE_LABELS[c.role] ?? c.role}` : ''
  return `• ${c.place}: ${c.name}${role}`
}

async function report(deps: HubIdBotDeps, chatId: number, error: unknown): Promise<void> {
  if (error instanceof HubIdError) {
    await deps.port.send(chatId, `❌ ${error.message}`, REMOVE)
    return
  }
  console.error('[hub-id] бот:', error)
  await deps.port.send(chatId, '❌ Что-то пошло не так. Попробуйте ещё раз чуть позже.', REMOVE)
}

/** /start с параметром. true — это ссылка HUB ID и она обработана. */
export async function onHubIdStart(deps: HubIdBotDeps, from: IncomingUser, payload: string): Promise<boolean> {
  if (payload === HUB_ID_LINK_START) {
    await offerLink(deps, from.id, true)
    return true
  }
  if (!payload.startsWith(HUB_ID_START)) return false
  const code = payload.slice(HUB_ID_START.length)
  try {
    const opened = await deps.service.botOpen(code, tgUser(from), deps.contour)
    const where = `${appLabel(opened.app)} на устройстве ${device(opened.deviceName)}`
    if (opened.kind === 'reset') {
      await deps.port.send(
        from.id,
        `🔑 Сброс пароля HUB ID${opened.phone ? ` для ${opened.phone}` : ''}.\n\nЗапрос пришёл из ${where}. Если это вы — подтвердите, и в приложении можно будет задать новый пароль.`,
        inline([[{ text: '✅ Да, это я', data: `${HUB_ID_CALLBACK}ok:${code}` }, { text: 'Это не я', data: `${HUB_ID_CALLBACK}no:${code}` }]]),
      )
    } else if (!opened.needsContact) {
      await deps.port.send(
        from.id,
        `🪪 Вход через HUB ID в ${where}.\n\nЕсли входите вы — нажмите «Войти».`,
        inline([[{ text: '✅ Войти', data: `${HUB_ID_CALLBACK}ok:${code}` }, { text: 'Это не я', data: `${HUB_ID_CALLBACK}no:${code}` }]]),
      )
    } else if (opened.kind === 'register') {
      await deps.port.send(
        from.id,
        `🪪 Регистрация в HUB ID — ${where}.\n\nНажмите «${SHARE_PHONE}» внизу: Telegram пришлёт номер этого аккаунта. Он должен совпасть с номером, который вы ввели.`,
        contactKeyboard,
      )
    } else {
      await deps.port.send(
        from.id,
        `🪪 Вход через HUB ID в ${where}.\n\nНажмите «${SHARE_PHONE}» внизу — номер станет вашим логином HUB ID, пароль зададите в приложении.`,
        contactKeyboard,
      )
    }
  } catch (error) {
    await report(deps, from.id, error)
  }
  return true
}

/** Номер из «Поделиться». true — он пришёл для билета HUB ID этого Telegram. */
export async function onHubIdContact(deps: HubIdBotDeps, from: IncomingUser, contact: { phone_number: string; user_id?: number }): Promise<boolean> {
  const code = await deps.service.botPendingCode(from.id, deps.contour)
  if (!code) return false
  if (contact.user_id !== from.id) {
    await deps.port.send(from.id, `Нужен ваш собственный номер — нажмите «${SHARE_PHONE}» внизу, а не пересылайте чужой контакт.`, contactKeyboard)
    return true
  }
  await confirm(deps, from, code, contact.phone_number)
  return true
}

/** «Это не я» под клавиатурой номера. true — обработано. */
export async function onHubIdText(deps: HubIdBotDeps, from: IncomingUser, text: string): Promise<boolean> {
  if (text !== HUB_ID_NO) return false
  const code = await deps.service.botPendingCode(from.id, deps.contour)
  if (!code) return false
  await reject(deps, from, code)
  return true
}

/** Кнопки «hid:…». true — кнопка HUB ID. */
export async function onHubIdCallback(deps: HubIdBotDeps, query: { id: string; from: IncomingUser; data?: string }): Promise<boolean> {
  const data = query.data ?? ''
  if (!data.startsWith(HUB_ID_CALLBACK)) return false
  const [action = '', code = ''] = data.slice(HUB_ID_CALLBACK.length).split(':')
  await deps.port.answer(query.id)
  if (action === 'ok' && code) await confirm(deps, query.from, code)
  else if (action === 'no' && code) await reject(deps, query.from, code)
  else if (action === 'link') await link(deps, query.from)
  else if (action === 'skip') await deps.port.send(query.from.id, 'Хорошо. Связать профили можно в любой момент — пришлите /hubid.')
  return true
}

/** /hubid в личке бота: предложить связать профили. */
export async function onHubIdCommand(deps: HubIdBotDeps, from: IncomingUser): Promise<void> {
  await offerLink(deps, from.id, true)
}

const DONE: Record<BotConfirmResult['kind'], string> = {
  register: '✅ Номер подтверждён, регистрация в HUB ID завершена. Вернитесь в приложение.',
  telegram: '✅ Вход подтверждён. Вернитесь в приложение.',
  reset: '✅ Подтверждено. Вернитесь в приложение и задайте новый пароль.',
}

/** `phone` — номер из «Поделиться» (регистрация, первый вход через Telegram); у кнопок его нет. */
async function confirm(deps: HubIdBotDeps, from: IncomingUser, code: string, phone: string | null = null): Promise<void> {
  let result: BotConfirmResult
  try {
    result = await deps.service.botConfirm(code, tgUser(from), phone)
  } catch (error) {
    await report(deps, from.id, error)
    return
  }
  await deps.port.send(from.id, DONE[result.kind], REMOVE)
  if (result.kind !== 'reset') await offerLink(deps, from.id, false)
}

async function reject(deps: HubIdBotDeps, from: IncomingUser, code: string): Promise<void> {
  try {
    await deps.service.botReject(code, tgUser(from))
    await deps.port.send(from.id, '🛡 Отменено — доступ никому не выдан. Если это были не вы, ничего делать не нужно.', REMOVE)
  } catch (error) {
    await report(deps, from.id, error)
  }
}

/** Свои профили, которые ещё не связаны с HUB ID этого Telegram. `explicit` — человек сам спросил. */
async function offerLink(deps: HubIdBotDeps, tgId: number, explicit: boolean): Promise<void> {
  const account = await deps.service.accountByTelegram(tgId)
  if (!account || account.status !== 'active') {
    if (explicit) await deps.port.send(tgId, 'Этот Telegram пока не привязан к HUB ID. Зарегистрируйтесь или войдите через Telegram в приложении — бот подтвердит номер.')
    return
  }
  const candidates = deps.links ? await deps.links.candidates(account).catch((error: unknown) => {
    console.error('[hub-id] поиск профилей для склейки:', error)
    return [] as PersonCandidate[]
  }) : []
  if (!candidates.length) {
    if (explicit) await deps.port.send(tgId, 'Все ваши профили уже связаны с HUB ID 👍')
    return
  }
  await deps.port.send(
    tgId,
    `Нашёл ваши профили:\n${candidates.map(candidateLine).join('\n')}\n\nСвязать их с HUB ID? Клубы, роли, бонусы и история сохранятся, а входить везде можно будет одним номером и паролем.`,
    inline([[{ text: '✅ Связать', data: `${HUB_ID_CALLBACK}link` }, { text: 'Не сейчас', data: `${HUB_ID_CALLBACK}skip` }]]),
  )
}

async function link(deps: HubIdBotDeps, from: IncomingUser): Promise<void> {
  const account = await deps.service.accountByTelegram(from.id)
  if (!account || account.status !== 'active' || !deps.links) {
    await deps.port.send(from.id, 'Этот Telegram пока не привязан к HUB ID.')
    return
  }
  try {
    const linked = await deps.links.linkAll(account, `tg:${from.id}`)
    await deps.port.send(
      from.id,
      linked.length
        ? `✅ Готово, связано:\n${linked.map(candidateLine).join('\n')}\n\nТеперь входите в приложения через HUB ID.`
        : 'Связывать нечего — всё уже связано 👍',
    )
  } catch (error) {
    await report(deps, from.id, error)
  }
}
