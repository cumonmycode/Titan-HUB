/**
 * Личка Tai: вход в приложения, привязка, коды — и разговор со всеми остальными
 * сообщениями (текст или голос). Кто пишет — сотрудник, клиент или новый
 * человек — Tai определяет сам (identity.ts).
 */
import { resolveClubByHost } from '../../lib/clubResolver.js'
import { aiAllowed } from '../../middleware/module.js'
import { resolveApiKey } from '../ai/tai/llm.js'
import { transcribe } from '../ai/tai/speech.js'
import type { TgClub } from './club.js'
import { whoIs } from './identity.js'
import { normalizePhone } from '../../lib/phone.js'
import { profiles, eq, and, isNull, type Database } from '@titan/database'
import type { TgFile, TgMessage, TgUser } from './types.js'
import { NO, REMOVE_KEYBOARD, pendingRow } from './login/common.js'
import { handleAppContact, handleAppStart, handleLegacyLogin, handleWebCode, rejectLatest } from './login/app.js'
import { handleHubContact, handleHubStart } from './login/hub.js'
import { handleLinkCode, handleLinkStart } from './login/link.js'
import { linkRequestChat, requestLinkedText } from './login/request.js'
import { requestIntro } from './dialog/request-desk.js'
import { converse } from './dialog/converse.js'
import { touchContact, updateContact } from './dialog/memory.js'
import { holdForStaff, resumeTai } from './inbox.js'
import { onSmmPrivate } from '../smm/tg-handlers.js'
import { handleSantaPrivate } from './santa/index.js'
import { handleCardCommand } from './widgets.js'
import { onHubIdCommand, onHubIdContact, onHubIdStart, onHubIdText } from '../hub-id/bot.js'
import { taiHubId } from './login/hubId.js'

/** Номер в карточку клиента, если там пусто (номер мог занять другой профиль — не страшно). */
async function saveProfilePhone(db: Database, profileId: string, phone: string): Promise<void> {
  const normalized = normalizePhone(phone)
  if (!normalized) return
  await db.update(profiles).set({ phone: normalized }).where(and(eq(profiles.id, profileId), isNull(profiles.phone))).catch(() => {})
}

const MAX_VOICE_BYTES = 8 * 1024 * 1024
const START_GREETING = 'Привет! (человек только что открыл бота и нажал «Старт» — поздоровайся и коротко скажи, чем можешь помочь)'
// Кнопка «Записаться на игру → В Telegram» в таплинке: t.me/<бот>?start=game.
const START_GAME = 'Хочу записаться на игру (человек пришёл из таплинка клуба по кнопке «Записаться на игру» — поздоровайся, покажи ближайшие игры и запиши его)'
// «Ответь голосом», «скажи голосовым» — человек просит голос, даже если писал текстом.
const ASKS_VOICE = /(ответь|скажи|запиши|отправь|пришли|расскажи)\w*\s+(мне\s+)?голос/i

/** Модуль ИИ клуба включён (на основном домене — всегда). */
export async function aiEnabled(club: TgClub): Promise<boolean> {
  if (!club.id) return true
  const resolved = await resolveClubByHost(club.host).catch(() => null)
  return aiAllowed(resolved)
}

/** Голосовое → текст. null — не удалось скачать или распознать. */
export async function voiceToText(club: TgClub, file: TgFile): Promise<string | null> {
  if (file.file_size && file.file_size > MAX_VOICE_BYTES) return null
  const downloaded = await club.bot.download(file.file_id)
  if (!downloaded) return null
  const name = downloaded.path.split('/').pop() || 'voice.ogg'
  const type = name.endsWith('.mp4') ? 'video/mp4' : name.endsWith('.mp3') ? 'audio/mpeg' : 'audio/ogg'
  return transcribe(await resolveApiKey(club.db), new Blob([new Uint8Array(downloaded.data)], { type }), name)
}

const PHONE_SHARED = '(человек поделился своим номером телефона кнопкой Telegram — продолжи то, о чём он просил, например дай ссылки на чаты клуба)'

/** Номер без входа в приложение: человек нажал «Отправить номер» по просьбе Tai (доступ в чаты). */
async function onPhoneForTai(club: TgClub, msg: TgMessage, from: TgUser, chatId: number, phone: string): Promise<void> {
  const person = await whoIs(club.db, from)
  const contact = await touchContact(club.db, from, person.profile?.id ?? null)
  await updateContact(club.db, person.tgId, { phone: normalizePhone(phone) ?? phone })
  if (person.profile && !person.profile.phone) await saveProfilePhone(club.db, person.profile.id, phone)
  await club.bot.send(chatId, 'Спасибо, номер записал 👍', { markup: REMOVE_KEYBOARD })
  if (contact.aiPaused && !person.staff) {
    await holdForStaff(club, person, msg, '')
    return
  }
  if (await aiEnabled(club)) await converse(club, person, { ...contact, phone }, { chatId: String(chatId), threadId: null, replyTo: null, groupTitle: null }, PHONE_SHARED, false)
}

async function onContact(club: TgClub, msg: TgMessage, from: TgUser, chatId: number, contact: NonNullable<TgMessage['contact']>): Promise<void> {
  // Номер для билета HUB ID (регистрация, вход через Telegram) — раньше старых входов.
  const hubId = taiHubId(club)
  if (hubId && (await onHubIdContact(hubId, from, contact))) return
  // Нужен номер именно этого аккаунта, а не пересланный чужой контакт.
  const own = String(contact.user_id ?? '') === String(from.id)
  const row = await pendingRow(club.db, String(from.id))
  if (!row) {
    if (own) await onPhoneForTai(club, msg, from, chatId, contact.phone_number)
    else await club.bot.send(chatId, 'Нужен твой собственный номер — нажми кнопку «📱 Отправить номер» внизу, а не пересылай чужой контакт.')
    return
  }
  if (!own) {
    await club.bot.send(chatId, 'Нажми кнопку «Да, это я» внизу — нужен номер твоего аккаунта, а не чужой контакт.')
    return
  }
  if (row.mode === 'hub') await handleHubContact(club, from, chatId, row, contact.phone_number)
  else await handleAppContact(club, from, chatId, row, contact.phone_number)
}

/** /start с параметром: вход и привязка. true — обработано. */
async function onStartPayload(club: TgClub, from: TgUser, chatId: number, payload: string): Promise<boolean> {
  const hubId = taiHubId(club)
  if (hubId && (await onHubIdStart(hubId, from, payload))) return true
  if (payload.startsWith('app_')) await handleAppStart(club, from, chatId, payload.slice(4))
  else if (payload.startsWith('hub_')) await handleHubStart(club, from, chatId, payload.slice(4))
  else if (payload.startsWith('login_')) await handleLegacyLogin(club, from, chatId, payload.slice(6))
  else if (payload.startsWith('link_')) await handleLinkStart(club, from, chatId, payload.slice(5))
  else return false
  return true
}

export async function onPrivateMessage(club: TgClub, msg: TgMessage): Promise<void> {
  const from = msg.from
  if (!from || from.is_bot) return
  const chatId = msg.chat.id
  const text = (msg.text ?? '').trim()

  // Гость пришёл из заявки на сайте: привязываем чат и сразу начинаем разговор о ней.
  let intro: string | null = null
  if (text.startsWith('/start')) {
    const payload = text.slice('/start'.length).trim()
    if (payload.startsWith('r_')) {
      const linked = await linkRequestChat(club, from, chatId, payload.slice(2))
      if (!linked) return
      if (linked.status === 'cancelled' || !(await aiEnabled(club))) {
        await club.bot.send(chatId, requestLinkedText(linked))
        return
      }
      intro = requestIntro(linked)
    } else if (payload === 'game') {
      intro = START_GAME
    } else if (payload && (await onStartPayload(club, from, chatId, payload))) return
  }
  if (msg.contact) {
    await onContact(club, msg, from, chatId, msg.contact)
    return
  }
  const hubId = taiHubId(club)
  if (hubId && text && (await onHubIdText(hubId, from, text))) return
  if (hubId && text === '/hubid') {
    await onHubIdCommand(hubId, from)
    return
  }
  if (text === NO) {
    await rejectLatest(club, from, chatId, await pendingRow(club.db, String(from.id)))
    return
  }
  if (/^\d{4}$/.test(text) && (await handleWebCode(club, from, chatId, text))) return
  if (/^\d{6}$/.test(text) && (await handleLinkCode(club, from, chatId, text))) return

  const person = await whoIs(club.db, from)
  const contact = await touchContact(club.db, from, person.profile?.id ?? null)
  if (text === '/stop') {
    await updateContact(club.db, person.tgId, { optedOut: true, remindAt: null, remindKind: null })
    await club.bot.send(chatId, 'Понял, сам больше писать не буду 🤝 Если что — я здесь, пиши в любой момент.')
    return
  }
  // Тайный Санта: мимо истории диалогов и ИИ — её читают сотрудники.
  if (await handleSantaPrivate(club, person, msg, text)) return
  // Карточки (/games, /me, /club, /shift) — без ИИ, сразу из данных клуба.
  if (text.startsWith('/') && (await handleCardCommand(club, from, chatId, text))) return
  // Сотрудник молчал час — Tai возвращается в чат и отвечает сам.
  if (contact.aiPaused && contact.aiResumeAt && contact.aiResumeAt.getTime() <= Date.now()) {
    await resumeTai(club, person.tgId)
    contact.aiPaused = false
  }
  // Диалог ведёт сотрудник из HUB («Диалоги Tai»): Tai молчит, сообщение ждёт человека.
  if (contact.aiPaused && !person.staff) {
    await holdForStaff(club, person, msg, text)
    return
  }
  if (!(await aiEnabled(club))) {
    await club.bot.send(chatId, 'Я пока умею только подтверждать вход в приложения клуба. С вопросами — к администратору 🙂')
    return
  }

  let input = intro ?? (text === '/start' ? START_GREETING : text || (msg.caption ?? '').trim())
  let voice = false
  const file = msg.voice ?? msg.audio ?? msg.video_note
  if (file) {
    void club.bot.chatAction(chatId, 'typing')
    const heard = await voiceToText(club, file)
    if (!heard) {
      await club.bot.send(chatId, 'Не расслышал 🙈 Запиши ещё раз или напиши текстом.')
      return
    }
    input = heard
    voice = true
  }
  // СММ: замечание к посту, ссылка на вышедшую публикацию, скриншот статистики.
  if (person.staff && (await onSmmPrivate(club, person, msg, input))) return
  if (!input) {
    await club.bot.send(chatId, 'Я понимаю текст и голосовые — напиши или наговори, что нужно 🙂')
    return
  }
  await converse(club, person, contact, { chatId: String(chatId), threadId: null, replyTo: null, groupTitle: null }, input, voice || ASKS_VOICE.test(input))
}
